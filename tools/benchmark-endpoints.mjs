import fs from "node:fs/promises";import path from "node:path";import {fileURLToPath} from "node:url";import assert from "node:assert/strict";import B from "babylonjs";import Havok from "@babylonjs/havok";
import {CharacterRig,CHAINS} from "../src/rig.mjs";import {ActiveVisualRagdoll} from "../src/active-ragdoll.mjs";
const hk=await Havok({wasmBinary:await fs.readFile(new URL("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",import.meta.url))});
const source=await fs.readFile(new URL("../assets/character-lab.babylon",import.meta.url),"utf8");
const position=n=>n.computeWorldMatrix(true).getTranslation();
export async function measureEndpoints(mode="tracking"){
 const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
 await B.SceneLoader.AppendAsync("","data:"+source,scene,null,".babylon");
 scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
 const rig=new CharacterRig(B,scene);rig.resetOffsets();rig.evaluate("Bind pose",0);
 const rag=new ActiveVisualRagdoll(B,scene,rig);if(mode==="baseline"){rag.handPositionWeight=0;rag.footPositionWeight=0;}
 rag.enable({observers:false});const pe=scene.getPhysicsEngine();
 let bendDeviation=0;
 let sum={handVisual:0,footVisual:0,handRaw:0,footRaw:0},max={handVisual:0,footVisual:0,handRaw:0,footRaw:0},cnt=0;
 for(let f=0;f<720;f++){
   const clip=f<120?"Bind pose":f<420?"Walk":"running";
   rig.evaluate(clip,(f%60)/60);
   if(f===50||f===230||f===530)rag.nudge();
   const before=rig.capture();
   rag.beforeStep();pe._step(1/60);rag.afterStep();
   assert.deepEqual(rig.capture(),before,"source pose remains authoritative");
   if(f<120)continue;
   cnt+=2;
   for(const [key,chain] of Object.entries(CHAINS)){
     const type=key.endsWith("Hand")?"hand":"foot";
     const ref=position(rig.nodes.get(key));
     for(const joint of chain)assert.ok(rag.visual.get(joint).position.equals(rig.nodes.get(joint).position),"IK must not change bone length");
     bendDeviation=Math.max(bendDeviation,B.Vector3.Distance(position(rig.nodes.get(chain[1])),position(rag.visual.get(chain[1]))));
     const errors={[type+"Visual"]:B.Vector3.Distance(ref,position(rag.visual.get(key))),[type+"Raw"]:B.Vector3.Distance(ref,rag.rawEndpoint(key))};
     for(const [k,v] of Object.entries(errors)){sum[k]+=v;max[k]=Math.max(max[k],v);}
   }
 }
 const result={mean:Object.fromEntries(Object.entries(sum).map(([k,v])=>[k,+(v/cnt*100).toFixed(2)])),max:Object.fromEntries(Object.entries(max).map(([k,v])=>[k,+(v*100).toFixed(2)])),bendDeviationCm:bendDeviation*100};
 rag.disable();engine.dispose();return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))for(const mode of ["baseline","tracking"])console.log(mode,JSON.stringify(await measureEndpoints(mode)));
