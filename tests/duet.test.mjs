import assert from "node:assert/strict";
import fs from "node:fs/promises";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {LAYERS,outsideSlack} from "../src/active-ragdoll.mjs";
import {worldPosition,CHAINS} from "../src/rig.mjs";

Deno.test("endpoint slack preserves in-radius displacement, corrects only the excess",()=>{
  assert.equal(outsideSlack(new B.Vector3(.01,0,0),.025).length(),0);
  assert.ok(Math.abs(outsideSlack(new B.Vector3(.03,.04,0),.025).length()-.025)<1e-8);
  assert.ok(outsideSlack(new B.Vector3(.03,.04,0),0).equals(new B.Vector3(.03,.04,0)));
});
Deno.test("two independent skin rigs interact only on opt-in visual layers, and never write back to target poses",async()=>{
 const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
 await B.SceneLoader.AppendAsync("","data:"+await fs.readFile(new URL("../assets/character-lab.babylon",import.meta.url),"utf8"),scene,null,".babylon");
 const hk=await Havok({wasmBinary:await fs.readFile(new URL("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",import.meta.url))});
 scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
 const duet=createDuet(B,scene);duet.enable({observers:false});
 const [a,b]=duet.actors,pe=scene.getPhysicsEngine();
 assert.equal(pe.getBodies().length,27);
 assert.equal(a.ragdoll.links.length+b.ragdoll.links.length,22);
 for(const joint of a.rig.names)assert.notEqual(a.rig.nodes.get(joint),b.rig.nodes.get(joint));
 for(const m of b.meshes)assert.ok(a.meshes.every(n=>m.skeleton!==n.skeleton));
 for(const actor of duet.actors)assert.ok(actor.ragdoll.skinLinks.every(x=>x.bone.getTransformNode()===actor.ragdoll.visual.get(x.key)));
 const gameplay=new B.TransformNode("Independent gameplay body",scene);gameplay.position.set(0,1.13,-.2);
 const start=gameplay.position.clone();
 const body=new B.PhysicsBody(gameplay,B.PhysicsMotionType.DYNAMIC,false,scene),shape=new B.PhysicsShapeSphere(B.Vector3.Zero(),.5,scene);
 shape.filterMembershipMask=LAYERS.GAMEPLAY;shape.filterCollideMask=LAYERS.GAMEPLAY_WORLD;
 body.shape=shape;body.setGravityFactor(0);body.setMassProperties({mass:1});
 let rawEvents=0;
 const other=new Set(b.ragdoll.items.map(i=>i.body));
 for(const item of a.ragdoll.items)item.body.getCollisionObservable().add(ev=>{
  if(other.has(ev.collider)||other.has(ev.collidedAgainst))rawEvents++;
 });
 const results=[];
 for(const enabled of [true,false,true]){
  duet.setContact(enabled);duet.reset();rawEvents=0;
  assert.deepEqual(duet.visualContactStatus(a.name),{actorId:a.name,tick:0,contacts:[]});
  let starts=0,updates=0;
  let peakImpulse=0,contactPairs=new Set(),markers=0;
  for(const a of duet.actors)for(const hand of ["LeftHand","RightHand"]){
    const item=a.ragdoll.handItems.get(hand);assert.equal(item.body.getMotionType(),B.PhysicsMotionType.DYNAMIC);assert.equal(item.link.parent,hand.replace("Hand","ForeArm"));
  }
  for(let f=0;f<360;f++){
   duet.pose(Math.min(1,f/120));
   const source=duet.actors.map(x=>x.rig.capture());
   duet.beforeStep();pe._step(1/60);duet.afterStep();
   assert.deepEqual(duet.actors.map(x=>x.rig.capture()),source);
   const one=duet.visualContactStatus(a.name),two=duet.visualContactStatus(b.name);
   assert.equal(one.tick,f+1);assert.equal(two.tick,one.tick);
   assert.equal(one.contacts.length,two.contacts.length);
   const active=one.contacts.filter(x=>x.contact.phase!=="end");
   assert.equal(new Set(active.map(x=>x.self.segment+"/"+x.peer.segment)).size,active.length);
   assert.ok(active.length<=duet.state.stepContacts);
   for(const [i,x] of one.contacts.entries()){
     assert.equal(x.self.actorId,a.name);assert.equal(x.peer.actorId,b.name);
     assert.deepEqual(two.contacts[i].self,x.peer);assert.deepEqual(two.contacts[i].peer,x.self);
     if(x.contact.phase==="start")starts++;
     if(x.contact.phase==="update")updates++;
   }
   if(!enabled)assert.equal(one.contacts.length,0);
   for(const actor of duet.actors)for(const chain of Object.values(CHAINS))for(const key of chain){
    const v=actor.ragdoll.visual.get(key);assert.ok(v.position.equals(actor.rig.nodes.get(key).position));
    assert.ok(worldPosition(v).asArray().every(Number.isFinite));
   }
   peakImpulse=Math.max(peakImpulse,duet.state.lastImpulse);
   for(const pair of duet.state.lastPairs)contactPairs.add(pair);
   markers=Math.max(markers,duet.state.recentContacts.length);
   for(const c of duet.state.recentContacts)assert.ok(c.point.asArray().every(Number.isFinite));
  }
  for(const [actor,layer,peer] of [[a,LAYERS.VISUAL,LAYERS.VISUAL_PARTNER],[b,LAYERS.VISUAL_PARTNER,LAYERS.VISUAL]]){
   for(const i of actor.ragdoll.items){
    assert.equal(i.shape.filterMembershipMask,layer);
    assert.equal(i.shape.filterCollideMask,LAYERS.VISUAL_WORLD|(enabled?peer:0));
   }
  }
  if(enabled){assert.ok(starts>0&&updates>0);assert.ok(rawEvents>25);assert.ok(peakImpulse>.01);assert.ok(contactPairs.has("LeftHand / RightHand"));assert.ok(markers>0);}
  else assert.equal(rawEvents,0);
  const position=a.ragdoll.rawEndpoint(a.hand);
  results.push({enabled,rawEvents,peakImpulse,position,gap:duet.handGap()});
 }
 assert.ok(B.Vector3.Distance(results[0].position,results[1].position)>.025,"real contact changes physical wrist location");
 assert.ok(results[0].gap>results[1].gap+.06,"contact must visibly move wrists apart");
 for(const [preset,expected] of [["sweep","LeftHand / RightHand"],["torso","LeftHand / Spine2"]]){
   duet.setPreset(preset);duet.setContact(true);let pairs=new Set();
   for(let f=0;f<360;f++){duet.pose(Math.min(1,f/120));duet.beforeStep();pe._step(1/60);duet.afterStep();for(const pair of duet.state.lastPairs)pairs.add(pair);}
   assert.ok(pairs.has(expected),preset+" expected "+expected+" got "+[...pairs]);
 }
 assert.ok(B.Vector3.Distance(gameplay.position,start)<.00001,"visual bodies cannot push gameplay");
 for(const mode of ["target","ragdoll","compare","colliders"]){
  const before=pe.getBodies().length;duet.setView(mode);assert.equal(pe.getBodies().length,before);
  for(const actor of duet.actors)assert.ok(actor.ragdoll.skinLinks.every(x=>x.bone.getTransformNode()===(mode==="target"?x.original:actor.ragdoll.visual.get(x.key))));
 }
 duet.setTolerance(.045,.03);assert.equal(a.ragdoll.handSlack,.045);assert.equal(b.ragdoll.footSlack,.03);
 duet.dispose();assert.equal(duet.visualContactStatus(a.name).contacts.length,0);assert.equal(pe.getBodies().length,1);body.dispose();shape.dispose();gameplay.dispose();
 assert.equal(pe.getBodies().length,0);
 engine.dispose();console.log("Duet peer events/peak impulse:",results.map(({enabled,rawEvents,peakImpulse})=>({enabled,rawEvents,peakImpulse})));
});
