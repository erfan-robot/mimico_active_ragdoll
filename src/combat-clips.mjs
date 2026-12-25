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

// Load a versioned catalog without changing the two-clip lab entry point.
// Keep alias provenance separate so duplicate FBX files do not duplicate poses.
export const COMBAT_CATALOG_URL=new URL("../assets/animations/combat-catalog.json",import.meta.url).href;
const readCombatJSON=async url=>{
  const response=await fetch(url);if(!response.ok)throw Error("Combat catalog HTTP "+response.status);
  return response.json();
};
const hashPattern=/^[0-9a-f]{64}$/;
const clipIdPattern=/^[a-z][a-z0-9-]*$/;
export async function loadCombatCatalog(names,readJSON=readCombatJSON){
  const manifest=await readJSON(COMBAT_CATALOG_URL);
  if(manifest?.format!=="mimico.combat-catalog/v1"||!hashPattern.test(manifest.sourceArchiveSHA256)||
    !Array.isArray(manifest.files)||!manifest.files.length||manifest.files.length>64||
    new Set(manifest.files).size!==manifest.files.length||!manifest.aliases||
    typeof manifest.aliases!=="object"||Array.isArray(manifest.aliases))throw Error("Invalid combat catalog");
  const clips=Object.create(null);
  for(const file of manifest.files){
    if(typeof file!=="string"||!/^combat-[a-z0-9-]+\.json$/.test(file)||file==="combat-catalog.json")throw Error("Invalid combat catalog filename");
    const shard=await readJSON(new URL(file,COMBAT_CATALOG_URL).href);
    if(shard?.format!=="mimico.combat-rotation-clip/v1"||
      shard.sourceArchiveSHA256!==manifest.sourceArchiveSHA256||
      !Array.isArray(shard.joints)||shard.joints.join("|")!==names.join("|")||
      !shard.clips||typeof shard.clips!=="object"||Array.isArray(shard.clips))throw Error("Invalid combat catalog shard "+file);
    for(const [id,clip] of Object.entries(shard.clips)){
      if(!clipIdPattern.test(id)||Object.hasOwn(clips,id)||typeof clip?.source!=="string"||
        !hashPattern.test(clip.sourceSHA256))throw Error("Invalid or duplicate combat clip "+id);
      clips[id]=clip;
    }
  }
  validateCombatClips({format:"mimico.combat-rotation-clip/v1",joints:names,clips},names);
  const aliases=Object.create(null);
  for(const [id,alias] of Object.entries(manifest.aliases)){
    if(!clipIdPattern.test(id)||Object.hasOwn(clips,id)||!Object.hasOwn(clips,alias?.clip)||
       typeof alias.source!=="string"||!hashPattern.test(alias.sourceSHA256))throw Error("Invalid combat alias "+id);
    aliases[id]={...alias};
  }
  return {format:manifest.format,joints:[...names],clips,aliases,sourceArchiveSHA256:manifest.sourceArchiveSHA256};
}
// Read-only catalog descriptors for a host clip picker. Only unique source
// motions are options; aliases remain visible provenance, not duplicate poses.
export function describeCombatCatalog(clips,aliases={}){
  if(!clips||typeof clips!=="object"||!aliases||typeof aliases!=="object"||Array.isArray(aliases))
    throw Error("Invalid preview catalog");
  const motions=Object.entries(clips).map(([id,c])=>{
    if(!clipIdPattern.test(id)||typeof c.source!=="string"||!c.source.trim())throw Error("Invalid clip source "+id);
    return Object.freeze({id,source:c.source,duration:c.duration,fps:c.fps,frames:c.frames.length});
  });
  const duplicates=Object.entries(aliases).map(([id,a])=>{
    if(!clipIdPattern.test(id)||Object.hasOwn(clips,id)||!Object.hasOwn(clips,a?.clip)||
       typeof a.source!=="string"||!a.source.trim()||!hashPattern.test(a.sourceSHA256))
      throw Error("Invalid preview alias "+id);
    return Object.freeze({id,clip:a.clip,source:a.source,canonicalSource:clips[a.clip].source});
  });
  return Object.freeze({motions:Object.freeze(motions),aliases:Object.freeze(duplicates)});
}
export function resolveCombatClip(catalog,id){
  return catalog.clips[id]??catalog.clips[catalog.aliases[id]?.clip]??null;
}
