// Rotation-only authored animation library. Host samples source animation;
// cosmetic Havok follows it. Never applies source root translation or scale.
export const COMBAT_CLIP_URL=new URL("../assets/animations/combat-preview.json",import.meta.url).href;
export function validateCombatClips(data,names){
  if(data?.format!=="mimico.combat-rotation-clip/v1"||
     !Array.isArray(data.joints)||data.joints.join("|")!==names.join("|")||
     !data.clips||typeof data.clips!=="object")throw Error("Combat clip rig or format mismatch");
  for(const [id,c] of Object.entries(data.clips)){
    if(!Number.isFinite(c.fps)||c.fps<=0||c.fps>120||!Array.isArray(c.frames)||
      c.frames.length<2||c.frames.length>36001||
      !Number.isFinite(c.duration)||Math.abs(c.duration-(c.frames.length-1)/c.fps)>1e-6)throw Error("Invalid clip "+id);
    for(const frame of c.frames){
      if(!Array.isArray(frame)||frame.length!==names.length*4)throw Error("Invalid clip frame "+id);
      for(let i=0;i<frame.length;i+=4){
        const quat=frame.slice(i,i+4),length=Math.hypot(...quat);
        if(!quat.every(Number.isFinite)||Math.abs(length-1)>.001)throw Error("Invalid clip quaternion "+id);
      }
    }
  }
  if(!data.clips.punch||!data.clips.receive)throw Error("Missing required combat preview clips");
  return data.clips;
}
export function sampleCombatClip(B,clip,seconds){
  const t=Math.max(0,Math.min(clip.duration,Number.isFinite(seconds)?seconds:0))*clip.fps;
  const i=Math.min(clip.frames.length-1,Math.floor(t)),j=Math.min(i+1,clip.frames.length-1),w=t-i;
  const a=clip.frames[i],b=clip.frames[j],rotations=[];
  for(let n=0;n<a.length;n+=4)rotations.push(B.Quaternion.Slerp(B.Quaternion.FromArray(a,n),B.Quaternion.FromArray(b,n),w).normalize());
  return rotations;
}
export function applyCombatRotations(rig,rotations){
  if(rotations.length!==rig.names.length)throw Error("Combat pose size mismatch");
  // The host chooses the source pose. Local positions/scales stay as supplied.
  rig.names.forEach((name,i)=>rig.nodes.get(name).rotationQuaternion.copyFrom(rotations[i]).normalize());
}
