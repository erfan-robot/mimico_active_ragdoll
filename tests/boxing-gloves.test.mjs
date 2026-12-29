import assert from "node:assert/strict";
import fs from "node:fs/promises";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {createColliderDebug} from "../src/collider-debug.mjs";
import {BOXING_GLOVE_RADIUS} from "../src/actor/active-visual-ragdoll.mjs";
import {LAB_HIT_WINDOWS} from "../src/host-hit-windows.mjs";
import {AUTHORED_DURATION} from "../src/duet-rig.mjs";
import {worldPosition} from "../src/rig.mjs";

Deno.test("equipped glove slots reuse constrained hand bodies, report native clash and body contacts, and preserve host/rig",async()=>{
 const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
 await B.SceneLoader.AppendAsync("","data:"+await fs.readFile(new URL("../assets/character-lab.babylon",import.meta.url),"utf8"),scene,null,".babylon");
 const hk=await Havok({wasmBinary:await fs.readFile(new URL("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",import.meta.url))});
 scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
 const duet=createDuet(B,scene);duet.enable({observers:false});const pe=scene.getPhysicsEngine(),debug=createColliderDebug(B,scene);
 const keys=["LeftHand","RightHand"],count=pe.getBodies().length;
 const original=duet.actors.flatMap(a=>keys.map(k=>({a,k,body:a.ragdoll.handItems.get(k).body,shape:a.ragdoll.handItems.get(k).shape,metadata:a.ragdoll.proxies.get(k).metadata.visualPhysics,link:a.ragdoll.handItems.get(k).link,links:[...a.ragdoll.links]})));
 const meta=original.map(x=>JSON.stringify(x.metadata));
 try{
  debug.sync(duet.actors,[]);const bareDebug=scene.getMeshByName("A_DEBUG_LeftHand");
  duet.setPreset("gloveClash");assert.equal(duet.gloveStatus().slots.length,4);assert.equal(pe.getBodies().length,count);
  debug.sync(duet.actors,[]);assert.ok(bareDebug.isDisposed());assert.equal(debug.counts().ragdoll,26);
  for(const [i,x] of original.entries()){
   const item=x.a.ragdoll.handItems.get(x.k);
   assert.equal(item.body,x.body);assert.notEqual(item.shape,x.shape);assert.equal(item.body.getMotionType(),B.PhysicsMotionType.DYNAMIC);assert.equal(item.link,x.link);
   assert.deepEqual(x.a.ragdoll.links,x.links);assert.equal(x.a.ragdoll.visualShape(x.k).radius,BOXING_GLOVE_RADIUS);assert.equal(JSON.stringify(x.metadata),meta[i]);
   assert.equal(item.shape.filterMembershipMask,x.a.ragdoll.visualLayer);
  }
  const metrics=[];
  for(const on of [true,false,true]){
   duet.setContact(on);duet.reset();let finalGap=0,rawFinalGap=0;
   for(let f=0;f<360;f++){
    duet.pose(Math.min(1,f/120));const targets=duet.actors.map(x=>({pose:x.rig.capture(),root:x.root.position.asArray()}));
    duet.beforeStep();pe._step(1/60);duet.afterStep();
    assert.deepEqual(duet.actors.map(x=>({pose:x.rig.capture(),root:x.root.position.asArray()})),targets);
    if(f>320){finalGap+=duet.handGap()/39;rawFinalGap+=duet.rawHandGap()/39;}
   }
   const state=duet.gloveStatus();
   assert.ok(state.slots.every(s=>s.physicalContactPoint?.every(Number.isFinite)&&s.displayedContactPoint.every(Number.isFinite)&&s.sourceContactPoint.every(Number.isFinite)&&s.sourceCenter.every(Number.isFinite)));
   for(const s of state.slots){
    const actor=duet.actors.find(a=>a.name===s.actorId),native=actor.ragdoll.handItems.get(s.hand),mount=scene.getTransformNodeByName(s.actorId+" boxing glove "+s.hand);
    assert.ok(B.Vector3.Distance(worldPosition(mount),worldPosition(actor.ragdoll.visual.get(s.hand)))<1e-6);
    assert.ok(B.Vector3.Distance(B.Vector3.TransformCoordinates(B.Vector3.FromArray(s.localContactPoint),native.node.computeWorldMatrix(true)),B.Vector3.FromArray(s.physicalContactPoint))<1e-6);
   }
   if(on){
    assert.ok(state.clashes>10);assert.ok(state.peakImpulse>0);assert.ok(state.recent.some(e=>e.kind==="glove-clash"&&e.a.glove&&e.b.glove&&e.pointWorld.every(Number.isFinite)));
    assert.ok(Object.isFrozen(state.recent)&&Object.isFrozen(state.recent[0].pointWorld));
   }else{assert.equal(state.clashes,0);assert.equal(state.bodyContacts,0);}
   assert.equal(pe.getBodies().length,count);metrics.push({on,clashes:state.clashes,bodyContacts:state.bodyContacts,peakImpulse:state.peakImpulse,finalGap,rawFinalGap});
  }
  console.log("Glove clash fixed-step proof",metrics);
  assert.ok(metrics[0].finalGap>metrics[1].finalGap+.025,"physical clash visibly deflects wrists");assert.ok(metrics[0].rawFinalGap>metrics[1].rawFinalGap+.025);
  duet.setPreset("torso");assert.equal(duet.gloveStatus().slots.length,0);duet.setGlovesEquipped(true);duet.setContact(true);
  for(let f=0;f<360;f++){duet.pose(Math.min(1,f/120));duet.beforeStep();pe._step(1/60);duet.afterStep();}
  assert.ok(duet.gloveStatus().bodyContacts>0);
  assert.ok(duet.gloveStatus().recent.some(e=>e.kind==="glove-body"&&e.a.glove!==e.b.glove));
  duet.setView("colliders");assert.equal(scene.meshes.filter(m=>m.name.includes(" padded ")&&m.isEnabled()).length,0);
  duet.setView("ragdoll");assert.equal(scene.meshes.filter(m=>m.name.includes(" padded ")&&m.isEnabled()).length,4);
  duet.setGlovesEquipped(false);debug.sync(duet.actors,[]);assert.equal(duet.gloveStatus().slots.length,0);
  for(const [i,x] of original.entries()){assert.equal(x.a.ragdoll.handItems.get(x.k).body,x.body);assert.equal(x.a.ragdoll.visualShape(x.k).radius,x.metadata.shape.radius);assert.equal(JSON.stringify(x.metadata),meta[i]);}
  assert.equal(scene.meshes.filter(m=>m.name.includes(" padded ")||m.name.includes(" cuff ")).length,0);
  // The host can explicitly query the calibrated source glove (not the
  // deflected visual body) during its own fixed attack windows.
  duet.setCombatClips(JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json")));
  duet.setPreset("hitquery");duet.setGlovesEquipped(true);duet.setContact(false);
  let hostEvents=0;
  const ticks=Math.round(AUTHORED_DURATION*60);
  for(let tick=0;tick<ticks;tick++){
   duet.pose(tick/ticks);
   const window=LAB_HIT_WINDOWS.find(w=>tick>=w.start&&tick<=w.end),event=duet.stepHitQuery(tick);
   if(event){
    assert.ok(window);
    const slot=duet.gloveStatus().slots.find(s=>s.actorId===window.sourceActorId&&s.hand==="RightHand");
    const hits=duet.queryPlayerHitboxes(window.sourceActorId,window.targetActorId,{center:slot.sourceCenter,radius:slot.radius});
    assert.ok(hits.some(h=>h.segmentId===event.cue.contact.segmentId));
    assert.deepEqual(event.cue.contact.pointWorld,hits.find(h=>h.segmentId===event.cue.contact.segmentId).pointWorld);
    hostEvents++;
   }
   assert.equal(duet.stepHitQuery(tick),null);
   duet.beforeStep();pe._step(1/60);duet.afterStep();
  }
  assert.equal(hostEvents,2);assert.equal(duet.gloveStatus().clashes,0);
  duet.setPreset("gloveClash");assert.equal(duet.gloveStatus().slots.length,4);
 }finally{
  debug.dispose();duet.dispose();assert.equal(pe.getBodies().length,0);assert.equal(scene.meshes.filter(m=>m.name.includes(" padded ")||m.name.includes(" cuff ")).length,0);engine.dispose();
 }
});
