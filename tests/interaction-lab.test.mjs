import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {INTERACTION_PREVIEW as F,sampleInteractionPreview} from "../src/interaction-preview.mjs";

Deno.test("native interaction rehearsal replays authored roles and explicit cues through one shared clock",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const demo=createDuet(B,scene,{combatData:JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"))});
  demo.enable({observers:false});demo.setPreset("interaction");demo.setHeadClearance(true);
  const pe=scene.getPhysicsEngine(),bodyCount=pe.getBodies().length;
  const masks=()=>[...demo.playerBodies.map(x=>[x.shape.filterMembershipMask,x.shape.filterCollideMask]),...demo.actors.flatMap(a=>a.ragdoll.items.map(x=>[x.shape.filterMembershipMask,x.shape.filterCollideMask]))];
  const initialMasks=masks(),results=[];
  for(let loop=0;loop<2;loop++){
    demo.reset();const emitted=[],active=new Set(),roles=new Set();let nativeContacts=0,maxHostError=0;
    for(let i=0;i<F.durationTicks;i++){
      demo.pose(i/F.durationTicks);const sample=sampleInteractionPreview(i);
      for(const actor of sample.actors)if(actor.blend>.9)roles.add(actor.id+"/"+actor.clip);
      const source=demo.actors.map(x=>x.rig.capture());
      emitted.push(...demo.emitInteractionCue(i));
      assert.deepEqual(demo.emitInteractionCue(i),[],"same frame must not reinject cue");
      demo.beforeStep();pe._step(1/60);demo.afterStep();
      assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source,"cosmetic simulation must not write animation source");
      assert.deepEqual(masks(),initialMasks);assert.equal(pe.getBodies().length,bodyCount);
      nativeContacts+=demo.state.stepContacts;
      for(const [j,a] of demo.actors.entries()){
        const p=demo.playerBodies[j].snapshot().position;
        maxHostError=Math.max(maxHostError,B.Vector3.Distance(p,B.Vector3.FromArray(sample.actors[j].position)));
        assert.ok(B.Vector3.Distance(p,a.root.position)<1e-6);
        for(const [k,n] of a.rig.nodes)assert.ok(a.ragdoll.visual.get(k).position.equals(n.position));
        for(const x of a.ragdoll.items){
          assert.ok(x.node.position.asArray().every(Number.isFinite));
          assert.ok(x.body.getLinearVelocity().asArray().every(Number.isFinite));
        }
        const status=demo.visualHitStatus(a.name);
        if(status.visualReactionActive)active.add(a.name+"/"+status.region);
      }
    }
    assert.deepEqual(emitted.map(c=>c.markerId),[1,2,3,4]);
    assert.deepEqual(emitted.map(c=>c.actorId),["B","A","B","A"]);
    assert.equal(demo.interactionStatus().cuesEmitted,4);
    assert.deepEqual([...roles].sort(),["A/punch","A/receive","B/punch","B/receive"]);
    assert.ok(active.has("B/torso")&&active.has("A/leftArm")&&active.has("B/head")&&active.has("A/torso"));
    assert.ok(maxHostError<.003);assert.ok(nativeContacts>0);
    for(const a of demo.actors)assert.equal(demo.visualHitStatus(a.name).visualReactionActive,false);
    results.push({loop,nativeContacts,maxHostError,cues:emitted.length});
  }
  demo.reset();assert.equal(demo.interactionStatus().cuesEmitted,0);
  demo.setPreset("press");assert.deepEqual(demo.emitInteractionCue(91),[]);
  demo.dispose();assert.equal(pe.getBodies().length,0);engine.dispose();
  console.log("Interaction replay run metrics",results);
});

