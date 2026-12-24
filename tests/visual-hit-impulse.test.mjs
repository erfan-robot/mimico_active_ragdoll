import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";

Deno.test("one bounded visual impulse reaches the selected native Havok proxy, never PlayerBody, other actor or pinned head",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const demo=createDuet(B,scene,{combatData:JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"))});
  demo.enable({observers:false});demo.setPreset("playerbody");demo.setContact(false);
  const pe=scene.getPhysicsEngine(),[a,b]=demo.actors;
  for(let i=0;i<30;i++){demo.beforeStep();pe._step(1/60);demo.afterStep();}
  const proxy=a.ragdoll.items.find(x=>x.key==="LeftArm");
  const source=()=>demo.actors.map(x=>x.rig.capture()),hosts=()=>demo.playerBodies.map(x=>[x.node.position.asArray(),x.node.rotationQuaternion.asArray(),x.body.getLinearVelocity().asArray()]);
  const other=()=>b.ragdoll.items.map(x=>x.body.getLinearVelocity().asArray());
  const snap=[source(),hosts(),other()],velocity=proxy.body.getLinearVelocity().clone();
  const raw={id:1,region:"leftArm",directionWorld:[1,0,0],intensity:1};
  assert.ok(demo.onHit("A",raw).ok);
  const cue=demo.takeVisualHit("A");
  const result=a.ragdoll.applyVisualHitImpulse(cue);
  assert.equal(result.proxy,"LeftArm");assert.ok(result.applied&&result.magnitude>0&&result.magnitude<=1);
  const after=proxy.body.getLinearVelocity().clone();
  assert.ok(B.Vector3.Distance(velocity,after)>.05,"actual native selected body velocity changed");
  assert.deepEqual([source(),hosts(),other()],snap);
  assert.equal(a.ragdoll.applyVisualHitImpulse(cue).reason,"duplicate-or-old-id");
  assert.ok(after.equals(proxy.body.getLinearVelocity()),"duplicate impulse did not stack");
  assert.equal(a.ragdoll.applyVisualHitImpulse({...raw,id:2,intensity:NaN}).ok,false);
  assert.ok(after.equals(proxy.body.getLinearVelocity()));
  assert.equal(a.ragdoll.applyVisualHitImpulse({...raw,id:2,intensity:0}).applied,false);
  assert.ok(after.equals(proxy.body.getLinearVelocity()));
  const head=a.ragdoll.items.find(x=>x.key==="Head"),headVelocity=head.body.getLinearVelocity().clone();
  const torso=a.ragdoll.items.find(x=>x.key==="Spine2"),torsoVelocity=torso.body.getLinearVelocity().clone();
  const headResult=a.ragdoll.applyVisualHitImpulse({...raw,id:3,region:"head"});
  assert.equal(headResult.proxy,"Spine2");assert.ok(headResult.applied);
  assert.equal(head.body.getMotionType(),B.PhysicsMotionType.ANIMATED);
  assert.ok(headVelocity.equals(head.body.getLinearVelocity()));
  assert.ok(B.Vector3.Distance(torso.body.getLinearVelocity(),torsoVelocity)>.05);
  assert.deepEqual([source(),hosts(),other()],snap);
  for(let i=0;i<90;i++){demo.beforeStep();pe._step(1/60);demo.afterStep();}
  for(const item of a.ragdoll.items)assert.ok(item.body.getLinearVelocity().asArray().every(Number.isFinite));
  demo.reset();assert.ok(a.ragdoll.applyVisualHitImpulse(raw).ok,"reset starts a new visual cue session");
  demo.dispose();assert.equal(pe.getBodies().length,0);engine.dispose();
  console.log("Visual impulse only:",result,"velocity difference",B.Vector3.Distance(velocity,after));
});
