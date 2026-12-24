import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {CharacterRig} from "../src/rig.mjs";
import {ActiveVisualRagdoll,NEUTRAL_PROFILE} from "../src/active-ragdoll.mjs";
const deg=r=>r*180/Math.PI;
const angle=(a,b)=>deg(Math.acos(Math.max(-1,Math.min(1,B.Vector3.Dot(a.normalizeToNew(),b.normalizeToNew())))));
function dir(rag,key,q){
 const shape=rag.proxies.get(key).metadata.visualPhysics.shape;
 const vector=B.Vector3.FromArray(shape.b).subtract(B.Vector3.FromArray(shape.a));
 const out=B.Vector3.Zero();vector.rotateByQuaternionToRef(q,out);return out;
}
test("NBP targets and integrated angles remain correct below the neck, while head is locked", async()=>{
 const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
 await B.SceneLoader.AppendAsync("","data:"+await fs.readFile(new URL("../assets/character-lab.babylon",import.meta.url),"utf8"),scene,null,".babylon");
 const hk=await Havok({wasmBinary:await fs.readFile(new URL("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",import.meta.url))});
 scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
 const rig=new CharacterRig(B,scene);rig.evaluate("Bind pose",0);
 const source=rig.capture(),rag=new ActiveVisualRagdoll(B,scene,rig);rag.enable({observers:false});
 rag.neutralBlend=1;
 const goal=rag.goalPoses();
 const up=rig.nodes.get("Neck").getAbsolutePosition().subtract(rig.nodes.get("Hips").getAbsolutePosition()).normalize();
 const across=rig.nodes.get("LeftArm").getAbsolutePosition().subtract(rig.nodes.get("RightArm").getAbsolutePosition()).normalize();
 const hipFlex=(key,q)=>{const thigh=dir(rag,key,q),sagittal=thigh.subtract(across.scale(B.Vector3.Dot(thigh,across)));return angle(up.scale(-1),sagittal);};
 for(const side of ["Left","Right"]){
   const thigh=side+"UpLeg";assert.ok(Math.abs(hipFlex(thigh,goal.get(thigh).q)-52)<1);
   for(const [a,b,flex] of [["Arm","ForeArm",NEUTRAL_PROFILE.elbowFlex],["UpLeg","Leg",NEUTRAL_PROFILE.kneeFlex]]){
     const keyA=side+a,keyB=side+b;
     assert.ok(Math.abs(angle(dir(rag,keyA,goal.get(keyA).q),dir(rag,keyB,goal.get(keyB).q))-flex)<.02);
     const limits=rag.proxies.get(keyB).metadata.visualPhysics.link.angularLimits;
     assert.ok(limits[0][0]<0&&limits[0][1]>100&&limits[1][1]<60&&limits[2][1]<30);
   }
 }
 const pe=scene.getPhysicsEngine(),earthGravity=pe.gravity.clone();
 rag.setGravityScale(0);
 for(let f=0;f<480;f++){rag.beforeStep();pe._step(1/60);rag.afterStep();}
 let actual={};
 for(const side of ["Left","Right"]){
   const thigh=side+"UpLeg";actual[thigh]=+hipFlex(thigh,rag.proxies.get(thigh).rotationQuaternion).toFixed(1);
   assert.ok(Math.abs(actual[thigh]-52)<8);
   for(const [a,b,flex] of [["Arm","ForeArm",NEUTRAL_PROFILE.elbowFlex],["UpLeg","Leg",NEUTRAL_PROFILE.kneeFlex]]){
     const keyA=side+a,keyB=side+b;
     const qA=rag.proxies.get(keyA).rotationQuaternion,qB=rag.proxies.get(keyB).rotationQuaternion;
     const measured=angle(dir(rag,keyA,qA),dir(rag,keyB,qB));
     actual[keyB]=+measured.toFixed(1);
     assert.ok(Math.abs(measured-flex)<8,keyB+" expected "+flex+" measured "+measured);
   }
 }
 console.log("Integrated NBP flexion at 0g:",JSON.stringify(actual));
 assert.ok(pe.gravity.equals(earthGravity));
 assert.deepEqual(rig.capture(),source,"relaxation must not write back to replay");
 const worldQ=n=>{const q=B.Quaternion.Identity();n.computeWorldMatrix(true).decompose(undefined,q,undefined);return q.normalize();};
 for(const k of ["Neck","Head","HeadTop_End"])assert.ok(Math.abs(B.Quaternion.Dot(worldQ(rag.visual.get(k)),worldQ(rig.nodes.get(k))))>.999999);
 rag.setGravityScale(1);rag.neutralBlend=0;
 for(const [key,p] of rag.goalPoses())assert.ok(Math.abs(B.Quaternion.Dot(worldQ(rig.nodes.get(key)),p.q))>.99999);
 rag.disable();engine.dispose();
});
