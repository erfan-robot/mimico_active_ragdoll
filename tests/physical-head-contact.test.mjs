import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {HEAD_CONTACT_LAYER, HEAD_CONTACT_RADIUS} from "../src/physical-head-contact.mjs";
import {headSphere} from "../src/head-clearance.mjs";
const q=n=>{const out=B.Quaternion.Identity();n.computeWorldMatrix(true).decompose(undefined,out,undefined);return out.normalize();};
const angle=(a,b)=>2*Math.acos(Math.min(1,Math.abs(B.Quaternion.Dot(a,b))))*180/Math.PI;
Deno.test("dynamic head contact spheres truly collide, drive bounded cosmetic response and leave host/rig unchanged",async()=>{
 const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
 try {
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const demo=createDuet(B,scene,{combatData:JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"))});
  demo.enable({observers:false});demo.setPreset("authored");demo.setContact(true);
  const pe=scene.getPhysicsEngine(),count=pe.getBodies().length;
  const existing=()=>[...demo.playerBodies.map(x=>[x.shape.filterMembershipMask,x.shape.filterCollideMask]),...demo.actors.flatMap(a=>a.ragdoll.items.map(x=>[x.shape.filterMembershipMask,x.shape.filterCollideMask]))];
  const masks=existing(),step=()=>{demo.beforeStep();pe._step(1/60);demo.afterStep();};
  demo.setPhysicalHeadContact(true); assert.equal(pe.getBodies().length,count+2); assert.equal(demo.headClearanceStatus().enabled,false);
  let native=pe.getBodies().filter(b=>b.shape?.filterMembershipMask===HEAD_CONTACT_LAYER);assert.equal(native.length,2);for(const b of native){assert.equal(b.getMotionType(),B.PhysicsMotionType.DYNAMIC);assert.equal(b.shape.filterCollideMask,HEAD_CONTACT_LAYER);}
  let peak=0,impulse=0,contacts=0,overlap=0,peakVisual=0,nativeSum=0,visualSum=0,visualOff=0,physicalFrames=0;
  demo.setPhysicalHeadContact(false);for(let i=0;i<384;i++){demo.pose(Math.min(i,323)/324);step();if(i>=30&&i<324)visualOff+=demo.headClearanceStatus().nativeOverlap;}demo.reset();demo.setPhysicalHeadContact(true);native=pe.getBodies().filter(b=>b.shape?.filterMembershipMask===HEAD_CONTACT_LAYER);
  for(let i=0;i<384;i++){
   demo.pose(Math.min(i,323)/324);const src=demo.actors.map(x=>x.rig.capture()),roots=demo.playerBodies.map(x=>x.snapshot().position.clone());step();
   const s=demo.physicalHeadStatus();assert.equal(s.radius,HEAD_CONTACT_RADIUS);assert.ok(Number.isFinite(s.overlap)&&Number.isFinite(s.demand));peak=Math.max(peak,s.demand);impulse=Math.max(impulse,s.peakImpulse);contacts=Math.max(contacts,s.events);overlap=Math.max(overlap,s.overlap);if(i>=30&&i<324){nativeSum+=s.overlap;visualSum+=demo.headClearanceStatus().nativeOverlap;physicalFrames++;}
   for(const [j,a] of demo.actors.entries()){assert.deepEqual(a.rig.capture(),src[j]);assert.ok(B.Vector3.Distance(roots[j],demo.playerBodies[j].snapshot().position)<1e-6);for(const [k,n] of a.rig.nodes){let v=a.ragdoll.visual.get(k);assert.ok(v.position.equals(n.position));assert.ok(q(v).asArray().every(Number.isFinite));}let delta=angle(q(a.rig.nodes.get("Head")),q(a.ragdoll.visual.get("Head")));assert.ok(delta<=45.08);peakVisual=Math.max(peakVisual,delta);}
  }
  console.log({contactEvents:contacts,peakDemand:peak,peakImpulse:impulse,peakOverlap:overlap,peakVisual,meanPhysicalOverlap:nativeSum/physicalFrames,meanVisualOverlap:visualSum/physicalFrames,meanVisualOff:visualOff/physicalFrames});
  assert.ok(contacts>0&&impulse>0,"native Havok contacts and impulses");assert.ok(peak>.15&&peakVisual>5,"physical contacts drive visible bounded reaction");assert.ok(nativeSum/physicalFrames<.12,"dynamic head sphere penetration stays bounded after initial reset");assert.ok(visualSum<visualOff*.3,"physical contact reduces measured visual head overlap");assert.deepEqual(existing(),masks);
  demo.setContact(false);assert.equal(demo.physicalHeadStatus().events,0);for(const b of native)assert.equal(b.shape.filterCollideMask,0);for(let i=0;i<30;i++)step();assert.equal(demo.physicalHeadStatus().events,0);assert.equal(demo.headClearanceStatus().amount,0);
  demo.setContact(true);demo.setPreset("onhit");for(const [i,a] of demo.actors.entries())demo.setPlayerBodyTransform(i,new B.Vector3(i?2:-2,0,0),B.Quaternion.RotationAxis(B.Axis.Y,i?-Math.PI/2:Math.PI/2));
  for(let i=0;i<180;i++)step();assert.ok(demo.headClearanceStatus().amount<.001);
  demo.setPhysicalHeadContact(false);assert.equal(pe.getBodies().length,count);assert.equal(demo.physicalHeadStatus(),null);assert.deepEqual(existing(),masks);
  demo.dispose();assert.equal(pe.getBodies().length,0);
 } finally {engine.dispose();}
});
