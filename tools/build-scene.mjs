import B from "babylonjs";
import "babylonjs-loaders";
import fs from "node:fs/promises";
import path from "node:path";
import {CharacterRig,CONTROL_NAMES} from "../src/rig.mjs";
import {createControllerScript} from "./native-script-metadata.mjs";
import {authorVisualRig} from "../src/active-ragdoll.mjs";
import {assertSceneGenerationReady} from "./scene-generation-preflight.ts";
await assertSceneGenerationReady();
const write=async(p,d)=>{await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,typeof d==="string"?d:JSON.stringify(d,(_,v)=>ArrayBuffer.isView(v)?Array.from(v):v));};
const engine=new B.NullEngine();
const data=new Uint8Array(await fs.readFile("assets/character.glb"));
async function makeScene(rightHanded) {
  const s=new B.Scene(engine);s.useRightHandedSystem=rightHanded;
  const container=await B.SceneLoader.LoadAssetContainerAsync("",data,s,null,".glb");
  container.addAllToScene();s.animationGroups.forEach(a=>a.stop());
  s.clearColor=new B.Color4(.052,.073,.105,1);
  s.ambientColor=new B.Color3(.14,.16,.2);
  const camera=new B.ArcRotateCamera("Lab camera",rightHanded?Math.PI/2:-Math.PI/2,1.32,4.35,new B.Vector3(0,1.16,0),s);
  camera.lowerRadiusLimit=1.5;camera.upperRadiusLimit=12;camera.wheelPrecision=70;camera.minZ=.01;camera.maxZ=100;s.activeCamera=camera;
  const hemi=new B.HemisphericLight("Ambient",new B.Vector3(0,1,0),s);hemi.intensity=.85;hemi.groundColor=new B.Color3(.35,.4,.5);
  const key=new B.DirectionalLight("Key",new B.Vector3(-.4,-1,rightHanded?-.5:.5),s);key.intensity=1.35;key.position.set(3,5,rightHanded?4:-4);
  const rim=new B.DirectionalLight("Rim",new B.Vector3(.65,-.3,rightHanded?.8:-.8),s);rim.intensity=.7;rim.diffuse=new B.Color3(.45,.7,1);
  const floor=B.MeshBuilder.CreateGround("Stage",{width:8,height:8,subdivisions:1},s);
  const mat=(name,color)=>{const m=new B.StandardMaterial(name,s);m.diffuseColor=B.Color3.FromHexString(color);m.specularColor=B.Color3.Black();return m;};
  floor.material=mat("Stage material","#182431");floor.material.disableLighting=true;floor.material.emissiveColor=B.Color3.FromHexString("#172330");floor.isPickable=false;
  // Grid is scene geometry, not created at runtime.
  const gridLines=[];
  for(let i=-16;i<=16;i++){const z=i*.25;gridLines.push([new B.Vector3(-4,.003,z),new B.Vector3(4,.003,z)],[new B.Vector3(z,.003,-4),new B.Vector3(z,.003,4)]);}
  // thin flat strips instead of LinesMesh (native editor serializes meshes reliably)
  const gridMat=mat("Grid material","#3b4b60");gridMat.disableLighting=true;gridMat.emissiveColor=B.Color3.FromHexString("#2d4051");
  const gridParts=[];for(let i=0;i<gridLines.length;i++){const [a,b]=gridLines[i];const m=B.MeshBuilder.CreateGround("Grid "+i,{width:a.x===b.x?.004:8,height:a.z===b.z?.004:8},s);m.position.copyFrom(a.add(b).scale(.5));m.material=gridMat;m.isPickable=false;gridParts.push(m);}
  const grid=B.Mesh.MergeMeshes(gridParts,true,true);grid.name=grid.id="Stage grid";grid.isPickable=false;
  const markers=new B.TransformNode("IK Controls",s);
  // world-space documents in meters
  for(const name of CONTROL_NAMES){
    const pole=name.endsWith("Pole");const mesh=B.MeshBuilder.CreateSphere("CTRL_"+name,{diameter:pole?.082:.112,segments:12},s);
    mesh.parent=markers;
    const c=name==="Hips"?"#f9d477":name==="HeadLook"?"#c5a5ff":name.startsWith("Left")?"#6ee7d6":"#ff9b72";
    const m=mat("Control "+name,c);m.disableLighting=true;m.emissiveColor=B.Color3.FromHexString(c);m.alpha=pole?.77:1;mesh.material=m;mesh.metadata={control:name};
    mesh.renderingGroupId=2;mesh.isPickable=true;
  }
  const body=s.getMeshByName("body"),face=s.getMeshByName("face");
  body.material.albedoColor=B.Color3.FromHexString("#73BDF3");body.material.roughness=.55;
  face.material.albedoColor=B.Color3.White();face.material.transparencyMode=B.Material.MATERIAL_ALPHABLEND;face.material.useAlphaFromAlbedoTexture=true;
  const rig=new CharacterRig(B,s);rig.snapControls();
  if(!rightHanded)markers.metadata={scripts:[createControllerScript()]};
  // For native LH scene the same helper positions are in the native scene's world coordinates.
  if(!rightHanded){const head=rig.nodes.get("Head");rig.controls.get("HeadLook").position.copyFrom(head.getAbsolutePosition().add(new B.Vector3(0,0,-.8)));}
  authorVisualRig(B,s,rig);
  return s;
}
let s=await makeScene(true);
let serialized=B.SceneSerializer.Serialize(s);
// relative texture path in the saved scene; real texture is supplied with the project.
const faceMat=serialized.materials.find(m=>m.name==="face_mat.001");
faceMat.albedoTexture={name:"01.png",url:"01.png",hasAlpha:true,level:1,coordinatesIndex:0,invertY:false,wrapU:1,wrapV:1};
await write("assets/character-lab.babylon",serialized);
// A browser-only compatibility data module allows existing 0.2.5 scene files
// to acquire the two new authored hand proxies without replacing the large asset.
const hands=serialized.transformNodes.filter(n=>/^PHY_(Left|Right)Hand$/.test(n.name)).map(({name,position,rotationQuaternion,metadata})=>({name,position,rotationQuaternion,metadata}));
await write("src/hand-proxy-data.mjs","// Generated from the authored RH bind scene; used only when old browser scene lacks a wrist.\nexport const HAND_PROXY_DATA="+JSON.stringify(hands,null,2)+";\n");
s.dispose();
// Native Babylon.js Editor 5 project: asset tree equivalent to editor scene serializer.
s=await makeScene(false);
const root="editor";const dir=root+"/assets/Character Lab.scene";
await fs.rm(dir,{recursive:true,force:true});
const allNodes=[...s.meshes,...s.transformNodes,...s.lights,...s.cameras];
const parentMeta=(data,n)=>{data.metadata={...data.metadata,parentId:n.parent?.uniqueId};delete data.parentId;delete data.parentUniqueId;return data;};
for(const m of s.meshes){
  const payload=B.SceneSerializer.SerializeMesh(m,false,false);
  delete payload.skeletons;
  payload.basePoseMatrix=m.getPoseMatrix().asArray();
  for(const entry of payload.meshes){const node=s.getMeshById(entry.id);parentMeta(entry,node);if(entry.materialId==="default material"){delete entry.materialId;delete entry.materialUniqueId;}}
  for(const m of payload.materials||[])if(m.name==="face_mat.001")m.albedoTexture={name:"assets/01.png",url:"assets/01.png",hasAlpha:true,level:1,coordinatesIndex:0,invertY:false,wrapU:1,wrapV:1};
  await write(dir+"/meshes/"+m.uniqueId+".json",payload);
}
for(const [folder,nodes] of [["nodes",s.transformNodes],["lights",s.lights],["cameras",s.cameras]])for(const n of nodes)await write(dir+"/"+folder+"/"+n.uniqueId+".json",parentMeta(n.serialize(),n));
for(const sk of s.skeletons)await write(dir+"/skeletons/"+sk.id+".json",sk.serialize());
for(const g of s.animationGroups)await write(dir+"/animationGroups/"+g.name+".json",{...g.serialize(),uniqueId:g.uniqueId});
const preview=new B.FreeCamera("Editor preview",new B.Vector3(2.4,1.8,-3.6),s);preview.setTarget(new B.Vector3(0,1.15,0));preview.minZ=.01;preview.maxZ=1000;preview.speed=.3;const editorCamera={...preview.serialize(),type:"EditorCamera",uniqueId:undefined};preview.dispose();
await write(dir+"/config.json",{clearColor:s.clearColor.asArray(),ambientColor:s.ambientColor.asArray(),environment:{environmentIntensity:1,iblIntensity:1},fog:{fogEnabled:false,fogMode:0,fogStart:0,fogEnd:100,fogDensity:0,fogColor:[0,0,0]},physics:{gravity:[0,-9.81,0]},rendering:[],metadata:{},editorCamera,animations:[]});
await write(root+"/project.bjseditor",{plugins:[],version:"5.0.0",packageManager:"npm",lastOpenedScene:"/assets/Character Lab.scene",compressedTexturesEnabled:false,compressedTexturesEnabledInPreview:false});
for(const mat of s.materials){
 if(mat===s.defaultMaterial)continue;
 const json=mat.serialize();
 if(mat.name==="face_mat.001")json.albedoTexture={name:"assets/01.png",url:"assets/01.png",hasAlpha:true,level:1,coordinatesIndex:0,invertY:false,wrapU:1,wrapV:1};
 await write(root+"/assets/materials/"+mat.name.replace(/[^a-zA-Z0-9._ -]/g,"_")+".material",json);
}
for(const f of ["01.png","04.png","10.png","12.png","15.png"])await fs.copyFile("assets/"+f,root+"/assets/"+f);
const tsRig=(await fs.readFile("src/rig.mjs","utf8")).replace("export class CharacterRig {","export class CharacterRig {\n  declare controls: Map<string, any>;\n  declare weights: Record<string, number>;\n  declare headWeight: number;\n  declare hipsWeight: number;");
await write(root+"/src/rig.ts","// @ts-nocheck\n"+tsRig);
await write(root+"/src/active-ragdoll.ts","// @ts-nocheck\n"+(await fs.readFile("src/active-ragdoll.mjs","utf8")).replace('from "./rig.mjs"','from "./rig"'));
console.log("Scene serialized:",s.meshes.length,"meshes,",s.transformNodes.length,"nodes,",s.skeletons.length,"skins,",s.animationGroups.length,"clips");
s.dispose();engine.dispose();
