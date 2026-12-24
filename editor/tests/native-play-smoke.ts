// @ts-nocheck
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import * as B from "@babylonjs/core";
import HavokPhysics from "@babylonjs/havok";
import {_applyScriptsForObject,getScriptByClassForObject} from "babylonjs-editor-tools";
import Controller from "../src/characterController";
const dir=path.resolve("assets/Character Lab.scene");
const read=async folder=>Promise.all((await fs.readdir(path.join(dir,folder))).filter(f=>f.endsWith(".json")).map(async f=>JSON.parse(await fs.readFile(path.join(dir,folder,f),"utf8"))));
async function main(){
 const engine=new B.NullEngine(),scene=new B.Scene(engine);
 const all=[];
 for(const d of await read("nodes")){const n=B.TransformNode.Parse(d,scene,"");n.uniqueId=d.uniqueId;all.push([n,d.metadata?.parentId]);}
 for(const d of await read("skeletons"))B.Skeleton.Parse(d,scene);
 for(const d of await read("meshes")){
   const r=await B.SceneLoader.ImportMeshAsync("","","data:"+JSON.stringify(d),scene,null,".babylon");
   for(const n of r.meshes){const item=d.meshes.find(m=>m.id===n.id);n.uniqueId=item.uniqueId;all.push([n,item.metadata?.parentId]);if(d.basePoseMatrix)n.updatePoseMatrix(B.Matrix.FromArray(d.basePoseMatrix));}
 }
 for(const d of await read("lights")){const n=B.Light.Parse(d,scene,"");n.uniqueId=d.uniqueId;all.push([n,d.metadata?.parentId]);}
 for(const d of await read("cameras")){const n=B.Camera.Parse(d,scene,"");n.uniqueId=d.uniqueId;all.push([n,d.metadata?.parentId]);}
 for(const [n,p] of all)if(p!==undefined)n.parent=all.find(([node])=>node.uniqueId===p)?.[0]||null;
 for(const d of await read("animationGroups"))B.AnimationGroup.Parse(d,scene);

 const hk=await HavokPhysics({wasmBinary:await fs.readFile("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
 assert.ok(scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk)));
 const ctrl=scene.getTransformNodeByName("IK Controls");
 _applyScriptsForObject(scene,ctrl,{"characterController.ts":{default:Controller}},{rootUrl:""});
 scene.onBeforeRenderObservable.notifyObservers(scene);
 const c=getScriptByClassForObject(ctrl,Controller);assert.ok(c?.activeRagdoll?.enabled);
 assert.equal(c.activeRagdoll.items.length,13);
 assert.equal(c.activeRagdoll.links.length,11);
 assert.equal(c.activeRagdoll.items.find(x=>x.key==="Head").body.getMotionType(),B.PhysicsMotionType.ANIMATED);
 assert.equal(c.ragdollEnabled,true);
 assert.equal(c.ragdollHandPosition,.9);assert.equal(c.ragdollFootPosition,.97);
 assert.equal(c.activeRagdoll.handPositionWeight,.9);assert.equal(c.activeRagdoll.footPositionWeight,.97);
 assert.equal(c.ragdollHandSlackCm,2.5);assert.equal(c.ragdollFootSlackCm,1.5);
 assert.equal(c.activeRagdoll.handSlack,.025);assert.equal(c.activeRagdoll.footSlack,.015);
 const pe=scene.getPhysicsEngine();
 let max=0,maxHead=0;
 const worldQ=n=>{const scale=B.Vector3.One(),q=B.Quaternion.Identity();n.computeWorldMatrix(true).decompose(scale,q,undefined);return q.normalize();};
 function verifyHead(){
   for(const k of ["Neck","Head","HeadTop_End"]){
     const a=worldQ(c.activeRagdoll.visual.get(k)),b=worldQ(c.rig.nodes.get(k)),error=2*Math.acos(Math.max(0,Math.min(1,Math.abs(B.Quaternion.Dot(a,b)))))*180/Math.PI;
     maxHead=Math.max(maxHead,error);assert.ok(error<.08,k+" native head angular error "+error);
   }
 }
 for(let f=0;f<120;f++){
   if(f===20)c.activeRagdoll.nudge();
   if(f===40){c.headLook=1;c.rig.controls.get("HeadLook").position.x+=.3;}
   const before=c.rig.capture();
   scene.onBeforePhysicsObservable.notifyObservers(scene);pe._step(1/60);scene.onAfterPhysicsObservable.notifyObservers(scene);
   assert.deepEqual(c.rig.capture(),before);
   max=Math.max(max,c.activeRagdoll.stats.error);verifyHead();
   scene.onBeforeRenderObservable.notifyObservers(scene);verifyHead();
 }
 assert.ok(max>1);
 assert.ok(c.activeRagdoll.stats.handError<.06);assert.ok(c.activeRagdoll.stats.footError<.06);
 assert.equal(c.ragdollNeutral,.15);assert.equal(c.ragdollGravity,1);
 c.ragdollNeutral=1;c.ragdollGravity=0;scene.onBeforeRenderObservable.notifyObservers(scene);
 assert.equal(c.activeRagdoll.endpointWeight("LeftHand"),0);assert.equal(c.activeRagdoll.endpointWeight("RightFoot"),0);
 for(let f=0;f<360;f++){
   scene.onBeforePhysicsObservable.notifyObservers(scene);pe._step(1/60);scene.onAfterPhysicsObservable.notifyObservers(scene);
   verifyHead();
 }
 console.log("Native locked neck/head max angular error",maxHead.toFixed(5));
 c.ragdollEnabled=false;scene.onBeforeRenderObservable.notifyObservers(scene);
 assert.equal(pe.getBodies().length,0);
 c.ragdollEnabled=true;scene.onBeforeRenderObservable.notifyObservers(scene);
 assert.equal(pe.getBodies().length,14);
 c.onStop();assert.equal(pe.getBodies().length,0);engine.dispose();
 console.log("Native metadata, script lifecycle and Havok LH verified; peak mean rotation deviation",max.toFixed(2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
