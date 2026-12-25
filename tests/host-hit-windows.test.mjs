import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet,AUTHORED_DURATION} from "../src/duet-rig.mjs";
import {createHostHitWindows,LAB_HIT_WINDOWS} from "../src/host-hit-windows.mjs";
import {createVisualHitRouter,validateVisualHitCue} from "../src/visual-hit-cue.mjs";
import {PLAYER_HIT_QUERY} from "../src/player-hitboxes.mjs";
import {LAYERS} from "../src/active-ragdoll.mjs";

Deno.test("fixed host query windows reject misses, duplicates, self/foreign candidates and preserve recipient cue IDs",()=>{
  const router=createVisualHitRouter(["A","B"]),activation=[],queryTicks=[];
  let tick=0,mode="miss";
  const config={actorIds:["A","B"],windows:[{id:"first",sourceActorId:"A",targetActorId:"B",start:2,end:6},{id:"miss",sourceActorId:"B",targetActorId:"A",start:8,end:9}],
    activate:(id,on)=>activation.push([id,on]),query:(source,target,shape)=>{
      assert.equal(shape.layer,PLAYER_HIT_QUERY);queryTicks.push(tick);
      if(mode==="miss")return [];
      if(mode==="foreign")return [{actorId:source,segmentId:"head",region:"head",pointWorld:[0,0,0]},
        {actorId:target,segmentId:"head",region:"torso",pointWorld:[0,0,0]}];
      return [{actorId:target,segmentId:"leftUpperArm",region:"leftArm",pointWorld:[1,1,1]}];
    },submit:router.submit,lastAcceptedId:id=>router.status(id).lastAcceptedId};
  assert.throws(()=>createHostHitWindows({...config,windows:[{...config.windows[0],targetActorId:"A"}]}),/invalid host hit window/i);
  assert.throws(()=>createHostHitWindows({...config,windows:[config.windows[0],{...config.windows[1],start:5}]}),/overlap/);
  const bridge=createHostHitWindows(config),sample=()=>({center:[1,1,1],radius:.1,directionWorld:[3,0,0],intensity:.5});
  assert.equal(router.submit("B",{id:12,region:"torso",directionWorld:[1,0,0],intensity:0}).ok,true);
  for(tick=0;tick<11;tick++){
    mode=tick===3?"foreign":tick===4||tick===5?"hit":"miss";
    const e=bridge.step(tick,tick===2?()=>({...sample(),layer:LAYERS.VISUAL}):sample);
    if(tick===4){
      assert.equal(e.actorId,"B");assert.equal(e.cue.id,13);assert.equal(e.cue.region,"leftArm");
      assert.deepEqual(e.cue.directionWorld,[1,0,0]);assert.equal(e.cue.contact.tick,4);
      assert.ok(Object.isFrozen(e.cue.contact.pointWorld));
      assert.equal(bridge.step(tick,sample),null);
    }else assert.equal(e,null);
  }
  assert.deepEqual(queryTicks,[3,4,8,9]);
  assert.deepEqual(activation,[["B",true],["B",false],["A",true],["A",false]]);
  assert.equal(bridge.status().accepted.length,1);assert.equal(router.status("A").pendingId,null);
  assert.throws(()=>bridge.step(1,sample),/backwards/);
  const accepted=bridge.status().accepted[0].cue;
  assert.equal(router.submit("A",accepted).reason,"contact-target-mismatch");
  assert.equal(validateVisualHitCue({...accepted,contact:{...accepted.contact,pointWorld:[NaN,0,0]}}).ok,false);
  assert.equal(validateVisualHitCue({...accepted,contact:{...accepted.contact,sourceActorId:"B"}}).ok,false);
  bridge.reset();assert.equal(bridge.status().accepted.length,0);
  assert.equal(bridge.status().activeWindow,null);assert.equal(bridge.step(0,sample),null);
});

