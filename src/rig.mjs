// Lab-specific source discovery and legacy pose replay.
// Explicit reusable rig and maths live in src/actor.
import {CharacterRig as ExplicitCharacterRig} from "./actor/character-rig.mjs";
import {CONTROL_NAMES} from "./actor/rig-profile.mjs";
export {CHAINS,CONTROL_NAMES} from "./actor/rig-profile.mjs";
export {clamp,shortestArc,worldPosition,solveTwoBone} from "./actor/rig-math.mjs";
export const PREFIX = "mixamorig";
export const GODOT_STATES = {idle:"idle_02",walk:"Walk",run:"running",jump:"jump",fall:"fall",flying:"flying",taunt:"taunt",punch:"punch",stunned:"stunned"};
export const TICK_RATE=60;
export class CharacterRig extends ExplicitCharacterRig {
  constructor(B,scene,{nodes,controls,clips}={}){
    super(B,scene,{
      nodes:nodes||new Map(scene.transformNodes.filter(n=>n.name.startsWith(PREFIX)).map(n=>[n.name.slice(PREFIX.length),n])),
      controls:controls||new Map(CONTROL_NAMES.map(k=>[k,scene.getMeshByName("CTRL_"+k)])),
      clips:clips||new Map(scene.animationGroups.map(a=>[a.name,a]))
    });
  }
}
export function interpolatePose(B,a,b,t){
  return a.map((v,i)=>{
    const w=b[i],q=B.Quaternion.Slerp(B.Quaternion.FromArray(v,3),B.Quaternion.FromArray(w,3),t).normalize();
    return [...v.slice(0,3).map((x,j)=>x+(w[j]-x)*t),...q.asArray(),...v.slice(7,10).map((x,j)=>x+(w[j+7]-x)*t)];
  });
}
export function replayPose(B,frames,tick){
  if(!frames.length)return null;
  if(tick<=frames[0].tick)return frames[0].pose;
  if(tick>=frames.at(-1).tick)return frames.at(-1).pose;
  let lo=0,hi=frames.length-1;
  while(hi-lo>1){let m=(lo+hi)>>1;if(frames[m].tick<=tick)lo=m;else hi=m;}
  const a=frames[lo],b=frames[hi];
  return interpolatePose(B,a.pose,b.pose,(tick-a.tick)/(b.tick-a.tick));
}
export function validateReplay(obj,names){
  if(!obj||obj.format!=="scriptfighter.pose-replay/v1"||obj.tickRate!==TICK_RATE||!Array.isArray(obj.joints)||obj.joints.join("|")!==names.join("|")||!Array.isArray(obj.frames)||!obj.frames.length||obj.frames.length>36001)throw new Error("Replay format, rig or length mismatch.");
  let last=-1;
  for(const f of obj.frames){
    if(!Number.isInteger(f.tick)||f.tick<=last||f.tick>36000||!Array.isArray(f.pose)||f.pose.length!==names.length)throw new Error("Invalid tick or pose.");
    last=f.tick;
    for(const v of f.pose)if(!Array.isArray(v)||v.length!==10||v.some(x=>typeof x!=="number"||!Number.isFinite(x)||Math.abs(x)>100000)||Math.hypot(...v.slice(3,7))<.5||Math.hypot(...v.slice(3,7))>1.5||v.slice(7).some(x=>x<=0))throw new Error("Invalid transform.");
  }
  return obj.frames;
}
