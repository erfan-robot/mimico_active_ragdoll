// CPU benchmark: one common Havok world, no rendering, with the original joint
// hierarchy copied per character. Pose evaluation is outside the measurement.
import fs from "node:fs/promises";
import B from "babylonjs";
import HavokPhysics from "@babylonjs/havok";
import {CharacterRig} from "../src/rig.mjs";
import {ActiveVisualRagdoll,authorVisualRig} from "../src/active-ragdoll.mjs";
const hk=await HavokPhysics({wasmBinary:await fs.readFile(new URL("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",import.meta.url))});
const source=await fs.readFile(new URL("../assets/character-lab.babylon",import.meta.url),"utf8");
const pct=(xs,p)=>xs[Math.min(xs.length-1,Math.floor(xs.length*p))];
for(const count of [1,2,4,8]){
 const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
 await B.SceneLoader.AppendAsync("","data:"+source,scene,null,".babylon");
 scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
 const rig=new CharacterRig(B,scene);rig.resetOffsets();rig.evaluate("Bind pose",0);
 const ragdolls=[new ActiveVisualRagdoll(B,scene,rig)];
 const clones=[];
 const originals=[...rig.nodes];const byNode=new Map(originals.map(([k,n])=>[n,k]));
 for(let i=1;i<count;i++){
   const nodes=new Map();
   const parent=rig.nodes.get("Hips").parent;
   const root=new B.TransformNode("bench_root"+i,scene);root.rotationQuaternion=B.Quaternion.Identity();
   parent.computeWorldMatrix(true).decompose(root.scaling,root.rotationQuaternion,root.position);
   root.position.addInPlace(new B.Vector3(((i%3)-1)*1.8,0,Math.floor(i/3)*1.8-1.8));
   for(const [key,n] of originals){
     const x=new B.TransformNode("bench_"+i+"_"+key,scene);x.rotationQuaternion=B.Quaternion.Identity();nodes.set(key,x);
     x.position.copyFrom(n.position);x.scaling.copyFrom(n.scaling);x.rotationQuaternion.copyFrom(n.rotationQuaternion);
   }
   for(const [key,n] of originals)nodes.get(key).parent=nodes.get(byNode.get(n.parent))||root;
   const authored=authorVisualRig(B,scene,{nodes},{prefix:"bench"+i+"_"});
   clones.push(nodes);
   ragdolls.push(new ActiveVisualRagdoll(B,scene,{nodes},{...authored,skeletons:[],ownFloor:false}));
 }
 for(const rag of ragdolls)rag.enable({observers:false});
 const pe=scene.getPhysicsEngine(),times=[];
 for(let f=0;f<420;f++){
   rig.evaluate("Walk",(f%60)/60);
   for(const nodes of clones)for(const [key,n] of originals){
     const copy=nodes.get(key);copy.position.copyFrom(n.position);copy.scaling.copyFrom(n.scaling);copy.rotationQuaternion.copyFrom(n.rotationQuaternion);
   }
   if(f===140)for(const rag of ragdolls)rag.nudge();
   const start=performance.now();
   for(const rag of ragdolls)rag.beforeStep();
   pe._step(1/60);
   for(const rag of ragdolls)rag.afterStep();
   if(f>=120)times.push(performance.now()-start);
 }
 times.sort((a,b)=>a-b);
 console.log(JSON.stringify({characters:count,bodies:pe.getBodies().length,medianMs:+pct(times,.5).toFixed(3),p95Ms:+pct(times,.95).toFixed(3)}));
 for(const rag of ragdolls)rag.disable();
 engine.dispose();
}
