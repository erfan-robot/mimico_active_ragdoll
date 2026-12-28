// Lab-specific catalog fetching and clip picker. Canonical rotation validation,
// immutable actor catalog and sampling live in actor/rotation-catalog.ts.
import {validateCombatClips,copyRotationCatalog,sampleCombatClip} from "./actor/rotation-catalog.mjs";
export {validateCombatClips,sampleCombatClip,applyCombatRotations,resolveCombatClip} from "./actor/rotation-catalog.mjs";
export const COMBAT_CLIP_URL=new URL("../assets/animations/combat-preview.json",import.meta.url).href;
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

// Scene clip IDs are deliberately curated; future scene additions do not
// silently become normal menu entries. Keep the scene itself unchanged.
export const SOLO_NATIVE_CATEGORIES=Object.freeze([
  Object.freeze({label:"Stance · Grundhaltung",motions:Object.freeze([
    ["idle_02","Idle 02"],["idle","Idle"],["idle_01","Idle 01"],
  ].map(Object.freeze))}),
  Object.freeze({label:"Movement · Bewegung",motions:Object.freeze([
    ["Walk","Walk"],["Run","Run"],["running","Running"],["dash","Dash"],
    ["jump","Jump"],["fall","Fall"],["fall_01","Fall 01"],
  ].map(Object.freeze))}),
  Object.freeze({label:"Combat · Szenenclips",motions:Object.freeze([
    ["punch","Punch"],["stunned","Stunned"],
  ].map(Object.freeze))}),
]);
export function soloClipGroups(source,rig,technical=false){
  const groups=SOLO_NATIVE_CATEGORIES.map(({label,motions})=>({label,options:motions
    .filter(([id])=>rig.clips.has(id))
    .map(([value,name])=>({value,label:name+" · "+rig.duration(value).toFixed(2)+" s"}))
  }));
  if(source.options.length)groups.push({label:"Combat · Gelieferte Animationen",options:source.options});
  if(technical)groups.push({label:"Technik",options:[{value:"Bind pose",label:"Bind pose / FK"}]});
  return groups.filter(group=>group.options.length);
}

// The solo editor consumes the same verified catalog as the duet. Prefix
// option values so native "punch" and supplied "punch" stay independent.
// Native groups and rotation-only clips retain their own duration and sampler.
export function createSoloClipSource(rig,catalog=null){
  const frozen=catalog===null?null:copyRotationCatalog(catalog,rig.names);
  const supplied=new Map();
  if(frozen)for(const motion of describeCombatCatalog(frozen.clips,frozen.aliases).motions){
    const value="combat:"+motion.id;
    if(rig.clips.has(value))throw Error("Conflicting native clip "+value);
    supplied.set(value,Object.freeze({...motion,value,label:motion.source.replace(/\.fbx$/i,"")+" · "+motion.duration.toFixed(2)+" s"}));
  }
  return Object.freeze({
    options:Object.freeze([...supplied.values()]),
    label(value){return supplied.get(value)?.label??value;},
    duration(value){return supplied.get(value)?.duration??rig.duration(value);},
    evaluate(value,time){
      const motion=supplied.get(value);
      if(motion)rig.evaluateRotations(sampleCombatClip(rig.B,frozen.clips[motion.id],time));
      else{
        if(value.startsWith("combat:"))throw Error("Unknown catalog clip "+value);
        rig.evaluate(value,time);
      }
    },
  });
}