import {EXPANDED_INTERACTION_PREVIEW as E} from "../src/interaction-preview.mjs";
import {loadCombatCatalog} from "../src/combat-clips.mjs";
import {worldPosition} from "../src/rig.mjs";
Deno.test("full catalog rehearsal loops with native visual contacts, bounded pose and independent host roots",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const demo=createDuet(B,scene);
  const names=demo.actors[0].rig.names,catalog=await loadCombatCatalog(names,async url=>JSON.parse(await Deno.readTextFile(new URL(url))));
  demo.setCombatClips({format:"mimico.combat-rotation-clip/v1",joints:names,clips:catalog.clips});
  demo.enable({observers:false});demo.setPreset("interaction");demo.setHeadClearance(true);
  assert.equal(demo.interactionStatus().expanded,true);
  assert.equal(demo.interactionStatus().durationTicks,E.durationTicks);
  const pe=scene.getPhysicsEngine(),bodyCount=pe.getBodies().length;
  const masks=()=>[...demo.playerBodies.map(x=>[x.shape.filterMembershipMask,x.shape.filterCollideMask]),...demo.actors.flatMap(a=>a.ragdoll.items.map(x=>[x.shape.filterMembershipMask,x.shape.filterCollideMask]))];
  const initial=masks(),results=[];
  for(let loop=0;loop<2;loop++){
    demo.reset();let contacts=0,rootError=0,deviation=0,coreDeviation=0,settled=0,peak=null;const emitted=[],active=new Set(),used=new Set();
    for(let i=0;i<E.durationTicks;i++){
      demo.pose(i/E.durationTicks);const frame=sampleInteractionPreview(i,E);
      for(const a of frame.actors)if(a.blend>.9){used.add(a.clip);assert.equal(demo.sourceProfile(a.id),catalog.clips[a.clip].source.replace(/\.fbx$/i,""));}
      const source=demo.actors.map(a=>a.rig.capture());
      emitted.push(...demo.emitInteractionCue(i));assert.deepEqual(demo.emitInteractionCue(i),[]);
      demo.beforeStep();pe._step(1/60);demo.afterStep();
      contacts+=demo.state.stepContacts;
      assert.deepEqual(demo.actors.map(a=>a.rig.capture()),source);
      assert.deepEqual(masks(),initial);assert.equal(pe.getBodies().length,bodyCount);
      for(const [j,a] of demo.actors.entries()){
        const host=demo.playerBodies[j].snapshot(),p=host.position;
        rootError=Math.max(rootError,B.Vector3.Distance(p,B.Vector3.FromArray(frame.actors[j].position)));
        assert.ok(B.Vector3.Distance(p,a.root.position)<1e-6);
        const expectedRotation=B.Quaternion.RotationAxis(B.Axis.Y,frame.actors[j].yaw);
        assert.ok(Math.abs(B.Quaternion.Dot(host.rotation,expectedRotation))>1-1e-6);
        assert.ok(Math.abs(B.Quaternion.Dot(a.root.rotationQuaternion,host.rotation))>1-1e-6);
        for(const [k,n] of a.rig.nodes){
          const v=a.ragdoll.visual.get(k);assert.ok(v.position.equals(n.position));
          assert.ok(v.rotationQuaternion.asArray().every(Number.isFinite));
          const p=worldPosition(v);assert.ok(p.asArray().every(Number.isFinite));
          const error=B.Vector3.Distance(p,worldPosition(n));if(k!=="HeadTop_End")coreDeviation=Math.max(coreDeviation,error);if(i===E.durationTicks-1)settled=Math.max(settled,error);if(error>deviation){deviation=error;peak={tick:i,actor:a.name,bone:k,clip:frame.actors[j].clip};}
        }
        for(const x of a.ragdoll.items){
          assert.ok(x.node.position.asArray().every(Number.isFinite));
          assert.ok(x.body.getLinearVelocity().asArray().every(Number.isFinite));
          assert.ok(x.body.getAngularVelocity().asArray().every(Number.isFinite));
        }
        const status=demo.visualHitStatus(a.name);if(status.visualReactionActive)active.add(a.name+"/"+status.region);
      }
    }
    assert.deepEqual([...used].sort(),Object.keys(catalog.clips).sort());
    assert.deepEqual(emitted.map(c=>c.markerId),E.cues.map(c=>c.id));
    assert.equal(demo.interactionStatus().cuesEmitted,E.cues.length);
    for(const c of E.cues)assert.ok(active.has(c.actor+"/"+c.region));
    for(const a of demo.actors){
      const st=demo.visualHitStatus(a.name);assert.equal(st.visualReactionActive,false);assert.equal(st.pendingId,null);
    }
    console.log("Expanded loop",JSON.stringify({loop,contacts,rootError,deviation,coreDeviation,settled,peak,cues:emitted.length}));
    // The oversized terminal HeadTop_End can move further than the actual
    // joint positions during source rotation and cosmetic clearance. Track
    // that separately; keep the previous <.8 m bound for other nodes.
    assert.ok(contacts>0&&rootError<.003&&coreDeviation<.8&&deviation<1);
    assert.ok(settled<.25,"return to the current guard after last cue");
    results.push({contacts,rootError,deviation});
  }
  demo.reset();assert.equal(demo.interactionStatus().cuesEmitted,0);
  demo.setPreset("authored");assert.deepEqual(demo.emitInteractionCue(E.cues[0].tick),[]);
  demo.dispose();assert.equal(pe.getBodies().length,0);engine.dispose();
});
