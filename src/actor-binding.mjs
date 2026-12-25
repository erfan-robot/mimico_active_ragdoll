// Explicit source asset binding. The host chooses the asset/node namespace.
// No scene-name discovery, native physics allocation or world stepping here.
import {CharacterRig,CONTROL_NAMES} from "./rig.mjs";

const parentByJoint={Hips:null,Spine:"Hips",Spine1:"Spine",Spine2:"Spine1",Neck:"Spine2",Head:"Neck",HeadTop_End:"Head"};
for(const side of ["Left","Right"]){
  const chain=(names,parent)=>{for(const name of names){const key=side+name;parentByJoint[key]=parent;parent=key;}};
  chain(["Shoulder","Arm","ForeArm","Hand","HandIndex1","HandIndex2","HandIndex3","HandIndex4"],"Spine2");
  chain(["UpLeg","Leg","Foot","ToeBase","Toe_End"],"Hips");
}
export const ACTOR_JOINT_NAMES=Object.freeze(Object.keys(parentByJoint).sort());
const finiteVec=x=>x?.asArray().every(Number.isFinite);
function inScene(n,scene){return n&&n.getScene?.()===scene&&!n.isDisposed?.();}
function finiteNode(n){return finiteVec(n.position)&&finiteVec(n.scaling)&&n.scaling.asArray().every(x=>Math.abs(x)>1e-8)&&
  (n.rotationQuaternion?finiteVec(n.rotationQuaternion)&&n.rotationQuaternion.lengthSquared()>1e-8:finiteVec(n.rotation));}
