// Only the legacy authored scene adapter discovers source objects by name.
// Reusable actor-binding takes explicitly mapped asset objects instead.
import {CONTROL_NAMES,PREFIX} from "./rig.mjs";
import {createActorBinding} from "./actor-binding.mjs";
export function bindLabActor(B,scene,id="A"){
  const root=scene.getMeshByName("__root__");
  const joints=new Map(scene.transformNodes.filter(n=>n.name.startsWith(PREFIX)).map(n=>[n.name.slice(PREFIX.length),n]));
  const controls=new Map(CONTROL_NAMES.map(k=>[k,scene.getMeshByName("CTRL_"+k)]));
  const meshes=["body","face"].map(name=>scene.getMeshByName(name));
  if(meshes.some(m=>!m?.skeleton))throw Error("Missing authored body/face skin");
  const skeletons=[...new Set(meshes.map(m=>m.skeleton))],boneKeys=new Map();
  for(const skeleton of skeletons)for(const bone of skeleton.bones)boneKeys.set(bone,bone.name.replace(/^mixamorig/,""));
  const jointSet=new Set(joints.values()),clips=new Map();
  for(const group of scene.animationGroups){
    group.stop();
    clips.set(group.name,{from:group.from,to:group.to,targetedAnimations:group.targetedAnimations.filter(t=>jointSet.has(t.target))});
  }
  return createActorBinding(B,scene,{id,root,joints,controls,meshes,skeletons,boneKeys,clips});
}
