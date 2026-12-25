import {sampleCombatClip} from "./actor/rotation-catalog.mjs";

// A short source-authored visual reaction layer. This never evaluates or
// writes an authoritative rig: consumers compose deltas into visual goals.
export const HIT_REACTION_DURATION=.72;
const regions=Object.freeze({
  torso:Object.freeze({Spine2:1,LeftArm:.35,RightArm:.35}),
  leftArm:Object.freeze({LeftArm:1,LeftForeArm:.82,LeftHand:.45,Spine2:.16}),
  rightArm:Object.freeze({RightArm:1,RightForeArm:.82,RightHand:.45,Spine2:.16}),
  leftLeg:Object.freeze({LeftUpLeg:1,LeftLeg:.82,Spine2:.16}),
  rightLeg:Object.freeze({RightUpLeg:1,RightLeg:.82,Spine2:.16}),
  // Pinned head is intentionally not a driven region: cosmetic torso fallback.
  head:Object.freeze({Spine2:.9,LeftArm:.2,RightArm:.2}),
});
const clamp01=x=>Math.max(0,Math.min(1,x));

export function reactionEnvelope(seconds,duration=HIT_REACTION_DURATION){
  if(!Number.isFinite(seconds)||!Number.isFinite(duration)||duration<=0||seconds<=0||seconds>=duration)return 0;
  // Smooth onset/recovery, exactly zero at both ends.
  return Math.sin(Math.PI*seconds/duration)**2;
}

export function sampleRegionReaction(B,receiveClip,joints,cue,seconds,duration=HIT_REACTION_DURATION){
  const mask=Object.hasOwn(regions,cue?.region)?regions[cue.region]:null;
  if(!mask||!Number.isFinite(cue.intensity)||cue.intensity<0||cue.intensity>1)throw Error("Invalid visual reaction cue");
  const envelope=reactionEnvelope(seconds,duration)*cue.intensity;
  if(envelope===0)return new Map(Object.keys(mask).map(j=>[j,B.Quaternion.Identity()]));
  const t=clamp01(seconds/duration)*receiveClip.duration;
  const start=sampleCombatClip(B,receiveClip,0),sample=sampleCombatClip(B,receiveClip,t);
  const deltas=new Map();
  for(const [joint,weight] of Object.entries(mask)){
    const index=joints.indexOf(joint);
    if(index<0)throw Error("Missing reaction joint "+joint);
    let delta=start[index].conjugate().multiply(sample[index]).normalize();
    if(delta.w<0)delta.scaleInPlace(-1);
    // Keep the authored rotation as primary source. A small restrained
    // mirrored visual accent on the primary proxy differentiates regions.
    if(joint===cue.proxy){
      const sign=cue.region.startsWith("left")?1:cue.region.startsWith("right")?-1:1;
      const accent=B.Quaternion.RotationAxis(B.Axis.Z,sign*Math.sin(Math.PI*clamp01(seconds/duration))*.16);
      delta=delta.multiply(accent).normalize();
      if(delta.w<0)delta.scaleInPlace(-1);
    }
    const angle=2*Math.acos(Math.max(0,Math.min(1,delta.w)));
    // At most a modest authored local rotation offset; native constraints
    // still decide the actual visual motion. This is artistic, not gameplay.
    const blend=Math.min(envelope*weight,angle>1e-8?(40*Math.PI/180)/angle:1);
    deltas.set(joint,B.Quaternion.Slerp(B.Quaternion.Identity(),delta,blend).normalize());
  }
  return deltas;
}

export function composeVisualReactionGoals(goals,deltas){
  const output=new Map(goals);
  for(const [joint,delta] of deltas){
    const goal=goals.get(joint);
    if(goal)output.set(joint,{...goal,q:goal.q.multiply(delta).normalize()});
  }
  return output;
}
