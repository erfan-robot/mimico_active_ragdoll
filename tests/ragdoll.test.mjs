import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import B from "babylonjs";
import HavokPhysics from "@babylonjs/havok";
import {CharacterRig} from "../src/rig.mjs";
import {ActiveVisualRagdoll,LAYERS} from "../src/active-ragdoll.mjs";
test("Havok active ragdoll tracks the real Mimico rig, leaves the replay pose unchanged and disables cleanly", async()=>{
 const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
 await B.SceneLoader.AppendAsync("","data:"+await fs.readFile(new URL("../assets/character-lab.babylon",import.meta.url),"utf8"),scene,null,".babylon");
 const hk=await HavokPhysics({wasmBinary:await fs.readFile(new URL("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",import.meta.url))});
 assert.ok(scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk)));
 const rig=new CharacterRig(B,scene);rig.resetOffsets();rig.evaluate("Bind pose",0);
 const headMeta=scene.getTransformNodeByName("PHY_Head").metadata.visualPhysics;
 assert.equal(headMeta.motion,"visualFollower");assert.equal(headMeta.link,null);
 // Simulate older 0.2.2-authored head metadata: the browser-only patch
 // must ignore its obsolete dynamic neck constraint as well.
 headMeta.link={parent:"Spine2",limit:.9};
 const rag=new ActiveVisualRagdoll(B,scene,rig);rag.enable({observers:false});
 assert.equal(rag.items.length,13);assert.equal(rag.links.length,11);
 assert.equal(rag.items.find(x=>x.key==="Head").body.getMotionType(),B.PhysicsMotionType.ANIMATED);
 assert.equal(rag.items.find(x=>x.key==="Head").link,null);
 assert.equal(rag.visual.size,33);
 assert.ok(rag.skinLinks.every(x=>x.bone.getTransformNode()===rag.visual.get(x.key)));
 assert.ok(rag.items.every(x=>x.shape.filterMembershipMask===LAYERS.VISUAL&&x.shape.filterCollideMask===LAYERS.VISUAL_WORLD));
 const pe=scene.getPhysicsEngine();
 const gameplayNode=new B.TransformNode("Gameplay test body",scene);
 gameplayNode.position.copyFrom(rag.proxies.get("Spine2").position);
 const gameplayStart=gameplayNode.position.clone();
 const gameplayBody=new B.PhysicsBody(gameplayNode,B.PhysicsMotionType.DYNAMIC,false,scene);
 const gameplayShape=new B.PhysicsShapeSphere(B.Vector3.Zero(),.5,scene);
 gameplayShape.filterMembershipMask=LAYERS.GAMEPLAY;gameplayShape.filterCollideMask=LAYERS.GAMEPLAY_WORLD;
 gameplayBody.shape=gameplayShape;gameplayBody.setGravityFactor(0);gameplayBody.setMassProperties({mass:1});
 let maximum=0,maxError=0,maxHead=0,maxNeck=0,maxHeadOffset=0;
 const worldQ=n=>{const q=B.Quaternion.Identity(),scale=B.Vector3.One();n.computeWorldMatrix(true).decompose(scale,q,undefined);return q.normalize();};
 const diff=(a,b)=>2*Math.acos(Math.max(0,Math.min(1,Math.abs(B.Quaternion.Dot(a,b)))))*180/Math.PI;
 const neutralLook=rig.controls.get("HeadLook").position.clone();
 for(let f=0;f<360;f++){
   if(f===50){rig.headWeight=1;rig.controls.get("HeadLook").position.copyFrom(neutralLook.add(new B.Vector3(.26,.12,0)));}
   if(f===100){rig.headWeight=0;}
   rig.evaluate(f<80?"Bind pose":"Walk",(f%60)/60);
   if(f===30||f===150)rag.nudge();
   const expected=rig.capture();
   rag.beforeStep();pe._step(1/60);rag.afterStep();
   assert.deepEqual(rig.capture(),expected,"visual physics must not modify source rig");
   for(const item of rag.items){
     assert.ok(item.node.position.asArray().every(Number.isFinite));
     assert.ok(item.node.rotationQuaternion.asArray().every(Number.isFinite));
     const p=rig.nodes.get(item.key).getAbsolutePosition();
     maximum=Math.max(maximum,B.Vector3.Distance(p,item.node.position));
   }
   maxError=Math.max(maxError,rag.stats.error);
   assert.ok(rag.visual.get("Head").rotationQuaternion.asArray().every(Number.isFinite));
   for(const key of ["Neck","Head","HeadTop_End"]){
     const visual=rag.visual.get(key),target=rig.nodes.get(key);
     const err=diff(worldQ(visual),worldQ(target));
     if(key==="Neck")maxNeck=Math.max(maxNeck,err);else maxHead=Math.max(maxHead,err);
     assert.ok(err<.08,key+" world orientation must follow the source, got "+err);
     assert.ok(visual.position.equals(target.position),key+" local position must remain connected to parent");
   }
   maxHeadOffset=Math.max(maxHeadOffset,B.Vector3.Distance(rag.visual.get("Head").getAbsolutePosition(),rag.proxies.get("Head").position));
 }
 console.log("Active Mimico:", maximum.toFixed(3),"m max body offset,",maxError.toFixed(1),"deg mean rotation error; rolling",rag.stats.stepMs.toFixed(3),"ms");
 console.log("Locked neck/head:",maxNeck.toFixed(5),maxHead.toFixed(5),"deg max visual angular error; max head collider lag",maxHeadOffset.toFixed(3),"m");
 assert.ok(maxHeadOffset<.35,"head collider remains near the visual head");
 assert.ok(maximum<1.6,"ragdoll remained near reference");
 assert.ok(maxError>1,"ragdoll shows visible physical response");
 const saved=rig.capture();
 rag.reset();rag.beforeStep();pe._step(1/60);rag.afterStep();rag.disable();
 assert.deepEqual(rig.capture(),saved);
 assert.ok(rag.skinLinks.every(x=>x.bone.getTransformNode()===x.original));
 assert.ok(B.Vector3.Distance(gameplayStart,gameplayNode.position)<.00001,"overlapping gameplay body was never pushed");
 assert.equal(pe.getBodies().length,1,"only the independent gameplay body remains");
 gameplayBody.dispose();gameplayShape.dispose();gameplayNode.dispose();
 assert.equal(pe.getBodies().length,0);
 engine.dispose();
});
