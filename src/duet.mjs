import {VISUAL_REACTION_STYLES} from "./actor-reactions.mjs";
import {TRACKING_PROFILE_DEFAULT,TRACKING_PROFILE_SOFT_ARMS} from "./actor/visual-physics-profile.mjs";
import {ensureHandProxies} from "./hand-proxies.mjs";
import {createDuet,SPARRING_DURATION,AUTHORED_DURATION} from "./duet-rig.mjs";
import {COMBAT_CLIP_URL,loadCombatCatalog} from "./combat-clips.mjs";
import {worldPosition} from "./rig.mjs";
import {createColliderDebug} from "./collider-debug.mjs";
import {readActorStatus} from "./actor-status.mjs";
import {startLab} from "./lab-startup.mjs";
import {sampleFightCamera,dampFightCamera,FIGHT_CAMERA_ALPHA,FIGHT_CAMERA_BETA} from "./fight-camera.mjs";
const B=globalThis.BABYLON,$=id=>document.getElementById(id);
let engine;
let scene,demo,mode="ragdoll",playing=false,frozen=false,elapsed=0,last=0,simTicks=0;
const cm=x=>(x*100).toFixed(1)+" cm";
let colliderDebug;
const lines=[],contactMarkers=[],wristMarkers=[];
const PRESETS={
  press:["Hand an Hand","Beide Hände treffen direkt aufeinander."],
  gloveClash:["Boxhandschuhe · Faust an Faust","Beide Figuren strecken gleichzeitig eine Faust aus. Echte native Handschuhkontakte, ohne Spiel-Trefferentscheidung."],
  sweep:["Seitlicher Handkontakt","A führt eine Hand seitlich an Bs ausgestreckte Hand."],
  torso:["Hand an Oberkörper","A nähert seine Hand an Bs Oberkörper; Bs Arme bleiben unten."],
  sparring:["Sparring · Animationsschleife","Abwechselnde linke und rechte Roboter-Gesten mit echten kosmetischen Kontakten und Rückfederung."],
  clips:["Einzelclips A/B","Wähle für A und B getrennte Originalanimationen. Beide Figuren bleiben am host-gesteuerten Ort; Havok reagiert nur visuell."],
  interaction:["Interaktions-Replay · Rollenwechsel","Vorbereitete Choreografie mit unabhängigen Host-Roots, Originalanimationen und rein kosmetischen OnHit-Cues."],
  authored:["Sparring · Gelieferte Animationen","Original Punching und Receive: zwei Rigs wechseln die Rollen. Havok reagiert kosmetisch; Animationen laufen unabhängig von Kollisionen."],
  playerbody:["PlayerBody · Trennungstest","Zwei unabhängige native Host-Körper bewegen die Actor-Roots; visuelle Ragdoll-Physik folgt und schreibt nicht zurück."],
  movement:["PlayerBody · Bewegungscollider","Die grünen Host-Kapseln laufen aufeinander zu, stoppen am Kontakt und bewegen sich wieder auseinander. Visuelle Physik entscheidet keine Bewegung."],
  hitquery:["Hitbox · Trefferfenster","Original-Punching mit festen Host-Trefferfenstern: der rechte Handschuh (ohne Ausrüstung die rechte Hand) fragt die Quellpose des Partners ab. Nur bestätigte Überlappungen lösen eine visuelle Reaktion aus."],
  onhit:["OnHit · Actor-Test","Host-gesteuerte Bewegung und manuelle kosmetische Reaktion, mit unabhängigem Gameplay-Collider."]
};
let palette;
function material(name,color,alpha=1){
 const mat=new B.StandardMaterial(name,scene);mat.diffuseColor=color;mat.emissiveColor=color.scale(.32);mat.specularColor=new B.Color3(.16,.16,.16);mat.alpha=alpha;mat.backFaceCulling=false;return mat;
}
function skeleton(nodes,existing,name,color){
  const values=new Set(nodes.values()),points=[];
  for(const n of values)if(values.has(n.parent))points.push([worldPosition(n.parent),worldPosition(n)]);
  if(existing)B.MeshBuilder.CreateLineSystem(name,{lines:points,instance:existing},scene);
  else{existing=B.MeshBuilder.CreateLineSystem(name,{lines:points,updatable:true},scene);existing.color=color;existing.renderingGroupId=3;existing.isPickable=false;}
  existing.setEnabled(true);return existing;
}
function segment(existing,name,a,b,color){
 if(existing)B.MeshBuilder.CreateLines(name,{points:[a,b],instance:existing},scene);
 else{existing=B.MeshBuilder.CreateLines(name,{points:[a,b],updatable:true},scene);existing.color=color;existing.renderingGroupId=3;existing.isPickable=false;}
 existing.setEnabled(true);return existing;
}
function sphere(name,radius,mat){
 const m=B.MeshBuilder.CreateSphere(name,{diameter:radius*2,segments:12},scene);m.material=mat;m.renderingGroupId=3;m.isPickable=false;m.setEnabled(false);return m;
}
function makeDebug(){
  colliderDebug=createColliderDebug(B,scene);
  colliderDebug.sync(demo.actors,demo.playerBodies);
  const dotMats=Object.fromEntries(Object.entries(palette).map(([k,c])=>[k,material(k+" marker",c)]));
  for(let i=0;i<12;i++){
    const dot=sphere("ContactPoint"+i,.022,dotMats.contact);
    contactMarkers.push({dot,line:null});
  }
  for(let i=0;i<2;i++){
    const ref=sphere("Reference wrist "+i,.019,dotMats.ref),raw=sphere("Physical wrist "+i,.024,dotMats.raw),skin=sphere("Visible wrist "+i,.015,dotMats.skin);
    wristMarkers.push({ref,raw,skin,rawLine:null,skinLine:null});
  }
}
function setView(next){
  mode=next;demo.setView(next);
  for(const button of document.querySelectorAll("[data-view]")){const active=button.dataset.view===next;button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active));}
  updateColliderLayers();
  $("legend").hidden=next!=="compare";
  $("viewHelp").textContent=next==="target"?"Originale Zielpose · keine physikalische Nachkorrektur":next==="colliders"?"Figur ausgeblendet · nur die ausgewählten Overlays bleiben sichtbar":next==="compare"?"Gelb → Hellblau / Mint: Abweichung zur Zielpose":"Sichtbare, physikalisch gesteuerte Figur";
  if(next!=="compare"){
    lines.forEach(m=>m?.setEnabled(false));
    wristMarkers.forEach(m=>{m.ref.setEnabled(false);m.raw.setEnabled(false);m.skin.setEnabled(false);m.rawLine?.setEnabled(false);m.skinLine?.setEnabled(false);});
  }
}
function updateColliderLayers(){
  if(!colliderDebug)return;
  demo.setPhysicalHeadDebug($("showRagdollColliders").checked&&mode!=="target");
  const hasHost=demo.playerBodies.length>0,showHitbox=$("showPlayerHitboxes").checked;
  // Skip live query geometry sampling when hidden; sample anew before
  // showing and clear stale render meshes when leaving a host scene.
  const snapshots=hasHost?(showHitbox||!colliderDebug.counts().hitbox?demo.playerHitboxSnapshots():undefined):[];
  colliderDebug.sync(demo.actors,demo.playerBodies,snapshots);
  $("showPlayerBodyCollider").disabled=!hasHost;
  $("showPlayerHitboxes").disabled=!hasHost;
  $("hitOnlyColliders").disabled=!hasHost||!$("showRagdollColliders").checked;
  const activeActors=hasHost&&$("hitOnlyColliders").checked?demo.actors.map(a=>a.name).filter(id=>demo.visualHitStatus(id).visualReactionActive):null;
  const contacts=showHitbox&&hasHost?demo.hitQueryStatus().accepted.filter(e=>{
    const s=demo.visualHitStatus(e.actorId);
    return s.pendingId===e.cue.id||(s.visualReactionActive&&s.cueId===e.cue.id);
  }):[];
  colliderDebug.syncHitContacts(contacts);
  colliderDebug.setVisibility({
    playerBody:hasHost&&$("showPlayerBodyCollider").checked,
    hitbox:hasHost&&showHitbox,ragdoll:$("showRagdollColliders").checked,
    activeActors,wireframe:mode!=="colliders"
  });
}
function updateOverlay(){
  updateColliderLayers();
  if(mode==="compare"){
    for(const [i,a] of demo.actors.entries()){
      lines[2*i]=skeleton(a.rig.nodes,lines[2*i],a.name+" target",palette.ref);
      lines[2*i+1]=skeleton(a.ragdoll.visual,lines[2*i+1],a.name+" visual",palette.skin);
    }
    for(const [i,w] of demo.wristSamples().entries()){
      const m=wristMarkers[i];m.ref.position.copyFrom(w.target);m.raw.position.copyFrom(w.raw);m.skin.position.copyFrom(w.skin);
      m.ref.setEnabled(true);m.raw.setEnabled(true);m.skin.setEnabled(true);
      m.rawLine=segment(m.rawLine,"Raw error "+i,w.target,w.raw,palette.raw);
      m.skinLine=segment(m.skinLine,"Skin error "+i,w.target,w.skin,palette.skin);
    }
  }
  const contacts=$("showContactPoints").checked&&mode!=="target"?demo.state.recentContacts:[];
  for(const [i,m] of contactMarkers.entries()){
    const c=contacts[i];m.dot.setEnabled(Boolean(c));
    if(!c){m.line?.setEnabled(false);continue;}
    m.dot.position.copyFrom(c.point);
    const r=1+Math.min(1.2,c.impulse*5);m.dot.scaling.setAll(r);
    if(c.normal?.lengthSquared()>.00001){
      const end=c.point.add(c.normal.normalizeToNew().scale(.10+Math.min(.22,c.impulse*.55)));
      m.line=segment(m.line,"Contact normal "+i,c.point,end,palette.contact);
    }else m.line?.setEnabled(false);
  }
}
function play(on){playing=on&&!frozen;$("play").textContent=playing?"❚❚ Pause":"▶ Abspielen";}
const interactionMarkers=()=>demo.interactionStatus().markers.map(t=>(t/60).toFixed(2)+" s").join(" / ");
const timelineDuration=()=>demo.state.preset==="clips"?demo.clipPreviewStatus().durationTicks/60:demo.state.preset==="interaction"?demo.interactionStatus().durationTicks/60:(["authored","hitquery"].includes(demo.state.preset))?AUTHORED_DURATION:demo.state.preset==="sparring"?SPARRING_DURATION:(["playerbody","onhit","movement"].includes(demo.state.preset))?4:0;
function renderHitQueryInfo(){
  const s=demo.hitQueryStatus(),last=s.accepted.at(-1),w=s.activeWindow;
  $("sequenceInfo").textContent=w?("Trefferfenster aktiv · "+w.sourceActorId+" → "+w.targetActorId):"Trefferabfrage inaktiv";
  $("sequenceInfo").textContent+=" · "+s.accepted.length+"/"+s.windowCount+" Treffer";
  $("interactionCueInfo").textContent="Bestätigte Treffer: "+s.accepted.length+"/"+s.windowCount+(last?" · "+last.actorId+": "+REGION_NAMES[last.cue.region]+" ("+last.cue.contact.segmentId+")":"");
}
function renderClipPreviewInfo(){
  const s=demo.clipPreviewStatus();
  const sec=n=>n.toFixed(2)+" s";
  $("approachValue").textContent=sec(s.tick/60);
  $("sequenceInfo").textContent=s.actors.map(a=>a.actorId+" · "+a.seconds.toFixed(2)+"/"+sec(a.duration)).join(" / ");
}
function populateClipPicker(){
  const s=demo.clipPreviewStatus();
  for(const a of s.actors){
    const select=$("clip"+a.actorId);select.replaceChildren();
    for(const c of s.motions){
      const option=document.createElement("option");option.value=c.id;
      option.textContent=c.source+" · "+c.duration.toFixed(3)+" s";
      option.title=c.frames+" Samples / "+c.fps+" FPS";
      select.append(option);
    }
    select.value=a.id;select.disabled=false;
  }
  $("clipAliases").textContent=s.motions.length+" Originalbewegungen · "+(s.aliases.length?s.aliases.map(a=>a.source+" = "+a.canonicalSource+" (identische Motion)").join(" · "):"Keine doppelten Clips im geladenen Katalog.");
  $("toggleClipPreview").disabled=!s.available;
}
function updateClipPanel(){
  const s=demo.clipPreviewStatus(),active=s.active;
  $("clipPanel").hidden=!s.available||![ "interaction","clips"].includes(demo.state.preset);
  $("clipChoices").hidden=!active;
  $("toggleClipPreview").textContent=active?"Zurück zum Fight-Replay":"Einzelclips testen";
  $("clipPreviewHelp").textContent=active?"Beide Clips laufen auf einer gemeinsamen Zeitleiste; der kürzere bleibt am Ende stehen. Keine Root-Motion. Ansicht Zielpose oder Ragdoll unter Technik.":"Wähle einen freien Einzelclip-Test, um die importierten Bewegungen unabhängig zu vergleichen.";
  if(active){for(const a of s.actors)$("clip"+a.actorId).value=a.id;renderClipPreviewInfo();}
}
function inputs(){
  const state=demo.state;
  demo.pose(+($("approach").value),+($("height").value),+($("offset").value));
  const sparring=state.preset==="sparring",authored=state.preset==="authored",interaction=state.preset==="interaction",hitquery=state.preset==="hitquery",clips=state.preset==="clips",duration=timelineDuration();
  $("approachLabel").textContent=duration?"Ablauf":"Annäherung";
  $("approachValue").textContent=duration?(state.approach*duration).toFixed(2)+" s":Math.round(state.approach*100)+" %";
  $("height").disabled=authored||interaction||hitquery||clips||state.preset==="playerbody"||state.preset==="onhit"||state.preset==="movement";
  $("hostDiagnostics").hidden=demo.playerBodies.length===0;
  $("manualReaction").hidden=$("hitPanel").hidden=state.preset!=="onhit";
  document.querySelector('label[for="height"]').hidden=$("height").hidden=$("height").disabled;
  updateColliderLayers();
  $("sequenceInfo").hidden=!duration||state.preset==="playerbody";
  $("interactionCueInfo").hidden=!interaction&&!hitquery;
  if(hitquery)renderHitQueryInfo();
  if(state.preset==="movement")$("sequenceInfo").textContent=state.movement.fraction<1?"Bewegung gestoppt · Host-Kapseln am Kontakt":"Host-Bewegung frei";
  if(interaction){
    const status=demo.interactionStatus();$("sequenceInfo").textContent=status.frame.phase+" · A: "+demo.sourceProfile("A")+" / B: "+demo.sourceProfile("B");
    $("interactionCueInfo").textContent="Vorbereitete OnHit-Cues · "+status.cuesEmitted+"/"+status.cueCount+" · "+interactionMarkers();
  }
  if(authored){
    const active=state.authored.actor;
    $("sequenceInfo").textContent=active<0?"Ruhephase":(active?"B":"A")+" · Punching / "+(active?"A":"B")+" · Receive";
  }
  if(sparring){
    const frame=state.sparring,who=frame.actor===0?"A":frame.actor===1?"B":null;
    $("sequenceInfo").textContent=who?who+" · "+(frame.hand==="LeftHand"?"links":"rechts")+" · "+(frame.gesture==="approach"?"Annäherung":frame.gesture==="contact example"?"Kontaktphase":"Rückkehr"):"Ruhephase";
  }
  updateClipPanel();
  $("heightValue").textContent=Math.round(state.height*100)+" cm";
  $("offsetValue").textContent=Math.round(state.offset*100)+" cm";
}
const REGION_NAMES={torso:"Oberkörper",leftArm:"Linker Arm",rightArm:"Rechter Arm",leftLeg:"Linkes Bein",rightLeg:"Rechtes Bein",head:"Kopf → Oberkörper"};
const PHASE_NAMES={tracking:"Bereit",queued:"Treffer wartet",reaction:"Reaktion",recovery:"Rückkehr"};
function updateHud(){
  if(!demo||!colliderDebug)return;
  const snapshot=readActorStatus(demo,{ticks:simTicks,frozen,speed:+$("speed").value,overlays:colliderDebug.counts()});
  const t=snapshot.transport,o=snapshot.overlays;
  $("hudTransport").textContent=(t.frozen?"Pausiert":t.speed===1?"Läuft":"Zeitlupe "+t.speed.toLocaleString("de-DE")+"×")+" · "+t.seconds.toFixed(2)+" s · Tick "+t.ticks;
  $("hudSummary").textContent=snapshot.actors.map(a=>a.id+" · "+PHASE_NAMES[a.phase]).join(" / ");
  if(demo.state.preset==="onhit")$("sequenceInfo").textContent=$("hudSummary").textContent;
  $("hudColliders").textContent="Collider sichtbar: Bewegung "+o.shownPlayerBody+"/"+o.playerBody+" · Treffer "+o.shownHitbox+"/"+o.hitbox+" · Ragdoll "+o.shownRagdoll+"/"+o.ragdoll;
  for(const a of snapshot.actors){
    const id=a.id,c=a.current,q=a.queued;
    $("hudPhase"+id).textContent=PHASE_NAMES[a.phase];$("hudPhase"+id).dataset.phase=a.phase;
    $("hudSource"+id).textContent="Zielpose: "+(a.source??"–");
    const text=c?"#"+c.cueId+" · "+(REGION_NAMES[c.region]??c.region)+" · "+Math.round(c.progress*100)+" %":"Kein aktiver Cue";
    $("hudCue"+id).textContent=text+(q?" · wartet #"+q.cueId+" ("+(REGION_NAMES[q.region]??q.region)+")":"");
    $("hudProgress"+id).value=c?.progress??0;
    $("hudEffects"+id).textContent=c?"Animation: "+(c.animationSource??(c.animationRequested?"nicht verfügbar":"aus"))+" · Impuls: "+(c.impulseApplied?"angewandt":c.impulseRequested?"nicht angewandt":"aus")+" · Spielraum: "+(c.slack?"an":"aus")+" · Wiederholungen: "+c.coalescedCount:"Keine aktiven OnHit-Effekte";
    $("hudRoot"+id).textContent=a.authority==="playerbody"?"PlayerBody "+a.hostPosition.map(x=>x.toFixed(2)).join(", ")+" m · Root Δ "+cm(a.rootOffset):"Demo-Zielpose · kein PlayerBody";
  }
}
function updateStats(){
  const s=demo.state;
  const clearance=demo.headClearanceStatus(),physical=demo.physicalHeadStatus(),gloves=demo.gloveStatus();
  $("gloveClashes").textContent=gloves.equipped?String(gloves.clashes):"Aus";
  $("gloveBodyContacts").textContent=gloves.equipped?String(gloves.bodyContacts):"–";
  const recent=gloves.recent.at(-1);
  $("glovePoint").textContent=recent?recent.pointWorld.map(x=>x.toFixed(2)).join(", ")+" m · "+recent.impulse.toFixed(3):"–";
  $("physicalHeadEvents").textContent=physical?String(physical.events):"Aus";$("physicalHeadOverlap").textContent=physical?cm(physical.overlap):"–";
  $("headClearanceAmount").textContent=clearance.enabled||physical?Math.round(clearance.amount*100)+" % · "+clearance.maxAddedHeadDegrees.toFixed(1)+"°":"Aus";
  $("headClearanceDeficit").textContent=cm(clearance.estimatedDeficit);
  $("headNativeOverlap").textContent=cm(clearance.nativeOverlap);
  $("contactCount").textContent=String(s.pairEvents);
  $("contactTick").textContent=String(s.stepContacts);
  $("impulse").textContent=s.lastImpulse.toFixed(3)+" / "+s.peakImpulse.toFixed(3);
  $("handGap").textContent=cm(demo.handGap());$("rawHandGap").textContent=cm(demo.rawHandGap());
  $("pairInfo").textContent=s.lastPair?"Letztes Paar: A "+s.lastPair.replace(" / "," · B "):"Noch kein Kontakt.";
  for(const [i,w] of demo.wristSamples().entries()){
    const k=i?"B":"A";$("rawError"+k).textContent=cm(B.Vector3.Distance(w.raw,w.target));$("skinError"+k).textContent=cm(B.Vector3.Distance(w.skin,w.target));
  }
  for(const [i,t] of demo.torsoSamples().entries()){
    $("torso"+(i?"B":"A")).textContent=t.angle.toFixed(1)+"° / "+Math.round(t.response*100)+" %";
  }
  for(const [i,sample] of demo.playerBodySamples().entries()){
    const k=i?"B":"A";
    $("bodyVisual"+k).textContent=cm(B.Vector3.Distance(sample.target,sample.visual));
  }
  $("fps").textContent=Math.round(engine.getFps())+" FPS";
  updateHud();
}
async function init(readyEngine){
  engine=readyEngine;
  palette={ref:new B.Color3(1,.79,.22),raw:new B.Color3(.46,.79,1),skin:new B.Color3(.25,1,.77),contact:new B.Color3(1,.22,.11)};
  scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync(new URL("../assets/",import.meta.url).href,"character-lab.babylon",scene);
  ensureHandProxies(B,scene);
  const {default:Havok}=await import("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics_es.js");
  const hk=await Havok({locateFile:()=>new URL("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",import.meta.url).href});
  if(!scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk)))throw Error("Havok konnte nicht aktiviert werden.");
  scene.getPhysicsEngine().setTimeStep(1/60);scene.getPhysicsEngine().setSubTimeStep(1000/60);
  demo=createDuet(B,scene,{compactHead:true,persistentGloves:true});
  const authoredOption=$("legacyPreset").querySelector('option[value="authored"]'),interactionOption=$("preset").querySelector('option[value="interaction"]'),hitQueryOption=$("preset").querySelector('option[value="hitquery"]');
  try{
    let data,aliasCount=0;
    try{
      const names=demo.actors[0].rig.names,catalog=await loadCombatCatalog(names);
      data={format:"mimico.combat-rotation-clip/v1",joints:names,clips:catalog.clips,aliases:catalog.aliases};
      demo.setCombatClips(data);aliasCount=Object.keys(catalog.aliases).length;
    }catch(error){
      console.warn("Vollständiger Katalog nicht verfügbar; lade das Originalpaar",error);
      const response=await fetch(COMBAT_CLIP_URL);if(!response.ok)throw Error("Clip HTTP "+response.status);
      data=await response.json();demo.setCombatClips(data);
    }
    authoredOption.disabled=false;interactionOption.disabled=false;hitQueryOption.disabled=false;
    const status=demo.interactionStatus(),clips=Object.values(data.clips);
    interactionOption.textContent=status.expanded?"01 · Fight-Replay (26 s)":"01 · Fight-Replay (12 s)";
    $("clipCatalogText").textContent=clips.length+" unterschiedliche Originalbewegungen; "+(clips.length+aliasCount)+" von 12 Quelldateien eingebunden. Einzelne Clips findest du unter „Animationen je Figur“.";
    $("clipCatalogText").dataset.loaded="true";populateClipPicker();
  }catch(error){console.warn("Gelieferte Animationen konnten nicht geladen werden",error);authoredOption.textContent="Gelieferte Animationen · nicht verfügbar";interactionOption.textContent="01 · Fight-Replay (nicht verfügbar)";hitQueryOption.textContent="03 · Treffererkennung (nicht verfügbar)";$("clipCatalogText").textContent="Original-FBX-Clips konnten nicht geladen werden. Prozedurale Tests sind verfügbar.";}
  // The lab advances native physics explicitly at fixed ticks, so slow motion
  // scales elapsed simulation time rather than changing the solver timestep.
  demo.enable({observers:false});scene.physicsEnabled=false;
  const camera=scene.activeCamera;camera.alpha=Math.PI/2;camera.beta=1.44;camera.radius=4.5;camera.target.set(0,1.04,0);camera.attachControl($("canvas"),true);
  let fightCamera=false,cameraPose=null;
  function updateFightCamera(dt,snap=false){
    if(!fightCamera)return;
    const canvas=$("canvas"),a=demo.actors[0].root.position,b=demo.actors[1].root.position;
    if(!canvas.clientWidth||!canvas.clientHeight)return;
    const goal=sampleFightCamera(a,b,canvas.clientWidth/canvas.clientHeight,camera.fov);
    cameraPose=snap||!cameraPose||globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches?goal:dampFightCamera(cameraPose,goal,dt);
    camera.alpha=FIGHT_CAMERA_ALPHA;camera.beta=FIGHT_CAMERA_BETA;
    camera.target.set(cameraPose.target.x,cameraPose.target.y,cameraPose.target.z);camera.radius=cameraPose.radius;
  }
  function setFightCamera(enabled){
    if(fightCamera!==enabled){
      fightCamera=enabled;cameraPose=null;
      if(enabled){camera.detachControl();updateFightCamera(0,true);}
      else camera.attachControl($("canvas"),true);
    }
    $("fightCamera").setAttribute("aria-pressed",String(enabled));
    $("fightCamera").textContent=enabled?"Kampf-Kamera an":"Kampf-Kamera aus";
  }
  $("fightCamera").onclick=()=>setFightCamera(!fightCamera);
  scene.setRenderingAutoClearDepthStencil(2,true,true,true);scene.setRenderingAutoClearDepthStencil(3,true,true,true);
  makeDebug();setView("ragdoll");$("loading").hidden=true;$("status").textContent="Havok bereit · 2 unabhängige Rigs";
  document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>setView(b.dataset.view));
  for(const id of ["approach","height","offset"]){$(id).oninput=()=>{play(false);
    if((id==="approach"&&demo.state.preset==="interaction")||demo.state.preset==="hitquery"||demo.state.preset==="clips"){demo.reset();$("hitMessage").textContent="Zeitpunkt-Vorschau · bei Neustart werden die Cues erneut abgespielt.";}
    inputs();if(id==="approach")updateFightCamera(0,true);elapsed=timelineDuration()?timelineDuration()*demo.state.approach:1.6*Math.acos(1-2*demo.state.approach)/Math.PI;};}
  const mainModes=["interaction","movement","hitquery","onhit"];
  function choosePreset(value){
    if(!Object.hasOwn(PRESETS,value))return;
    if(mainModes.includes(value)||value==="clips"){
      $("preset").value=value==="clips"?"interaction":value;$("legacyPreset").value="";
    }else{
      const opt=$("preset").querySelector('option[value="diagnostic"]');
      opt.textContent="Technik · "+PRESETS[value][0];$("preset").value="diagnostic";$("legacyPreset").value=value;
    }
    play(false);elapsed=0;simTicks=0;demo.setPreset(value);$("approach").value=0;
    // Clear per-scenario defaults, never couple these independent switches
    // to the skin/view mode or to simulation activation.
    demo.setPhysicalHeadContact(false);
    $("physicalHeadContact").checked=value==="interaction";
    $("headClearance").checked=["authored","hitquery"].includes(value);
    demo.setHeadClearance($("headClearance").checked,+$("headClearanceStrength").value);
    demo.setPhysicalHeadContact($("physicalHeadContact").checked);
    $("headPresentation").disabled=!$("physicalHeadContact").checked;
    $("boxingGloves").checked=demo.gloveStatus().equipped;
    $("showPlayerBodyCollider").checked=["playerbody","movement"].includes(value);
    $("showPlayerHitboxes").checked=value==="hitquery";
    $("showRagdollColliders").checked=false;
    $("hitOnlyColliders").checked=false;
    $("showContactPoints").checked=["press","gloveClash","sweep","torso"].includes(value);
    $("layersPanel").open=["playerbody","movement","hitquery"].includes(value);
    if(value==="clips")$("clipPanel").open=true;
    if(value!=="onhit")demo.setVisualHitOptions({animation:true,impulse:true,slack:true});
    $("demoDescription").textContent=PRESETS[value][1];
    if(value==="interaction")$("demoDescription").textContent=demo.interactionStatus().title+" · Vorbereitete Animationen und visuelle Reaktionen.";
    setView("ragdoll");inputs();setFightCamera(value==="interaction");updateFightCamera(0,true);updateStats();
    if(["interaction","authored","hitquery"].includes(value)&&!frozen&&!globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches)play(true);
  }
  $("preset").onchange=()=>{if(mainModes.includes($("preset").value))choosePreset($("preset").value);};
  $("legacyPreset").onchange=()=>{if($("legacyPreset").value)choosePreset($("legacyPreset").value);};
  $("toggleClipPreview").onclick=()=>choosePreset(demo.state.preset==="clips"?"interaction":"clips");
  for(const id of ["A","B"])$("clip"+id).onchange=()=>{
    if(demo.state.preset!=="clips")return;
    play(false);
    const chosen=demo.setActorPreviewClip(id,$("clip"+id).value);
    // Keep the shared clock, but do not evaluate either actor again here:
    // the selected actor was sampled by the host API, the partner untouched.
    elapsed=chosen.tick/60;$("approach").value=demo.state.approach;
    renderClipPreviewInfo();updateColliderLayers();updateStats();
  };
  $("contact").onchange=()=>demo.setContact($("contact").checked);
  $("boxingGloves").onchange=()=>{demo.setGlovesEquipped($("boxingGloves").checked);updateColliderLayers();updateStats();};
  const setHeadClearance=()=>{demo.setHeadClearance($("headClearance").checked,+$("headClearanceStrength").value);$("headClearanceStrengthValue").textContent=Math.round(+$("headClearanceStrength").value*100)+" %";updateStats();};
  $("headClearance").onchange=()=>{if($("headClearance").checked)$("physicalHeadContact").checked=false;$("headPresentation").disabled=!$("physicalHeadContact").checked;setHeadClearance();};
  $("headClearanceStrength").oninput=setHeadClearance;
  $("physicalHeadContact").onchange=()=>{if($("physicalHeadContact").checked){$("headClearance").checked=false;setHeadClearance();}demo.setPhysicalHeadContact($("physicalHeadContact").checked);$("headPresentation").disabled=!$("physicalHeadContact").checked;updateColliderLayers();updateStats();};
  $("headPresentation").onchange=()=>{demo.setHeadPresentation($("headPresentation").checked);updateStats();};
  $("showPlayerBodyCollider").onchange=$("showPlayerHitboxes").onchange=$("showRagdollColliders").onchange=$("hitOnlyColliders").onchange=updateColliderLayers;
  $("hitStrength").oninput=()=>$("hitStrengthValue").textContent=Math.round(+$("hitStrength").value*100)+" %";
  $("triggerHit").onclick=()=>{
    const actorId=$("hitActor").value,region=$("hitRegion").value;
    const vectors={"x+":[1,0,0],"x-":[-1,0,0],"z+":[0,0,1],"z-":[0,0,-1],"y+":[0,1,0]};
    const direction=$("hitDirection").value;
    demo.setVisualHitOptions({animation:$("hitAnimation").checked,impulse:$("hitImpulse").checked,slack:$("hitSlack").checked});
    const id=(demo.visualHitStatus(actorId).lastAcceptedId??-1)+1;
    const result=demo.onHit(actorId,{id,region,intensity:+$("hitStrength").value,directionWorld:direction==="away"?(actorId==="A"?[-1,0,0]:[1,0,0]):vectors[direction]});
    $("hitMessage").textContent=result.ok?"Treffer an "+actorId+" · "+REGION_NAMES[region]+" angenommen"+(frozen?" · +1 Tick oder Physik fortsetzen.":"."):"Cue nicht angenommen: "+result.reason;
    updateStats();
  };
  $("compliance").oninput=()=>{demo.setCompliance(+ $("compliance").value);$("complianceValue").textContent=Math.round(+ $("compliance").value*100)+" %";};
  $("torsoResponse").oninput=()=>{demo.setTorsoResponse(+ $("torsoResponse").value);$("torsoResponseValue").textContent=Math.round(+ $("torsoResponse").value*100)+" %";};
  const tolerances=()=>{demo.setTolerance(+($("handSlack").value),+($("footSlack").value));$("handSlackValue").textContent=cm(+$("handSlack").value);$("footSlackValue").textContent=cm(+$("footSlack").value);};
  $("handSlack").oninput=$("footSlack").oninput=tolerances;
  $("reactionStyle").onchange=()=>{
    const style=demo.setReactionStyle($("reactionStyle").value);
    $("reactionStyleDescription").textContent="Zusätzlicher Ellenbogenwinkel: bis zu "+VISUAL_REACTION_STYLES[style].elbowSweepDegrees+"° · nur sichtbare Arme, keine Physikänderung.";
    updateStats();
  };
  $("trackingProfile").onchange=()=>{demo.setTrackingProfile($("trackingProfile").value==="softArms"?TRACKING_PROFILE_SOFT_ARMS:TRACKING_PROFILE_DEFAULT);updateStats();};
  $("smoothTransitions").onchange=()=>{demo.setTransitionSmoothing($("smoothTransitions").checked);updateStats();};
  $("play").onclick=()=>{
    if(!playing&&demo.state.preset==="clips"&&demo.clipPreviewStatus().tick>=demo.clipPreviewStatus().durationTicks){
      elapsed=0;demo.reset();$("approach").value=0;inputs();
    }
    play(!playing);
  };
  function freeze(on){
    frozen=on;accumulator=0;if(on)play(false);
    $("freeze").textContent=on?"Physik fortsetzen":"Physik anhalten";$("freeze").classList.toggle("active",on);$("step").disabled=!on;$("play").disabled=on;updateHud();
  }
  $("freeze").onclick=()=>freeze(!frozen);
  const hostHeld=()=>!$("hitPanel").hidden&&$("hitHostHold").checked&&demo.actors.some(a=>{
    const s=demo.visualHitStatus(a.name);return s.visualReactionActive||s.pendingId!==null;
  });
  function advanceTimeline(){
    const duration=timelineDuration();
    elapsed+=1/60;
    if(demo.state.preset==="clips"){
      // A one-shot clip comparison holds the longest clip's final pose.
      elapsed=Math.min(elapsed,duration);$("approach").value=elapsed/duration;inputs();
      if(elapsed>=duration-1e-8)play(false);
      return;
    }
    if(duration){
      if(["interaction","hitquery"].includes(demo.state.preset)&&elapsed>=duration-1e-8){
        // A replay loop restarts its visual cue history and native visual bodies.
        elapsed=0;demo.reset();
      }
      $("approach").value=(elapsed%duration)/duration;
      inputs();
      if(demo.state.preset==="interaction"){
        demo.emitInteractionCue(Math.round((elapsed%duration)*60));
        const status=demo.interactionStatus();
        $("interactionCueInfo").textContent="Vorbereitete OnHit-Cues · "+status.cuesEmitted+"/"+status.cueCount+" · "+interactionMarkers();
      }else if(demo.state.preset==="hitquery"){
        demo.stepHitQuery(Math.round((elapsed%duration)*60));renderHitQueryInfo();
      }
    }else{
      const t=elapsed%4.5,ease=x=>.5-.5*Math.cos(Math.PI*Math.max(0,Math.min(1,x)));
      $("approach").value=t<1.6?ease(t/1.6):t<2.8?1:1-ease((t-2.8)/1.7);
      inputs();
    }
  }
  $("step").onclick=()=>{if(frozen){
    if(timelineDuration()&&!hostHeld())advanceTimeline();
    demo.beforeStep();scene.getPhysicsEngine()._step(1/60);demo.afterStep();simTicks++;updateColliderLayers();updateStats();
  }};
  $("reset").onclick=()=>{play(false);elapsed=0;simTicks=0;$("approach").value=0;demo.reset();$("hitMessage").textContent="Host-Cues zurückgesetzt.";inputs();updateFightCamera(0,true);updateStats();};
  $("front").onclick=()=>{setFightCamera(false);camera.alpha=Math.PI/2;camera.beta=1.44;camera.radius=4.5;camera.target.set(0,1.04,0);};
  $("orbit").onclick=()=>{setFightCamera(false);camera.alpha=Math.PI*.32;camera.beta=1.28;camera.radius=4.5;camera.target.set(0,1.04,0);};
  $("focusHands").onclick=()=>{setFightCamera(false);camera.alpha=Math.PI*.48;camera.beta=1.37;camera.target.set(0,demo.state.height,-.15);camera.radius=2.5;};
  for(const id of ["preset","legacyPreset","approach","height","offset","contact","headClearance","physicalHeadContact","boxingGloves","headClearanceStrength","showContactPoints","showRagdollColliders","compliance","torsoResponse","handSlack","footSlack","reactionStyle","trackingProfile","smoothTransitions","play","reset","freeze","speed","fightCamera"])$(id).disabled=false;
  scene.onBeforeCameraRenderObservable.add(cam=>{if(cam===camera)updateOverlay();});
  let ui=0,accumulator=0;
  // The actual supplied clips are the first visual showcase, not the
  // procedural hand-contact fixture. Keep motion opt-out accessible.
  if(!interactionOption.disabled)choosePreset("interaction");
  else choosePreset("movement");
  engine.runRenderLoop(()=>{
    const now=performance.now(),dt=Math.min(.05,(now-(last||now))/1000);last=now;
    if(!frozen){
      accumulator+=dt*Number($("speed").value);
      while(accumulator+1e-9>=1/60){
        accumulator-=1/60;
        if(playing&&!hostHeld()){
          advanceTimeline();
        }
        demo.beforeStep();scene.getPhysicsEngine()._step(1/60);demo.afterStep();simTicks++;
      }
    }
    updateFightCamera(dt);scene.render();if(now-ui>100){ui=now;updateStats();}
  });
  new ResizeObserver(()=>engine.resize()).observe($("canvas"));
  globalThis.duetLab={scene,demo,get mode(){return mode;},get frozen(){return frozen;}};
}
export const startup=startLab({BABYLON:B,doc:document,initialize:init});
