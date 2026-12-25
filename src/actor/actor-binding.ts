// Explicit source asset binding. The host chooses the asset/node namespace.
// No scene-name discovery, native physics allocation or world stepping here.
import type * as Babylon from "babylonjs";
import type {Bone,Material,Mesh,Node,Scene,Skeleton,TransformNode,Vector3,Quaternion} from "babylonjs";
import {CharacterRig,type ActorClip} from "./character-rig.mjs";
import {ACTOR_JOINT_NAMES,CONTROL_NAMES,JOINT_PARENTS,type ActorJointName,type ActorControlName} from "./rig-profile.mjs";
import type {RigMathEngine} from "./rig-math.mjs";
export {ACTOR_JOINT_NAMES} from "./rig-profile.mjs";
export type BindingEngine = RigMathEngine & Pick<typeof Babylon,"TransformNode">;
export interface ActorAsset {
  readonly id:string;
  readonly root:TransformNode;
  readonly joints:ReadonlyMap<ActorJointName,TransformNode>;
  readonly controls:ReadonlyMap<ActorControlName,TransformNode>;
  readonly meshes:readonly Mesh[];
  readonly skeletons:readonly Skeleton[];
  readonly boneKeys:ReadonlyMap<Bone,ActorJointName>;
  readonly clips:ReadonlyMap<string,ActorClip>;
}
export interface ActorBinding extends ActorAsset { readonly rig:CharacterRig; }
const parentByJoint=JOINT_PARENTS;
const finiteVec=(x:Vector3|Quaternion|null|undefined)=>x?.asArray().every(Number.isFinite);
function inScene(n:Node|null|undefined,scene:Scene){return n&&n.getScene?.()===scene&&!n.isDisposed?.();}
function finiteNode(n:TransformNode){return finiteVec(n.position)&&finiteVec(n.scaling)&&n.scaling.asArray().every(x=>Math.abs(x)>1e-8)&&
  (n.rotationQuaternion?finiteVec(n.rotationQuaternion)&&n.rotationQuaternion.lengthSquared()>1e-8:finiteVec(n.rotation));}
