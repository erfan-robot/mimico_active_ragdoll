import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {bindLabActor} from "../src/lab-actor-binding.mjs";
import {cloneActorBinding} from "../src/actor/index.mjs";
import {loadCombatCatalog} from "../src/combat-clips.mjs";
import {validateInteractionTimeline} from "../src/lab/interaction-timeline.mjs";
import {createReplayScene} from "../src/lab/replay-scene.mjs";

Deno.test("actual two-actor replay seeks from a clean start and advances one shared fixed clock",async()=>{
 const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
 await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
 const a=bindLabActor(B,scene,"A"),b=cloneActorBinding(B,scene,a,"B");
 const catalog=await loadCombatCatalog(a.rig.names,async url=>JSON.parse(await Deno.readTextFile(new URL(url))));
 const durations=new Map(Object.entries(catalog.clips).map(([k,c])=>[k,c.duration]));
 const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
 scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));scene.physicsEnabled=false;
 const pe=scene.getPhysicsEngine(),baseline=pe.getBodies().length;
 const host=new B.TransformNode("Unrelated host",scene);host.position.set(1,2,3);
 const replay=createReplayScene(B,scene,{A:a,B:b},catalog);
 const sampleInputs=()=>[a,b].map(x=>[x.root.position.asArray(),x.root.rotationQuaternion.asArray(),x.rig.capture()]);
 const actualStep=pe._step.bind(pe);let witnessed=0,trace=null;pe._step=dt=>{const before=sampleInputs();if(trace)trace.push(before);actualStep(dt);assert.deepEqual(sampleInputs(),before);witnessed++;};
 const snapshot=()=>[a,b].flatMap(x=>[...x.boneKeys.keys()].map(bone=>bone.getTransformNode().computeWorldMatrix(true).getTranslation().asArray()));
 try{
  const results=[];let previous=null;
  for(const name of ["sparring","recovery","separated"]){
   const f=validateInteractionTimeline(JSON.parse(await Deno.readTextFile(`examples/interaction/${name}.json`)),durations);
   const player=replay.load(f);if(previous)assert.throws(()=>previous.step(),/expired/);previous=player;assert.equal(pe.getBodies().length,baseline+27);
   assert.throws(()=>player.seek(-1),/outside/);assert.throws(()=>player.seek(f.durationTicks+1),/outside/);
   const poses=[];let distinct=false;
   for(let i=0;i<f.durationTicks;i++){
    assert.equal(player.step(),true);assert.equal(replay.steps(),i+1);
    assert.equal(player.status().tick,i+1);
    assert.deepEqual(host.position.asArray(),[1,2,3]);
    const ar=replay.actors.A.diagnostics(),br=replay.actors.B.diagnostics();
    assert.equal(ar.bodies,13);assert.equal(br.bodies,13);assert.equal(ar.pendingStep,false);assert.equal(br.pendingStep,false);
    if(ar.source.id!==br.source.id)distinct=true;
    poses.push(snapshot());assert.ok(poses.at(-1).flat().every(Number.isFinite));
   }
   assert.equal(player.step(),false);assert.equal(replay.steps(),f.durationTicks);assert.ok(distinct);
   assert.equal(player.status().cueCount,f.cues.length);
   const checkContacts=()=>{const c=replay.contactStatus();assert.ok(c&&Object.isFrozen(c)&&Object.isFrozen(c.pairs));if(name==="separated")assert.equal(c.total,0);else if(name==="recovery"){assert.ok(c.armEvents>0);assert.equal(c.bodyEvents,0);}else{assert.ok(c.armEvents>0&&c.bodyEvents>0);}return c;};
   const initialContacts=checkContacts();
   let peak=0;
   for(const tick of [1,Math.floor(f.durationTicks/2),f.durationTicks]){
    player.seek(tick);assert.equal(replay.steps(),tick);assert.equal(player.status().tick,tick);
    const expected=poses[tick-1],actual=snapshot();
    for(let i=0;i<actual.length;i++)peak=Math.max(peak,Math.hypot(...actual[i].map((x,j)=>x-expected[i][j])));
   }
   const repeatContacts=checkContacts();
   player.restart();assert.equal(replay.contactStatus().total,0);assert.equal(replay.steps(),0);assert.equal(player.status().cueCount,0);assert.equal(player.status().tick,0);
   assert.ok(peak<.025,`${name} repeat visible-joint deviation ${peak}m`);
   results.push({name,ticks:f.durationTicks,authoredCues:f.cues.length,peakVisibleRepeatMeters:peak,initialContacts,repeatContacts});
  }
   {
    const f=validateInteractionTimeline(JSON.parse(await Deno.readTextFile("examples/interaction/sparring.json")),durations);
    const player=replay.load(f); trace=[];player.seek(f.durationTicks);const inputTrace=trace;
    const input=[a,b].map(x=>[x.root.position.asArray(),x.rig.capture()]);
    const oldStatus=player.status(),diag=replay.diagnosticSnapshot();
    assert.equal(diag.length,2);
    assert.ok(diag.every(d=>d.wrists.length===2&&d.wrists.every(w=>[...w.raw,...w.target,...w.visible,w.rawError,w.visibleError].every(Number.isFinite))));
    assert.deepEqual([a,b].map(x=>[x.root.position.asArray(),x.rig.capture()]),input,"diagnostics are read-only");
    assert.deepEqual(player.status(),oldStatus);
    assert.throws(()=>player.compare({profile:"bogus",peerContact:true}),/Invalid replay comparison/);
    assert.deepEqual(player.status(),oldStatus);
    for(const profile of ["playful","softArms","grounded"]){
      trace=[];player.compare({profile,peerContact:false});
      assert.deepEqual(trace,inputTrace,"all host inputs match at every tick");
      assert.equal(player.status().tick,oldStatus.tick);assert.equal(replay.steps(),oldStatus.tick);
      assert.equal(player.status().cueCount,oldStatus.cueCount);
      assert.deepEqual([a,b].map(x=>[x.root.position.asArray(),x.rig.capture()]),input,"comparison must replay identical targets");
      assert.equal(replay.contactStatus().total,0,"peer contact disabled");
      for(const actor of Object.values(replay.actors)){
        assert.equal(actor.getReactionStyle(),profile==="playful"?"playful":"grounded");
        assert.equal(actor.getTrackingProfile().arms,profile==="softArms"?.65:1);
      }
    }
    trace=[];player.compare({profile:"grounded",peerContact:true});
    assert.deepEqual(trace,inputTrace);trace=null;
    assert.deepEqual([a,b].map(x=>[x.root.position.asArray(),x.rig.capture()]),input);
    assert.ok(replay.contactStatus().armEvents>0&&replay.contactStatus().bodyEvents>0);
    assert.equal(replay.diagnosticSnapshot().length,2);
    assert.deepEqual(player.status(),oldStatus);
    console.log("Profile comparison: three profiles, peer contact off/on, same captured input/cue clock, read-only wrist diagnostics.");
    trace=[];player.setGloves(true);assert.deepEqual(trace,inputTrace);trace=null;
    assert.equal(player.status().tick,oldStatus.tick);
    assert.equal(pe.getBodies().length,baseline+27);
    function verifyGloveSlots(){
      const slots=Object.values(replay.actors).flatMap(actor=>actor.gloves.slots());
      assert.equal(slots.length,4);
      for(const slot of slots){
        const binding=slot.actorId==="A"?a:b;
        const bone=[...binding.boneKeys].find(([,key])=>key===slot.hand)[0];
        const visible=bone.getTransformNode(),anchor=scene.getTransformNodeByName(slot.actorId+" boxing glove "+slot.hand);
        assert.equal(anchor.parent,visible,"native TransformNode attachment parent");
        assert.ok(B.Vector3.Distance(anchor.computeWorldMatrix(true).getTranslation(),visible.computeWorldMatrix(true).getTranslation())<1e-6);
        const mesh=scene.getMeshByName(slot.actorId+" padded "+slot.hand);
        assert.equal(mesh.parent,anchor);
        assert.ok(B.Vector3.Distance(mesh.computeWorldMatrix(true).getTranslation(),B.Vector3.FromArray(slot.displayedCenter))<1e-6);
        const layer=slot.actorId==="A"?4:16;
        const body=pe.getBodies().find(body=>body.shape?.filterMembershipMask===layer&&body.transformNode.metadata?.visualPhysics?.joint===slot.hand);
        assert.equal(body.shape.type,B.PhysicsShapeType.SPHERE);
        assert.equal(slot.radius,.19);
        assert.ok(slot.physicalCenter.every(Number.isFinite));
      }
    }
    player.restart();trace=[];
    for(let i=0;i<f.durationTicks;i++){player.step();verifyGloveSlots();}
    assert.deepEqual(trace,inputTrace);trace=null;
    verifyGloveSlots();
    replay.actors.A.gloves.setVisible(false);
    assert.equal(scene.getMeshByName("A padded LeftHand").isEnabled(),false);
    assert.equal(scene.getMeshByName("B padded RightHand").isEnabled(),true);
    replay.actors.A.gloves.setVisible(true);player.seek(101);verifyGloveSlots();
    player.seek(f.durationTicks);trace=[];player.setGloves(false);assert.deepEqual(trace,inputTrace);trace=null;
    assert.equal(Object.values(replay.actors).flatMap(actor=>actor.gloves.slots()).length,0);
    assert.equal(scene.meshes.filter(m=>m.name.includes(" padded ")).length,0);
    assert.equal(pe.getBodies().length,baseline+27);
    assert.ok(pe.getBodies().filter(body=>body.transformNode.metadata?.visualPhysics?.joint?.endsWith("Hand")).every(body=>body.shape.type===B.PhysicsShapeType.CAPSULE));
    console.log("Equipped replay verified: 960 wrist attachments and matching native spheres, no change to 240-tick host inputs, seek and bare restore.");

   }
  assert.ok(witnessed>=540);console.log("Replay repeat evidence",JSON.stringify(results));
 }finally{replay.dispose();assert.equal(pe.getBodies().length,baseline);engine.dispose();}
});