Deno.test("actual authored hands query source hitboxes during exactly two fixed windows and trigger target-only cosmetic recovery",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const combatData=JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"));
  const demo=createDuet(B,scene,{combatData});demo.enable({observers:false});demo.setPreset("hitquery");
  const pe=scene.getPhysicsEngine(),count=pe.getBodies().length,impulses=[],events=[],traces=[];
  for(const a of demo.actors){
    const original=a.ragdoll.applyVisualHitImpulse.bind(a.ragdoll);
    a.ragdoll.applyVisualHitImpulse=cue=>{
      const selected=a.ragdoll.items.find(x=>x.key===cue.proxy);
      const others=[...demo.playerBodies,...demo.actors.flatMap(x=>x.ragdoll.items)].filter(x=>x.body!==selected.body);
      const snapshot=()=>others.map(x=>[x.node.position.asArray(),x.body.getLinearVelocity().asArray(),x.body.getAngularVelocity().asArray()]);
      const before=snapshot(),velocity=selected.body.getLinearVelocity().clone(),center=selected.node.position.clone();
      let lever=null;
      const apply=selected.body.applyImpulse;
      selected.body.applyImpulse=function(force,point){lever=B.Vector3.Distance(point,center);return apply.call(this,force,point);};
      let result;
      try{result=original(cue);}finally{selected.body.applyImpulse=apply;}
      assert.deepEqual(snapshot(),before,"only selected cosmetic proxy receives impulse");
      assert.ok(B.Vector3.Distance(velocity,selected.body.getLinearVelocity())>.01);
      assert.ok(lever!==null&&lever<=.080001);
      impulses.push({actorId:a.name,cue,result,lever});return result;
    };
  }
  const native=()=>[...demo.playerBodies,...demo.actors.flatMap(a=>a.ragdoll.items)].map(x=>[x.node.position.asArray(),x.node.rotationQuaternion.asArray(),x.body.getLinearVelocity().asArray(),x.body.getAngularVelocity().asArray()]);
  let maxRootError=0,maxHostError=0,recovered=0,steps=0;
  const durationTicks=Math.round(AUTHORED_DURATION*60);
  for(const contact of [false,true]){
    demo.reset();demo.setContact(contact);demo.setHeadClearance(contact);
    const trace=[],runEvents=[];
    for(let tick=0;tick<durationTicks;tick++){
      demo.pose(tick/durationTicks,1.13,0);
      const source=demo.actors.map(x=>x.rig.capture()),before=native(),previous=demo.actors.map(a=>demo.visualHitStatus(a.name));
      const event=demo.stepHitQuery(tick);
      assert.deepEqual(native(),before,"query/queue cannot apply physics before native fixed step");
      assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source);
      const window=LAB_HIT_WINDOWS.find(w=>tick>=w.start&&tick<=w.end);
      assert.deepEqual(demo.playerHitboxSnapshots().filter(s=>s.active).map(s=>s.actorId),window?[window.targetActorId]:[]);
      assert.equal(demo.stepHitQuery(tick),null,"repeated tick cannot replay a hit");
      if(event){
        assert.ok(window);assert.equal(event.actorId,window.targetActorId);
        assert.equal(event.cue.contact.windowId,window.id);assert.equal(event.cue.contact.tick,tick);
        assert.equal(event.cue.region,"leftArm");assert.equal(event.cue.contact.segmentId,"leftUpperArm");
        const attacker=demo.playerHitboxSnapshots().find(x=>x.actorId===window.sourceActorId).shapes.find(s=>s.id==="rightHand");
        const center=attacker.a.map((v,i)=>(v+attacker.b[i])*.5);
        const hit=demo.queryPlayerHitboxes(window.sourceActorId,window.targetActorId,{center,radius:attacker.radius})[0];
        assert.deepEqual(event.cue.contact.pointWorld,hit.pointWorld);
        const other=demo.actors.findIndex(a=>a.name!==event.actorId);
        assert.deepEqual(demo.visualHitStatus(demo.actors[other].name),previous[other]);
        assert.equal(demo.visualHitStatus(event.actorId).pendingId,event.cue.id);
        runEvents.push({actor:event.actorId,tick,region:event.cue.region,segment:event.cue.contact.segmentId});
      }
      const expected=demo.playerBodies.map(x=>x.targetPosition.clone());
      demo.beforeStep();pe._step(1/60);demo.afterStep();steps++;
      assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source);
      assert.equal(pe.getBodies().length,count);
      const samples=demo.playerBodySamples();
      for(const [j,s] of samples.entries()){
        maxRootError=Math.max(maxRootError,B.Vector3.Distance(s.body,s.root));
        maxHostError=Math.max(maxHostError,B.Vector3.Distance(s.body,expected[j]));
        assert.ok(B.Vector3.Distance(s.body,s.root)<1e-6);
        assert.ok(B.Vector3.Distance(s.body,expected[j])<.002);
      }
      if(event){const status=demo.visualHitStatus(event.actorId);assert.ok(status.visualReactionActive);assert.equal(status.impulseApplied,true);assert.deepEqual(status.contact,event.cue.contact);}
      trace.push(samples.map(s=>s.body.asArray().map(x=>Math.round(x*1e5)||0)));
    }
    assert.deepEqual(runEvents,[{actor:"B",tick:21,region:"leftArm",segment:"leftUpperArm"},{actor:"A",tick:153,region:"leftArm",segment:"leftUpperArm"}]);
    assert.ok(demo.actors.every(a=>!demo.visualHitStatus(a.name).visualReactionActive));
    assert.ok(demo.actors.every(a=>demo.visualHitStatus(a.name).progress===1));recovered+=2;
    events.push(runEvents);traces.push(trace);
    assert.ok(demo.playerHitboxSnapshots().every(s=>!s.active));
  }
  assert.deepEqual(traces[0],traces[1]);assert.deepEqual(events[0],events[1]);
  assert.equal(impulses.length,4);
  for(const i of impulses){assert.equal(i.actorId,i.cue.contact.targetActorId);assert.equal(i.result.applied,true);assert.equal(i.result.proxy,"LeftArm");assert.ok(i.result.magnitude>0&&i.result.magnitude<=1);}
  // Closed/changed scenes cannot generate events, and manual/explicit
  // replay routing uses the existing OnHit pathway.
  demo.reset();assert.equal(demo.hitQueryStatus().accepted.length,0);
  assert.ok(demo.playerHitboxSnapshots().every(s=>!s.active));
  demo.setPreset("onhit");assert.equal(demo.stepHitQuery(21),null);
  assert.equal(demo.onHit("B",{id:0,region:"head",directionWorld:[1,0,0],intensity:.2}).ok,true);
  demo.setPreset("interaction");assert.equal(demo.stepHitQuery(21),null);
  demo.dispose();assert.equal(pe.getBodies().length,0);
  console.log("Host hit-window proof:",{steps,events:events[0],impulses:impulses.length,recovered,maxRootError,maxHostError,maxLever:Math.max(...impulses.map(i=>i.lever))});
  engine.dispose();
});
