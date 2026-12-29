// Thin browser entrypoint for the independent, Lab-only timeline player.
import {bindLabActor} from "./lab-actor-binding.mjs";
import {cloneActorBinding} from "./actor/index.mjs";
import {loadCombatCatalog} from "./combat-clips.mjs";
import {validateInteractionTimeline} from "./lab/interaction-timeline.mjs";
import {checkReplayFileSize,parseReplayFile,POSE_REPLAY_FORMAT} from "./lab/replay-import.mjs";
import {createReplayScene} from "./lab/replay-scene.mjs";
import {startLab} from "./lab-startup.mjs";
const B=globalThis.BABYLON,$=id=>document.getElementById(id);
const fixtureUrls=Object.freeze({
 sparring:new URL("../examples/interaction/sparring.json",import.meta.url),
 recovery:new URL("../examples/interaction/recovery.json",import.meta.url),
 separated:new URL("../examples/interaction/separated.json",import.meta.url)
});
async function init(engine){
 const scene=new B.Scene(engine);scene.useRightHandedSystem=true;
 await B.SceneLoader.AppendAsync(new URL("../assets/",import.meta.url).href,"character-lab.babylon",scene);
 const a=bindLabActor(B,scene,"A"),b=cloneActorBinding(B,scene,a,"B");
 for(const actor of [a,b]){actor.rig.evaluate("Bind pose",0);for(const n of actor.controls.values())n.setEnabled(false);for(const m of actor.meshes){m.isPickable=false;m.alwaysSelectAsActiveMesh=true;}}
 b.meshes[0].material.albedoColor=B.Color3.FromHexString("#FFAD68");
 const catalog=await loadCombatCatalog(a.rig.names),durations=new Map(Object.entries(catalog.clips).map(([id,c])=>[id,c.duration]));
 const fixtures=new Map();for(const [id,url] of Object.entries(fixtureUrls)){const response=await fetch(url);if(!response.ok)throw Error("Fixture HTTP "+response.status);fixtures.set(id,validateInteractionTimeline(await response.json(),durations));}
 const {default:Havok}=await import("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics_es.js");
 const hk=await Havok({locateFile:()=>new URL("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",import.meta.url).href});
 if(!scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk)))throw Error("Havok konnte nicht aktiviert werden.");
 scene.getPhysicsEngine().setTimeStep(1/60);scene.physicsEnabled=false;
 const replay=createReplayScene(B,scene,{A:a,B:b},catalog,{gloves:true});
 const camera=scene.activeCamera;camera.alpha=Math.PI/2;camera.beta=1.44;camera.radius=6.7;camera.target.set(0,1.04,0);camera.attachControl($("canvas"),true);
 let selected,player,playing=false,acc=0,last=0,stopped=false,importVersion=0;
 const rigs={A:a.rig,B:b.rig};
 const sourceLines=[a,b].map((actor,i)=>{
  const nodes=new Set(actor.joints.values());
  const links=[...nodes].filter(n=>nodes.has(n.parent)).map(n=>[n.parent,n]);
  const lines=()=>links.map(pair=>pair.map(n=>n.computeWorldMatrix(true).getTranslation()));
  const mesh=B.MeshBuilder.CreateLineSystem("Replay source "+actor.id,{lines:lines(),updatable:true},scene);
  mesh.color=B.Color3.FromHexString(i?"#FFCF78":"#74EAD3");mesh.renderingGroupId=3;mesh.isPickable=false;mesh.setEnabled(false);
  return {mesh,lines};
 });
 const wristLines = [
  {key:"raw",color:"#79CBFF"},{key:"visible",color:"#61F2CA"}
 ].map(({key,color})=>{
  const mesh=B.MeshBuilder.CreateLineSystem("Replay wrist "+key,{lines:Array.from({length:4},()=>[B.Vector3.Zero(),B.Vector3.Zero()]),updatable:true},scene);
  mesh.color=B.Color3.FromHexString(color);mesh.renderingGroupId=3;mesh.isPickable=false;mesh.setEnabled(false);return {mesh,key};
 });
 scene.setRenderingAutoClearDepthStencil(3,true,true,true);
 function visualOverlay(snapshot=replay.diagnosticSnapshot()){
  for(const actor of [a,b])for(const mesh of actor.meshes)mesh.setEnabled($("skinView").checked);
  for(const actor of Object.values(replay.actors))actor.gloves.setVisible($("skinView").checked);
  for(const {mesh,lines} of sourceLines){mesh.setEnabled($("sourceView").checked);if(mesh.isEnabled())B.MeshBuilder.CreateLineSystem(mesh.name,{lines:lines(),instance:mesh},scene);}
  for(const {mesh,key} of wristLines){mesh.setEnabled($("wristView").checked);if(mesh.isEnabled())B.MeshBuilder.CreateLineSystem(mesh.name,{lines:snapshot.flatMap(d=>d.wrists.map(w=>[B.Vector3.FromArray(w.target),B.Vector3.FromArray(w[key])])),instance:mesh},scene);}
 }
 function setPlaying(v){playing=v;acc=0;$("play").textContent=v?"❚❚ Pause":"▶ Abspielen";}
 function render(){const s=player.status();$("tick").value=String(s.tick);$("tickValue").textContent=`${s.tick} / ${s.durationTicks} · ${(s.tick/60).toFixed(2)} s`;$("clock").textContent=`${replay.steps()} Physiktakte`;$("cueInfo").textContent=`${s.cueCount} / ${selected.cues.length} vorbereitete OnHit-Cues`+(selected.cues.length?" · "+selected.cues.map(c=>`${c.actor}: ${(c.tick/60).toFixed(2)} s`).join(" / "):"");$("step").disabled=s.tick===s.durationTicks;const c=replay.contactStatus();$("contactInfo").textContent=`${c.total} · Arme ${c.armEvents} · Körper ${c.bodyEvents} · Kopf ${c.headEvents}`;const snapshot=replay.diagnosticSnapshot();for(const d of snapshot){const r=d.reaction,cm=v=>(v*100).toFixed(1),worst=key=>Math.max(...d.wrists.map(w=>w[key]));$("diagnostic"+d.id).textContent=`${d.id} · ${r.region??"–"} / ${r.reactionPhase} ${Math.round(r.progress*100)}% · Hand max. Havok ${cm(worst("rawError"))} cm / Haut ${cm(worst("visibleError"))} cm · Schritt ${d.stepMs.toFixed(2)} ms`;}visualOverlay(snapshot);}
 function select(id){const next=fixtures.get(id);if(!next)throw Error("Unknown fixture");selectTimeline(next);}
 function selectTimeline(next){setPlaying(false);player=replay.load(next);selected=next;$("tick").max=String(selected.durationTicks);$("markers").replaceChildren(...selected.cues.map(c=>{const marker=document.createElement("span");marker.className="key-marker";marker.style.left=`${100*c.tick/selected.durationTicks}%`;marker.title=`${c.actor} · ${c.region} · Tick ${c.tick}`;return marker;}));render();}
 function run(action){if(stopped)return;try{action();}catch(e){setPlaying(false);stopped=true;$("status").textContent="Replay fehlgeschlagen: "+e.message;for(const id of ["fixture","play","step","reset","tick","skinView","sourceView","wristView","replayProfile","peerContact","replayGloves","replaySpeed","poseActor","replayFile"])$(id).disabled=true;console.error(e);}}
 for(const id of ["fixture","play","step","reset","tick","skinView","sourceView","wristView","replayProfile","peerContact","replayGloves","replaySpeed","poseActor","replayFile"])$(id).disabled=false;
 $("fixture").onchange=()=>{importVersion++;$("importInfo").textContent="Lokale JSON-Datei auswählen, um ein Replay zu laden.";run(()=>select($("fixture").value));};
 $("poseActor").onchange=()=>{importVersion++;$("importInfo").textContent="Einzelpose der gewählten Figur zuordnen."};
 $("replayFile").onchange=async()=>{
  const file=$("replayFile").files[0],version=++importVersion,actor=$("poseActor").value||null;
  $("replayFile").value="";
  if(!file||stopped)return;
  let next;
  $("importInfo").textContent="Prüfe lokale Datei…";
  try{
   checkReplayFileSize(file.size);
   const text=await file.text();
   if(version!==importVersion||stopped)return;
   next=parseReplayFile(text,durations,rigs,actor);
  }catch(e){
   if(version===importVersion&&!stopped)$("importInfo").textContent="Import abgelehnt: "+String(e.message).slice(0,240);
   return;
  }
  if(version!==importVersion||stopped)return;
  run(()=>{
   selectTimeline(next);
   const select=$("fixture"),old=select.querySelector('option[value="local"]');
   old?.remove();
   const option=document.createElement("option");option.value="local";option.textContent="Lokal · "+file.name;
   select.append(option);fixtures.set("local",next);select.value="local";
   $("importInfo").textContent=next.format===POSE_REPLAY_FORMAT?"Pose importiert · Actor "+next.poseTrack.actor+" · "+next.durationTicks+" Ticks":"Szenario importiert · "+next.durationTicks+" Ticks";
  });
 };
 $("play").onclick=()=>run(()=>{if(player.status().tick===player.status().durationTicks)player.restart();setPlaying(!playing);render();});
 $("step").onclick=()=>run(()=>{setPlaying(false);player.step();render();});
 $("reset").onclick=()=>run(()=>{setPlaying(false);player.restart();render();});
 $("tick").onchange=()=>run(()=>{setPlaying(false);player.seek(Number($("tick").value));render();});
 $("tick").oninput=()=>{setPlaying(false);};
 $("skinView").onchange=()=>run(()=>visualOverlay());$("sourceView").onchange=()=>run(()=>visualOverlay());$("wristView").onchange=()=>run(()=>visualOverlay());
 function applyComparison(){setPlaying(false);player.compare({profile:$("replayProfile").value,peerContact:$("peerContact").checked});render();}
 $("replayProfile").onchange=()=>run(applyComparison);$("peerContact").onchange=()=>run(applyComparison);$("replayGloves").onchange=()=>run(()=>{setPlaying(false);player.setGloves($("replayGloves").checked);render();});$("replaySpeed").onchange=()=>{acc=0;};
 select("sparring");$("loading").hidden=true;$("status").textContent="Havok bereit · Replay Lab";
 engine.runRenderLoop(()=>{const now=performance.now(),dt=Math.min(.05,(now-(last||now))/1000);last=now;if(playing&&!stopped)run(()=>{acc+=dt*Number($("replaySpeed").value);while(acc>=1/60){acc-=1/60;if(!player.step()){setPlaying(false);break;}}render();});scene.render();});
 new ResizeObserver(()=>engine.resize()).observe($("canvas"));
}
export const startup=startLab({BABYLON:B,doc:document,initialize:init});