function below(n:Node,root:Node){const visited=new Set<Node>();for(let p:Node|null=n;p&&!visited.has(p);p=p.parent){if(p===root)return true;visited.add(p);}return false;}
function validateMap<K extends string>(map:ReadonlyMap<K,TransformNode>,keys:readonly K[],label:string,scene:Scene){
  if(!(map instanceof Map))throw Error("Expected explicit "+label+" map");
  for(const key of keys)if(!map.has(key))throw Error("Missing required "+label+" "+key);
  if(map.size!==keys.length||new Set(map.values()).size!==map.size)throw Error("Invalid or duplicate "+label+" entries");
  for(const [key,n] of map)if(!inScene(n,scene)||!finiteNode(n))throw Error("Invalid "+label+" transform "+key);
}
export function validateActorBinding(scene:Scene,asset:ActorAsset):true{
  const {id,root,joints,controls,meshes,skeletons,boneKeys,clips}=asset??{} as ActorAsset;
  if(typeof id!=="string"||!id.trim()||!inScene(root,scene)||!finiteNode(root))throw Error("Invalid actor ID or root");
  validateMap(joints,ACTOR_JOINT_NAMES,"joint",scene);
  validateMap(controls,CONTROL_NAMES,"control",scene);
  // Current rig profile expects its canonical 33-joint hierarchy. Native node
  // names and root/asset names may differ; the explicit keys define the mapping.
  if(joints.get("Hips")===root||!below(joints.get("Hips")!,root))throw Error("Hips must descend from actor root");
  for(const [key,parent] of Object.entries(parentByJoint)){
    if(parent&&joints.get(key as ActorJointName)!.parent!==joints.get(parent))throw Error("Invalid joint parent "+key);
  }
  const jointSet=new Set(joints.values());
  if([...controls.values()].some(n=>jointSet.has(n)||n===root))throw Error("Control overlaps actor joint/root");
  if(!Array.isArray(meshes)||!meshes.length||new Set(meshes).size!==meshes.length||
     !Array.isArray(skeletons)||!skeletons.length||new Set(skeletons).size!==skeletons.length||
     skeletons.some(s=>!s||!Array.isArray(s.bones)||typeof s.clone!=="function"||(typeof s.getScene==="function"&&s.getScene()!==scene))||!(boneKeys instanceof Map))throw Error("Missing explicit actor skins");
  const skels=new Set(skeletons);
  for(const mesh of meshes)if(!inScene(mesh,scene)||mesh===root||!below(mesh,root)||!mesh.skeleton||!skels.has(mesh.skeleton)||typeof mesh.clone!=="function"||typeof mesh.material?.clone!=="function")throw Error("Invalid actor skin mesh");
  if(skeletons.some(s=>!meshes.some(m=>m.skeleton===s)))throw Error("Unused actor skeleton");
  const allBones=skeletons.flatMap(s=>s.bones);
  if(boneKeys.size!==allBones.length)throw Error("Missing or extra explicit skin bone mapping");
  for(const s of skeletons){
    const mapped=new Set();
    for(const bone of s.bones){
      const key=boneKeys.get(bone);
      if(!key||!joints.has(key)||mapped.has(key))throw Error("Invalid skin bone mapping "+bone.name);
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
export function createActorBinding(B:BindingEngine,scene:Scene,asset:ActorAsset):ActorBinding{
  // Validate before touching linked bones or creating any external resources.
  validateActorBinding(scene,asset);
  const {id,root}=asset,joints=new Map(asset.joints),controls=new Map(asset.controls),clips=new Map(asset.clips),
    meshes=[...asset.meshes],skeletons=[...asset.skeletons],boneKeys=new Map(asset.boneKeys);
  const rig=new CharacterRig(B,scene,{nodes:joints,controls,clips});
  for(const [bone,key] of boneKeys)bone.linkTransformNode(joints.get(key)!);
  return {id,root,joints,controls,meshes,skeletons,boneKeys,clips,rig};
}
export function cloneActorBinding(B:BindingEngine,scene:Scene,source:ActorAsset,id:string):ActorBinding{
  validateActorBinding(scene,source);
  if(typeof id!=="string"||!id.trim()||id===source.id)throw Error("Clone requires a distinct actor ID");
  const copyLocal=(original:TransformNode,node:TransformNode)=>{
    node.position.copyFrom(original.position);node.scaling.copyFrom(original.scaling);
    node.rotationQuaternion=original.rotationQuaternion?.clone()||B.Quaternion.FromEulerVector(original.rotation);
    return node;
  };
  const copied=new Map<TransformNode,TransformNode>();
  function cloneNode(n:TransformNode):TransformNode{
    if(copied.has(n))return copied.get(n)!;
    const c=copyLocal(n,new B.TransformNode(id+"_"+n.name,scene));copied.set(n,c);
    // Root is the host boundary: never clone an external parent.
    if(n===source.root)c.parent=n.parent||null;
    else if(n.parent)c.parent=cloneNode(n.parent as TransformNode);
    return c;
  }
  const root=cloneNode(source.root),joints=new Map([...source.joints].map(([key,node])=>[key,cloneNode(node)]));
  // Controls deliberately have independent mutable transforms and are not
  // parented to the reference hierarchy. The current IK rig uses world goals.
  const controls=new Map([...source.controls].map(([key,n])=>[key,copyLocal(n,new B.TransformNode(id+"_CTRL_"+key,scene))]));
  const skeletonMap=new Map<Skeleton,Skeleton>(),boneKeys=new Map<Bone,ActorJointName>(),materials=new Map<Material,Material>();
  const meshes=source.meshes.map(original=>{
    const mesh=original.clone(id+"_"+original.name,cloneNode(original.parent as TransformNode),true);
    if(!mesh)throw Error("Could not clone mesh "+original.name);
    const skeleton=original.skeleton!,material=original.material!;
    if(!skeletonMap.has(skeleton)){
      const sk=skeleton.clone(id+"_"+skeleton.name,id+"_"+skeleton.id);
      skeleton.bones.forEach((bone,i)=>boneKeys.set(sk.bones[i],source.boneKeys.get(bone)!));
      skeletonMap.set(skeleton,sk);
    }
    mesh.skeleton=skeletonMap.get(skeleton)!;
    if(!materials.has(material)){
      const clone=material.clone(id+"_"+material.name);
      if(!clone)throw Error("Could not clone material "+material.name);
      materials.set(material,clone);
    }
    mesh.material=materials.get(material)!;
    return mesh;
  });
  // Animation channels are remapped by transform identity, never by global
  // names. Cloned channel objects keep mutable sampling data isolated.
  const clips=new Map([...source.clips].map(([name,c])=>[name,{
    from:c.from,to:c.to,targetedAnimations:c.targetedAnimations.map(({animation,target})=>({animation:animation.clone(),target:copied.get(target)!}))
  }]));
  return createActorBinding(B,scene,{id,root,joints,controls,meshes,skeletons:[...skeletonMap.values()],boneKeys,clips});
}