function below(n,root){const visited=new Set();for(let p=n;p&&!visited.has(p);p=p.parent){if(p===root)return true;visited.add(p);}return false;}
function validateMap(map,keys,label,scene){
  if(!(map instanceof Map))throw Error("Expected explicit "+label+" map");
  for(const key of keys)if(!map.has(key))throw Error("Missing required "+label+" "+key);
  if(map.size!==keys.length||new Set(map.values()).size!==map.size)throw Error("Invalid or duplicate "+label+" entries");
  for(const [key,n] of map)if(!inScene(n,scene)||!finiteNode(n))throw Error("Invalid "+label+" transform "+key);
}
export function validateActorBinding(scene,{id,root,joints,controls,meshes,skeletons,boneKeys,clips}={}){
  if(typeof id!=="string"||!id.trim()||!inScene(root,scene)||!finiteNode(root))throw Error("Invalid actor ID or root");
  validateMap(joints,ACTOR_JOINT_NAMES,"joint",scene);
  validateMap(controls,CONTROL_NAMES,"control",scene);
  // Current rig profile expects its canonical 33-joint hierarchy. Native node
  // names and root/asset names may differ; the explicit keys define the mapping.
  if(joints.get("Hips")===root||!below(joints.get("Hips"),root))throw Error("Hips must descend from actor root");
  for(const [key,parent] of Object.entries(parentByJoint)){
    if(parent&&joints.get(key).parent!==joints.get(parent))throw Error("Invalid joint parent "+key);
  }
  const jointSet=new Set(joints.values());
  if([...controls.values()].some(n=>jointSet.has(n)||n===root))throw Error("Control overlaps actor joint/root");
  if(!Array.isArray(meshes)||!meshes.length||new Set(meshes).size!==meshes.length||
     !Array.isArray(skeletons)||!skeletons.length||new Set(skeletons).size!==skeletons.length||
     skeletons.some(s=>!s||!Array.isArray(s.bones)||typeof s.clone!=="function"||(typeof s.getScene==="function"&&s.getScene()!==scene))||!(boneKeys instanceof Map))throw Error("Missing explicit actor skins");
  const skels=new Set(skeletons);
  for(const mesh of meshes)if(!inScene(mesh,scene)||mesh===root||!below(mesh,root)||!skels.has(mesh.skeleton)||typeof mesh.clone!=="function"||typeof mesh.material?.clone!=="function")throw Error("Invalid actor skin mesh");
  if(skeletons.some(s=>!meshes.some(m=>m.skeleton===s)))throw Error("Unused actor skeleton");
  const allBones=skeletons.flatMap(s=>s.bones);
  if(boneKeys.size!==allBones.length)throw Error("Missing or extra explicit skin bone mapping");
  for(const s of skeletons){
    const mapped=new Set();
    for(const bone of s.bones){
      const key=boneKeys.get(bone);
      if(!joints.has(key)||mapped.has(key))throw Error("Invalid skin bone mapping "+bone.name);
      mapped.add(key);
    }
    if(mapped.size!==joints.size)throw Error("Skin skeleton does not map every required joint");
  }
  if(!(clips instanceof Map))throw Error("Expected explicit actor clip map");
  for(const [name,clip] of clips){
    if(typeof name!=="string"||!Number.isFinite(clip?.from)||!Number.isFinite(clip?.to)||clip.to<clip.from||
       !Array.isArray(clip.targetedAnimations))throw Error("Invalid actor clip "+name);
    for(const {animation,target} of clip.targetedAnimations){
      if(!jointSet.has(target)||!animation||typeof animation.evaluate!=="function"||typeof animation.clone!=="function"||
         !Number.isFinite(animation.framePerSecond)||animation.framePerSecond<=0)throw Error("Clip target is outside actor joints: "+name);
    }
  }
  return true;
}
export function createActorBinding(B,scene,asset){
  // Validate before touching linked bones or creating any external resources.
  validateActorBinding(scene,asset);
  const {id,root}=asset,joints=new Map(asset.joints),controls=new Map(asset.controls),clips=new Map(asset.clips),
    meshes=[...asset.meshes],skeletons=[...asset.skeletons],boneKeys=new Map(asset.boneKeys);
  const rig=new CharacterRig(B,scene,{nodes:joints,controls,clips});
  for(const [bone,key] of boneKeys)bone.linkTransformNode(joints.get(key));
  return {id,root,joints,controls,meshes,skeletons,boneKeys,clips,rig};
}
export function cloneActorBinding(B,scene,source,id){
  validateActorBinding(scene,source);
  if(typeof id!=="string"||!id.trim()||id===source.id)throw Error("Clone requires a distinct actor ID");
  const copyLocal=(original,node)=>{
    node.position.copyFrom(original.position);node.scaling.copyFrom(original.scaling);
    node.rotationQuaternion=original.rotationQuaternion?.clone()||B.Quaternion.FromEulerVector(original.rotation);
    return node;
  };
  const copied=new Map();
  function cloneNode(n){
    if(copied.has(n))return copied.get(n);
    const c=copyLocal(n,new B.TransformNode(id+"_"+n.name,scene));copied.set(n,c);
    // Root is the host boundary: never clone an external parent.
    if(n===source.root)c.parent=n.parent||null;
    else if(n.parent)c.parent=cloneNode(n.parent);
    return c;
  }
  const root=cloneNode(source.root),joints=new Map([...source.joints].map(([key,node])=>[key,cloneNode(node)]));
  // Controls deliberately have independent mutable transforms and are not
  // parented to the reference hierarchy. The current IK rig uses world goals.
  const controls=new Map([...source.controls].map(([key,n])=>[key,copyLocal(n,new B.TransformNode(id+"_CTRL_"+key,scene))]));
  const skeletonMap=new Map(),boneKeys=new Map(),materials=new Map();
  const meshes=source.meshes.map(original=>{
    const mesh=original.clone(id+"_"+original.name,cloneNode(original.parent),true);
    if(!skeletonMap.has(original.skeleton)){
      const sk=original.skeleton.clone(id+"_"+original.skeleton.name,id+"_"+original.skeleton.id);
      original.skeleton.bones.forEach((bone,i)=>boneKeys.set(sk.bones[i],source.boneKeys.get(bone)));
      skeletonMap.set(original.skeleton,sk);
    }
    mesh.skeleton=skeletonMap.get(original.skeleton);
    if(!materials.has(original.material))materials.set(original.material,original.material.clone(id+"_"+original.material.name));
    mesh.material=materials.get(original.material);
    return mesh;
  });
  // Animation channels are remapped by transform identity, never by global
  // names. Cloned channel objects keep mutable sampling data isolated.
  const clips=new Map([...source.clips].map(([name,c])=>[name,{
    from:c.from,to:c.to,targetedAnimations:c.targetedAnimations.map(({animation,target})=>({animation:animation.clone(),target:copied.get(target)}))
  }]));
  return createActorBinding(B,scene,{id,root,joints,controls,meshes,skeletons:[...skeletonMap.values()],boneKeys,clips});
}
