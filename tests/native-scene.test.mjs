import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import B from "babylonjs";
import {CharacterRig,worldPosition} from "../src/rig.mjs";
import {CONTROLLER_DEFAULTS} from "../tools/native-script-metadata.mjs";
const dir=new URL("../editor/assets/Character%20Lab.scene/",import.meta.url);
const read=async folder=>Promise.all((await fs.readdir(new URL(folder+"/",dir))).filter(f=>f.endsWith(".json")).map(async f=>JSON.parse(await fs.readFile(new URL(folder+"/"+f,dir),"utf8"))));
test("Native editor scene files can be assembled by Babylon parsers in editor load order",async()=>{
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
 assert.equal(scene.animationGroups.length,17);
 assert.equal(scene.getMeshByName("body").skeleton?.bones.length,33);
 assert.equal(scene.getMeshByName("face").skeleton?.bones.length,33);
 assert.equal(scene.getMeshByName("CTRL_LeftFoot").parent?.name,"IK Controls");
 assert.equal(scene.getTransformNodeByName("mixamorigLeftLeg").parent?.name,"mixamorigLeftUpLeg");
 // Desktop's SceneLoader skeleton plugin may resolve links during loading; verify them.
 const b=scene.skeletons[0].bones[0];
 assert.equal(b.getTransformNode()?.name,"mixamorigHips");
 const ctrl=scene.getTransformNodeByName("IK Controls");
 assert.equal(ctrl.metadata.scripts[0].key,"characterController.ts");
 assert.deepEqual(ctrl.metadata.scripts[0].values,CONTROLLER_DEFAULTS,"All Inspector decorator defaults must be serialized for editor Play");
 const rig=new CharacterRig(B,scene);rig.resetOffsets();rig.evaluate("Bind pose",0);rig.snapControls();
 const a=worldPosition(rig.nodes.get("LeftArm")),c=worldPosition(rig.nodes.get("LeftHand"));
 const target=a.add(c.subtract(a).scale(.72)).add(new B.Vector3(0,.1,0));
 rig.controls.get("LeftHand").position.copyFrom(target);rig.weights.LeftHand=1;rig.evaluate("Bind pose",0);
 assert.ok(rig.errors.LeftHand<.003,"LH error "+rig.errors.LeftHand);
 engine.dispose();
});
