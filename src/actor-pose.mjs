// Host-owned target sampling, separate from cosmetic physics. No source
// mutation until a complete local pose has been validated.
import {validateCombatClips,sampleCombatClip} from "./combat-clips.mjs";

export const ACTOR_POSE_FORMAT="mimico.actor-local-pose/v1";
export const ACTOR_ROTATION_POSE_FORMAT="mimico.actor-rotation-pose/v1";
const sameNames=(a,b)=>Array.isArray(a)&&a.length===b.length&&b.every((n,i)=>a[i]===n);
const finiteTuple=(v,n)=>Array.isArray(v)&&v.length===n&&Array.from(v).every(x=>typeof x==="number"&&Number.isFinite(x));
const unitQuat=q=>finiteTuple(q,4)&&Math.abs(Math.hypot(...q)-1)<=.001;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const hash=/^[0-9a-f]{64}$/;
function copyCatalog(catalog,names){
  if(catalog?.format!=="mimico.combat-catalog/v1"||!sameNames(catalog.joints,names)||
     !hash.test(catalog.sourceArchiveSHA256)||!catalog.aliases||typeof catalog.aliases!=="object"||Array.isArray(catalog.aliases))
    throw Error("Invalid actor rotation catalog or joint order");
  const source=validateCombatClips({format:"mimico.combat-rotation-clip/v1",joints:names,clips:catalog.clips},names);
  const clips=Object.create(null),aliases=Object.create(null);
  for(const [id,c] of Object.entries(source)){
    if(!/^[a-z][a-z0-9-]*$/.test(id)||typeof c.source!=="string"||!hash.test(c.sourceSHA256)||c.frames.some(f=>!finiteTuple(f,names.length*4)))throw Error("Invalid actor clip provenance");
    // A caller can retain/edit its original input without changing this actor.
    clips[id]=Object.freeze({fps:c.fps,duration:c.duration,source:c.source,sourceSHA256:c.sourceSHA256,
      frames:Object.freeze(c.frames.map(f=>Object.freeze([...f])))});
  }
  for(const [id,a] of Object.entries(catalog.aliases)){
    if(!/^[a-z][a-z0-9-]*$/.test(id)||Object.hasOwn(clips,id)||!Object.hasOwn(clips,a?.clip)||
       typeof a.source!=="string"||!hash.test(a.sourceSHA256))throw Error("Invalid actor clip alias");
    aliases[id]=Object.freeze({clip:a.clip,source:a.source,sourceSHA256:a.sourceSHA256});
  }
  return Object.freeze({clips:Object.freeze(clips),aliases:Object.freeze(aliases)});
}
export function createHostPoseSource(B,binding,initialCatalog=null){
  const rig=binding.rig,names=[...rig.names],rest=rig.rest.map(v=>[...v]),
    indexes=new Map(names.map((name,i)=>[binding.joints.get(name),i]));
  // Source joint local units are asset-relative (the shipped scene uses
  // centimetre-like local units). Bound an explicit hip offset by one
  // calibrated leg length, independent of world/unit conversion.
  const hipLimit=["LeftUpLeg","LeftLeg","LeftFoot"].reduce((d,k)=>d+Math.hypot(...rest[names.indexOf(k)].slice(0,3)),0);
  let library=initialCatalog?copyCatalog(initialCatalog,names):null,last=Object.freeze({kind:"initial",id:null,seconds:null});
  const restPose=()=>rest.map(v=>[...v]);
  function validateLocal(pose){
    if(!Array.isArray(pose)||pose.length!==names.length)throw Error("Invalid host pose joint count");
    return names.map((key,i)=>{
      const v=pose[i],r=rest[i];
      if(!finiteTuple(v,10)||!unitQuat(v.slice(3,7)))throw Error("Invalid host joint transform "+key);
      if(v.slice(7).some((s,j)=>s<=0||Math.abs(s-r[j+7])>Math.max(.0001,Math.abs(r[j+7])*.001)))throw Error("Host pose changes calibrated scale "+key);
      const delta=Math.hypot(...v.slice(0,3).map((x,j)=>x-r[j]));
      const limit=key==="Hips"?hipLimit:Math.max(.001,Math.hypot(...r.slice(0,3))*.01);
      if(delta>limit)throw Error("Host pose changes calibrated local translation "+key);
      return [...v];
    });
  }
  function applyRotations(rotations){
    if(!Array.isArray(rotations)||rotations.length!==names.length||names.some((_,i)=>!unitQuat(rotations[i])))throw Error("Invalid host rotation pose");
    const result=restPose();rotations.forEach((q,i)=>result[i].splice(3,4,...q));
    rig.apply(result);
  }
  function applyPose(input){
    if(!sameNames(input?.joints,names))throw Error("Host pose joint order mismatch");
    if(input.format===ACTOR_ROTATION_POSE_FORMAT)applyRotations(input.rotations);
    else if(input.format===ACTOR_POSE_FORMAT)rig.apply(validateLocal(input.pose));
    else throw Error("Unsupported host pose format");
    last=Object.freeze({kind:"pose",id:input.format,seconds:null});
  }
  function sampleClip(id,seconds,{source="auto"}={}){
    if(typeof id!=="string"||!id||!Number.isFinite(seconds)||!["auto","native","combat"].includes(source))
      throw Error("Invalid host clip selection");
    // Both namespaces may contain ‘punch’. Auto chooses supplied combat
    // rotations first; explicit source resolves any ambiguity.
    const canonical=library?.aliases[id]?.clip??id,combat=library?.clips[canonical];
    if(source==="combat"||(source==="auto"&&combat)){
      if(!combat)throw Error("Unknown host combat clip "+id);
      const t=clamp(seconds,0,combat.duration);
      const q=sampleCombatClip(B,combat,t).map(v=>v.asArray());
      applyRotations(q);
      last=Object.freeze({kind:"combat",id,canonical,seconds:t});
      return;
    }
    if(id==="Bind pose"){
      applyRotations(rest.map(v=>v.slice(3,7)));last=Object.freeze({kind:"native",id,seconds:0});return;
    }
    const clip=binding.clips.get(id);
    if(!clip)throw Error("Unknown host native clip "+id);
    const fps=clip.targetedAnimations[0]?.animation.framePerSecond??60;
    if(!Number.isFinite(clip.from)||!Number.isFinite(clip.to)||clip.to<clip.from||!Number.isFinite(fps)||fps<=0)
      throw Error("Invalid native clip timing "+id);
    const duration=(clip.to-clip.from)/fps,t=clamp(seconds,0,duration);
    const q=rest.map(v=>v.slice(3,7));
    // Only rotation channels are applied. Native group position/scale
    // channels remain available to the legacy lab, not automatic host motion.
    for(const {animation,target} of clip.targetedAnimations){
      if(animation.targetProperty!=="rotationQuaternion")continue;
      const i=indexes.get(target);
      if(i===undefined)throw Error("Native animation target escaped actor binding");
      if(!Number.isFinite(animation.framePerSecond)||animation.framePerSecond<=0)throw Error("Invalid native clip channel timing");
      const value=animation.evaluate(clamp(clip.from+t*animation.framePerSecond,clip.from,clip.to));
      const raw=value?.asArray();
      if(!finiteTuple(raw,4)||Math.hypot(...raw)<1e-8)throw Error("Invalid native clip rotation "+id);
      q[i]=B.Quaternion.FromArray(raw).normalize().asArray();
    }
    applyRotations(q);
    last=Object.freeze({kind:"native",id,seconds:t});
  }
  return Object.freeze({
    setCatalog(catalog){const next=copyCatalog(catalog,names);library=next;},
    applyPose,sampleClip,
    diagnostics:()=>last,
    receiveClip:()=>library?.clips.receive??null,
    clipIds(){return Object.freeze({native:Object.freeze(["Bind pose",...binding.clips.keys()]),combat:Object.freeze(library?Object.keys(library.clips):[]),aliases:Object.freeze(library?Object.keys(library.aliases):[])});}
  });
}
