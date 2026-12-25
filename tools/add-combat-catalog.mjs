// Deno-only authoring step. Bake to a temporary JSON first, then split the
// selected supplied clips into individually loadable runtime assets.
// deno run --allow-read --allow-write=assets/animations tools/add-combat-catalog.mjs <baked.json> [alias=canonical ...]
import {validateCombatClips} from "../src/combat-clips.mjs";
const dir=new URL("../assets/animations/",import.meta.url);
const read=async path=>JSON.parse(await Deno.readTextFile(new URL(path,dir)));
const write=(path,obj)=>Deno.writeTextFile(new URL(path,dir),JSON.stringify(obj)+"\n");
const base=await read("combat-preview.json");
const baked=JSON.parse(await Deno.readTextFile(Deno.args[0]));
const {clips,...metadata}=baked;
if(metadata.format!==base.format||metadata.sourceArchiveSHA256!==base.sourceArchiveSHA256||
   metadata.joints.join("|")!==base.joints.join("|")||metadata.rootMotion!==base.rootMotion)throw Error("Bake metadata differs from the verified pair");
const catalogPath="combat-catalog.json";
let catalog;
try{catalog=await read(catalogPath);}catch(e){if(!(e instanceof Deno.errors.NotFound))throw e;catalog={format:"mimico.combat-catalog/v1",sourceArchiveSHA256:base.sourceArchiveSHA256,files:["combat-preview.json"],aliases:{}};}
const all={};
for(const file of catalog.files){
  const shard=await read(file);Object.assign(all,shard.clips);
}
for(const [id,c] of Object.entries(clips)){
  if(!/^[a-z][a-z0-9-]*$/.test(id)||all[id]||catalog.aliases[id])throw Error("Invalid or duplicate clip id "+id);
  all[id]=c;
}
validateCombatClips({...base,clips:all},base.joints);
const aliases=Object.fromEntries(Deno.args.slice(1).map(s=>s.split("=")));
for(const [id,canonical] of Object.entries(aliases)){
  const a=clips[id],b=clips[canonical];
  if(!a||!b||id===canonical||aliases[canonical]||
     a.fps!==b.fps||a.duration!==b.duration||JSON.stringify(a.frames)!==JSON.stringify(b.frames))throw Error("Unverified duplicate "+id);
  catalog.aliases[id]={clip:canonical,source:a.source,sourceSHA256:a.sourceSHA256};
}
for(const [id,c] of Object.entries(clips)){
  if(aliases[id])continue;
  const file="combat-"+id+".json";
  if(catalog.files.includes(file))throw Error("Duplicate catalog file "+file);
  await write(file,{...metadata,clips:{[id]:c}});
  catalog.files.push(file);
}
await write(catalogPath,catalog);
console.log("Catalog:",catalog.files.length,"shards;",Object.keys(all).length-Object.keys(aliases).length,"unique motions");
