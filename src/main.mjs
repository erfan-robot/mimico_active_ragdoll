import {ensureHandProxies} from "./hand-proxies.mjs";
import {CHAINS,CONTROL_NAMES,TICK_RATE,PREFIX,replayPose,validateReplay,worldPosition,shortestArc} from "./rig.mjs";
import {bindLabActor} from "./lab-actor-binding.mjs";
import {createBoxingGloves} from "./actor/boxing-gloves.mjs";
import {ActiveVisualRagdoll,NEUTRAL_PROFILE} from "./active-ragdoll.mjs";
import {createSoloClipSource,loadCombatCatalog,soloClipGroups} from "./combat-clips.mjs";
import {startLab} from "./lab-startup.mjs";
const B=globalThis.BABYLON,$=id=>document.getElementById(id);
const canvas=$("canvas");
let engine;
let scene,rig,binding,clipSource,gizmos,boneLines,visualLines,colliderMeshes=[],faceTexture,ragdoll,boxingGloves,physicsReady,viewMode="target",physicsBusy=false,mode="clip",clip="idle_02",tick=0,playing=false,frames=[],selected={type:"target",name:"LeftHand"},lastTime=0,acc=0,dirty=true;
const dragBehaviors=new Map();
const TARGET_NAMES={LeftHand:"Linke Hand",LeftHandPole:"Ellenbogen links",RightHand:"Rechte Hand",RightHandPole:"Ellenbogen rechts",LeftFoot:"Linker Fuß",LeftFootPole:"Knie links",RightFoot:"Rechter Fuß",RightFootPole:"Knie rechts",HeadLook:"Blickrichtung",Hips:"Becken"};
const VIEW_NAMES={target:"Zielpose",ragdoll:"Ragdoll",compare:"Vergleich",colliders:"Collider"};
const VIEW_IDS={target:"viewTarget",ragdoll:"viewRagdoll",compare:"viewCompare",colliders:"viewColliders"};
const num=(n,d=2)=>Number(n).toFixed(d);
function tell(msg){$("info").textContent=msg;}
const dur=()=>mode==="replay"?Math.max(1,frames.at(-1)?.tick||0):clip==="Bind pose"?300:Math.max(1,(clip.startsWith("combat:")?Math.ceil(clipSource.duration(clip)*TICK_RATE-1e-8):Math.round(clipSource.duration(clip)*TICK_RATE)));
const controls=()=>Object.fromEntries([...rig.controls].map(([k,m])=>[k,m.position.asArray()]));
// An inactive target follows the animation until deliberately edited. A first
// move activates IK; existing partial weights are preserved.
function getWeight(name){
  const chain=name.replace(/Pole$/,"");
  return chain in CHAINS?rig.weights[chain]:name==="HeadLook"?rig.headWeight:rig.hipsWeight;
}
function setWeight(name,value){
  const chain=name.replace(/Pole$/,"");
  if(chain in CHAINS)rig.weights[chain]=value;
  else if(name==="HeadLook")rig.headWeight=value;
  else rig.hipsWeight=value;
  dirty=true;
}
function activateIK(name){
  if(mode!=="clip")return;
  if(getWeight(name)===0)setWeight(name,1);
  updateTargetStates();
}
function updateTargetStates(){
  for(const button of $("targets").querySelectorAll("[data-target]")){
    const enabled=getWeight(button.dataset.target)>0;
    const state=button.querySelector(".target-state");
    if(state){state.classList.toggle("active",enabled);state.textContent=enabled?"IK an":"frei";}
  }
}
function refreshDragAvailability(){
  for(const [name,behavior] of dragBehaviors)behavior.enabled=mode==="clip"&&$("showTargets").checked;
  gizmos.attachToMesh(mode==="clip"&&selected.type==="target"&&$("showTargets").checked?rig.controls.get(selected.name):null);
}
function evaluate(){
  if(mode==="replay"){const p=replayPose(B,frames,tick);if(p)rig.apply(p);}
  else clipSource.evaluate(clip,tick/TICK_RATE);
  // Free controls stay on the current sampled pose. Pinned controls survive
  // animation playback and are only repositioned when edited or explicitly snapped.
  const pinned=mode==="clip"?[...rig.controls].filter(([key])=>getWeight(key)>0).map(([key,node])=>[node,node.position.clone()]):[];
  rig.snapControls();
  for(const [node,position] of pinned)node.position.copyFrom(position);
  ragdoll?.syncHead();
  dirty=false;
}
function updateTimeline(){
  const max=dur();$("seek").max=max;$("seek").value=tick;
  $("frameLabel").textContent=num(tick/TICK_RATE)+" s · Tick "+tick;
  $("duration").textContent=num(max/TICK_RATE)+" s · 60 Ticks/s";
  $("keyCount").textContent=frames.length+" Keys";$("clipLabel").textContent=mode==="replay"?"Replay":$("clip").selectedOptions[0]?.textContent??clipSource.label(clip);
  $("timelineTitle").textContent=mode==="replay"?"Replay Timeline":"Animation Timeline";
  $("keyTrack").replaceChildren();
  for(const f of frames)if(f.tick<=max){
    // Avoid rendering 36,000 DOM nodes for baked clips.
    if(frames.length>400&&f.tick%Math.ceil(frames.length/400)!==0&&f!==frames.at(-1))continue;
    const mark=document.createElement("button");mark.className="key-marker";mark.style.left=(f.tick/max*100)+"%";mark.title="Key "+f.tick;mark.setAttribute("aria-label","Key "+f.tick);
    mark.onclick=()=>{setMode("replay");seek(f.tick);};$("keyTrack").append(mark);
  }
  $("deleteKey").disabled=!frames.some(f=>f.tick===tick);
}
function seek(v){tick=Math.max(0,Math.min(dur(),Math.round(v)));dirty=true;evaluate();ragdoll?.reset();updateTimeline();updateInspectorValues();}
function play(v){playing=v;acc=0;$("play").textContent=v?"❚❚ Pause":"▶ Start";$("play").setAttribute("aria-label",v?"Wiedergabe pausieren":"Wiedergabe starten");}
function setMode(m){
  if(m==="replay"&&!frames.length){tell("Noch keine Pose-Keys. Setze einen Key oder backe einen Clip.");return false;}
  play(false);mode=m;tick=Math.min(tick,dur());dirty=true;
  $("clipMode").classList.toggle("active",mode==="clip");$("replayMode").classList.toggle("active",mode==="replay");
  $("bake").disabled=mode==="replay";$("clip").disabled=mode==="replay";$("technicalClips").disabled=mode==="replay";$("snap").disabled=mode==="replay";$("zeroIK").disabled=mode==="replay";
  refreshDragAvailability();
  evaluate();ragdoll?.reset();updateTimeline();renderInspector();return true;
}
function makeList(){
  for(const name of CONTROL_NAMES){
    const button=document.createElement("button");button.dataset.target=name;
    const icon=document.createElement("span");icon.className="point "+(name.startsWith("Right")?"right-side":name.startsWith("Left")?"":"other");
    button.classList.toggle("pole",name.endsWith("Pole"));
    const label=document.createElement("span");label.textContent=(name.endsWith("Pole")?"↳ ":"")+TARGET_NAMES[name];label.title=name;
    const state=document.createElement("span");state.className="target-state";
    button.append(icon,label,state);
    button.onclick=()=>select("target",name);$("targets").append(button);
  }
  renderBones();updateTargetStates();
}
function renderBones(){
  const query=$("filter").value.trim().toLowerCase();$("bones").replaceChildren();
  // Parent-first display order with hierarchy indentation, preserving source names.
  const list=[...rig.nodes].filter(([,n])=>!n.parent?.name.startsWith(PREFIX));
  function visit([k,n],depth){
    if(k.toLowerCase().includes(query)){
      const button=document.createElement("button");button.dataset.bone=k;button.style.paddingLeft=(7+depth*7)+"px";
      const i=document.createElement("span");i.className="bone-icon";i.textContent="◇";button.append(i,document.createTextNode(k));button.onclick=()=>select("bone",k);$("bones").append(button);
    }
    for(const entry of rig.nodes)if(entry[1].parent===n)visit(entry,depth+1);
  }
  for(const entry of list)visit(entry,0);
  highlight();
}
function highlight(){for(const b of document.querySelectorAll("[data-target],[data-bone]"))b.classList.toggle("selected",b.dataset.target===selected.name&&selected.type==="target"||b.dataset.bone===selected.name&&selected.type==="bone");}
function select(type,name,{attach=true}={}){
  selected={type,name};highlight();
  if(attach)refreshDragAvailability();
  renderInspector();
  // Selection is always visible even when the previous settings were scrolled.
  document.querySelector(".right").scrollTop=0;
}
function slider(label,min,max,step,get,set,format=v=>num(v,2)){
  const el=document.createElement("div");el.className="range-row";
  const l=document.createElement("label"),v=document.createElement("span");l.textContent=label;l.append(v);el.append(l);
  const input=document.createElement("input");input.type="range";input.min=min;input.max=max;input.step=step;input.value=get();input.disabled=mode==="replay";input.setAttribute("aria-label",label);el.append(input);
  const sync=()=>{if(document.activeElement!==input)input.value=get();v.textContent=format(get());};
  input.oninput=()=>{set(Number(input.value));sync();dirty=true;};sync();inspectorSync.push(sync);$("inspector").append(el);return el;
}
let inspectorSync=[];
function axes(get,set,min,max,step,unit){
  for(const [i,axis] of ["X","Y","Z"].entries()){
    const lo=Array.isArray(min)?min[i]:min,hi=Array.isArray(max)?max[i]:max;
    const el=document.createElement("div");el.className="axis";
    const label=document.createElement("label");label.textContent=axis;
    const range=document.createElement("input");range.type="range";range.min=lo;range.max=hi;range.step=step;range.setAttribute("aria-label",axis+" "+unit);
    const number=document.createElement("input");number.type="number";number.min=lo;number.max=hi;number.step=step;number.setAttribute("aria-label",axis+" Wert");
    range.disabled=number.disabled=mode==="replay";
    const update=(v)=>{if(!Number.isFinite(v))return;set(i,Math.max(lo,Math.min(hi,v)));dirty=true;};
    const sync=()=>{const v=get()[i];if(document.activeElement!==range)range.value=v;if(document.activeElement!==number)number.value=num(v,unit==="m"?3:1);};
    range.oninput=()=>{update(Number(range.value));sync();};number.onchange=()=>{update(Number(number.value));sync();};
    el.append(label,range,number);$("inspector").append(el);inspectorSync.push(sync);sync();
  }
}
function renderInspector(){
  inspectorSync=[];$("inspector").replaceChildren();$("selectedName").textContent=selected.type==="target"?TARGET_NAMES[selected.name]:selected.name;$("selectionType").textContent=selected.type==="target"?"IK":"FK";
  const k=selected.name;
  if(selected.type==="bone"){
    const label=document.createElement("small");label.textContent="Lokaler Rotations-Offset (Grad), relativ zum Clip."; $("inspector").append(label);
    axes(()=>rig.fk[k]||[0,0,0],(i,v)=>{rig.fk[k]??=[0,0,0];rig.fk[k][i]=v;},-180,180,1,"°");
    const reset=document.createElement("button");reset.textContent="Bone-Offset zurücksetzen";reset.className="full";reset.disabled=mode==="replay";reset.onclick=()=>{delete rig.fk[k];dirty=true;renderInspector();};$("inspector").append(reset);
  }else{
    const mesh=rig.controls.get(k),chain=k.replace(/Pole$/,"");
    const help=document.createElement("small");
    help.textContent=k.endsWith("Pole")?"Ziehen bestimmt die Beugerichtung von "+(chain.endsWith("Hand")?"Ellenbogen":"Knie")+".":chain in CHAINS?"Ziehe den farbigen Punkt oder einen Achsenpfeil. "+(chain.endsWith("Hand")?"Die Hand":"Der Fuß")+" folgt dem Ziel.":k==="HeadLook"?"Ziehe den Punkt, um die Blickrichtung zu steuern.":"Ziehe den Punkt, um die Beckenposition zu ändern.";
    $("inspector").append(help);
    const action=document.createElement("div");action.className="ik-action";
    const state=document.createElement("span");state.className="ik-state";
    const button=document.createElement("button");button.disabled=mode==="replay";
    button.onclick=()=>{play(false);setWeight(k,getWeight(k)>0?0:1);updateTargetStates();updateInspectorValues();};
    action.append(state,button);$("inspector").append(action);
    inspectorSync.push(()=>{
      const enabled=getWeight(k)>0;state.textContent=enabled?"IK aktiv":"IK bereit";state.classList.toggle("on",enabled);
      button.textContent=enabled?"IK lösen":"IK aktivieren";button.classList.toggle("primary",!enabled);
    });
    slider("IK-Gewicht",0,1,.01,()=>getWeight(k),v=>{setWeight(k,v);updateTargetStates();},v=>Math.round(v*100)+"%");
    const label=document.createElement("small");label.className="position-label";label.textContent="Zielposition · X / Y / Z (m)";$("inspector").append(label);
    axes(()=>mesh.position.asArray(),(i,v)=>{play(false);activateIK(k);mesh.position[["x","y","z"][i]]=v;},[-4,-2,-4],[4,4,4],.01,"m");
    if(chain in CHAINS){
      const err=document.createElement("div");err.className="error";$("inspector").append(err);
      inspectorSync.push(()=>{
        const e=(rig.errors[chain]||0)*100,enabled=getWeight(k)>0,near=e<1;
        err.classList.toggle("good",enabled&&near);
        err.textContent=!enabled?"Beim Ziehen automatisch aktiv.":near?"Ziel erreicht · "+num(e,1)+" cm":("Zielabweichung: "+num(e,1)+" cm"+(getWeight(k)===1?" · Reichweite beachten":""));
      });
      const limit=slider("Max. Beugung",15,170,1,()=>rig.limits[chain].maxFlex,v=>rig.limits[chain].maxFlex=v,v=>Math.round(v)+"°");
      const advanced=document.createElement("details");advanced.className="advanced";const summary=document.createElement("summary");summary.textContent="Gelenkgrenzen";advanced.append(summary,limit);$("inspector").append(advanced);
    }
  }
  if(mode==="replay"){const s=document.createElement("small");s.textContent="Replay zeigt gespeicherte Posen. Zum Bearbeiten in Pose bearbeiten wechseln.";$("inspector").append(s);}
  updateInspectorValues();
}
function updateInspectorValues(){for(const f of inspectorSync)f();}
function addKey(){
  evaluate();const newFrame={tick,pose:rig.capture()};
  frames=frames.filter(f=>f.tick!==tick);frames.push(newFrame);frames.sort((a,b)=>a.tick-b.tick);
  updateTimeline();tell("Pose-Key bei Tick "+tick+" gespeichert.");
}
function bake(){
  if(mode!=="clip")return;
  play(false);const max=dur();if(max>36000){tell("Clip ist zu lang.");return;}
  const baked=[];for(let t=0;t<=max;t++){clipSource.evaluate(clip,t/TICK_RATE);baked.push({tick:t,pose:rig.capture()});}
  frames=baked;setMode("replay");seek(0);tell(baked.length+" Pose-Samples gebacken (60 Ticks/s, inklusive IK/FK).");
}
function exportReplay(){
  if(!frames.length){tell("Setze zuerst einen Pose-Key oder backe einen Clip.");return;}
  const obj={format:"scriptfighter.pose-replay/v1",tickRate:TICK_RATE,joints:rig.names,frames};
  const link=document.createElement("a");const url=URL.createObjectURL(new Blob([JSON.stringify(obj)],{type:"application/json"}));link.href=url;link.download="scriptfighter-replay.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  tell("Replay JSON erstellt.");
}
function skeletonLines(nodes,existing,name,color){
  const lines=[];
  const set=new Set(nodes.values());
  for(const n of nodes.values())if(set.has(n.parent))lines.push([worldPosition(n.parent),worldPosition(n)]);
  if(existing)B.MeshBuilder.CreateLineSystem(name,{lines,instance:existing},scene);
  else {existing=B.MeshBuilder.CreateLineSystem(name,{lines,updatable:true},scene);existing.color=color;existing.renderingGroupId=3;existing.isPickable=false;}
  existing.setEnabled(true);return existing;
}
function updateBones(){
  const show=$("showBones").checked,compare=viewMode==="compare";
  if(compare||show&&viewMode==="target"){
    boneLines=skeletonLines(rig.nodes,boneLines,"Ziel-Skelett",new B.Color3(.98,.81,.35));
  }else boneLines?.setEnabled(false);
  if(ragdoll?.enabled&&(compare||viewMode==="colliders"||show&&viewMode==="ragdoll")){
    visualLines=skeletonLines(ragdoll.visual,visualLines,"Visuelles Skelett",new B.Color3(.34,.95,.81));
  }else visualLines?.setEnabled(false);
}
function makeColliderMeshes(){
  if(colliderMeshes.length)return;
  // Debug meshes exactly follow the authored local collider geometry. They have
  // no collision bodies of their own and never alter the simulation.
  const mat=new B.StandardMaterial("Havok Collider Debug",scene);
  mat.disableLighting=true;mat.emissiveColor=new B.Color3(.18,.83,.76);
  mat.wireframe=true;mat.alpha=.85;mat.backFaceCulling=false;
  const headMat=mat.clone("Animation follower debug");headMat.emissiveColor=new B.Color3(.98,.78,.28);
  for(const [key,node] of ragdoll.proxies){
    const shape=ragdoll.visualShape(key);
    let mesh;
    if(shape.kind==="sphere"){
      mesh=B.MeshBuilder.CreateSphere("DEBUG_"+key,{diameter:shape.radius*2,segments:12},scene);
      mesh.position.copyFrom(B.Vector3.FromArray(shape.center));
    }else{
      const a=B.Vector3.FromArray(shape.a),b=B.Vector3.FromArray(shape.b),delta=b.subtract(a);
      mesh=B.MeshBuilder.CreateCapsule("DEBUG_"+key,{radius:shape.radius,height:delta.length()+2*shape.radius,tessellation:12,subdivisions:4},scene);
      mesh.position.copyFrom(a.add(b).scale(.5));mesh.rotationQuaternion=shortestArc(B,B.Axis.Y,delta);
    }
    mesh.parent=node;mesh.material=key==="Head"?headMat:mat;mesh.isPickable=false;mesh.renderingGroupId=2;mesh.setEnabled(false);colliderMeshes.push(mesh);
  }
}
function updateView(){
  const running=Boolean(ragdoll?.enabled),physical=running&&viewMode!=="target";
  ragdoll?.setSkinView(physical);boxingGloves?.setView(viewMode==="colliders"?"colliders":physical?viewMode:"target");
  for(const name of ["body","face"])scene.getMeshByName(name).isVisible=viewMode!=="colliders";
  if(running)makeColliderMeshes();
  for(const m of colliderMeshes)m.setEnabled(running&&viewMode==="colliders");
  for(const [key,id] of Object.entries(VIEW_IDS)){
    const b=$(id),active=key===viewMode;b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active));b.disabled=physicsBusy;
  }
  $("viewLabel").textContent=VIEW_NAMES[viewMode].toUpperCase();
  $("viewStatus").textContent=physicsBusy?"Havok lädt…":running?"Havok · Kopf fixiert":"Havok aus";
  $("ragNudge").hidden=!running;
  $("ragNbp").disabled=physicsBusy;
  $("ragOffInfo").hidden=running;
  $("bonesOption").hidden=viewMode==="compare"||viewMode==="colliders";
  $("viewStatus").classList.toggle("running",running);
  $("compareLegend").hidden=viewMode!=="compare";
  $("viewHelp").textContent=viewMode==="colliders"?"Gelb: Kopf folgt Animation · Mint: Körper · keine Gameplay-Physik":viewMode==="compare"?"Gelb: Zielpose · Mint: Ragdoll-Skelett · Punkt ziehen = IK":"Punkt ziehen = IK · Leere Fläche ziehen = Kamera · Mausrad = Zoom";
  updateBones();
}
function alignTargets(){rig.resetOffsets();clipSource.evaluate(clip,tick/TICK_RATE);rig.snapControls();dirty=true;renderInspector();updateTargetStates();}
async function ensureHavok(){
  if(!physicsReady)physicsReady=(async()=>{
    const {default:HavokPhysics}=await import("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics_es.js");
    const hk=await HavokPhysics({locateFile:()=>new URL("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",import.meta.url).href});
    if(!scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk)))throw new Error("Havok konnte nicht aktiviert werden.");
    const pe=scene.getPhysicsEngine();pe.setTimeStep(1/60);pe.setSubTimeStep(1000/60);
  })().catch(e=>{physicsReady=null;throw e;});
  return physicsReady;
}
function updateRagdollUI(){
  if(!ragdoll)return;
  $("ragStiffnessValue").textContent=String(ragdoll.stiffness);
  $("ragDampingValue").textContent=String(ragdoll.damping);
  $("ragBlendValue").textContent=Math.round(ragdoll.blend*100)+"%";
  $("ragNeutralValue").textContent=Math.round(ragdoll.neutralBlend*100)+"%";
  $("ragGravityValue").textContent=ragdoll.gravityScale.toFixed(2)+" g";
  $("ragHandPositionValue").textContent=Math.round(ragdoll.handPositionWeight*100)+"%";
  $("ragFootPositionValue").textContent=Math.round(ragdoll.footPositionWeight*100)+"%";
  $("ragHandSlackValue").textContent=(ragdoll.handSlack*100).toFixed(1)+" cm";
  $("ragFootSlackValue").textContent=(ragdoll.footSlack*100).toFixed(1)+" cm";
  $("ragEndpointVisual").textContent=(ragdoll.stats.handError*100).toFixed(1)+" / "+(ragdoll.stats.footError*100).toFixed(1)+" cm";
  $("ragEndpointRaw").textContent=(ragdoll.stats.handPhysicsError*100).toFixed(1)+" / "+(ragdoll.stats.footPhysicsError*100).toFixed(1)+" cm";
  const nbp=ragdoll.neutralBlend===1&&ragdoll.gravityScale===0;
  $("ragNbp").textContent=nbp?"Spielprofil":"NBP 0g";
  if(ragdoll.enabled&&!physicsBusy){$("viewStatus").textContent=nbp?"NBP · 0g aktiv":"Havok · Kopf fixiert";}
  $("ragNbp").classList.toggle("active",nbp);$("ragNbp").setAttribute("aria-pressed",String(nbp));
  $("ragMs").textContent=ragdoll.stats.stepMs.toFixed(2)+" ms";
  $("ragError").textContent=ragdoll.stats.error.toFixed(1)+"°";
  $("ragBodies").textContent=ragdoll.stats.bodies+" / "+ragdoll.stats.constraints;
}
async function setView(next){
  if(physicsBusy)return;
  if(next!=="target"&&!ragdoll?.enabled){
    await setSimulation(true,next);
    return;
  }
  viewMode=next;updateView();
}
async function setSimulation(enabled,nextView){
  if(physicsBusy)return;
  physicsBusy=true;$("ragEnabled").disabled=true;
  $("ragMode").textContent=enabled?"LÄDT":"AUS";
  updateView();
  try{
    if(enabled){
      await ensureHavok();
      if(!ragdoll.enabled){
        evaluate();ragdoll.stiffness=Number($("ragStiffness").value);ragdoll.damping=Number($("ragDamping").value);ragdoll.blend=Number($("ragBlend").value);
        ragdoll.neutralBlend=Number($("ragNeutral").value);ragdoll.setGravityScale(Number($("ragGravity").value));
        ragdoll.handPositionWeight=Number($("ragHandPosition").value);ragdoll.footPositionWeight=Number($("ragFootPosition").value);
        ragdoll.handSlack=Number($("ragHandSlack").value);ragdoll.footSlack=Number($("ragFootSlack").value);
        ragdoll.enable();
      }
      viewMode=nextView|| (viewMode==="target"?"ragdoll":viewMode);
      $("ragEnabled").checked=true;$("ragSettings").hidden=false;$("ragMode").textContent="HAVOK";
      tell("Havok läuft · Ansicht unabhängig von der Simulation");
    }else{
      ragdoll?.disable();viewMode="target";$("ragEnabled").checked=false;$("ragSettings").hidden=true;$("ragMode").textContent="AUS";
      tell("Simulation aus · Original-Zielpose");
    }
  }catch(e){
    console.error(e);ragdoll?.disable();viewMode="target";$("ragEnabled").checked=false;$("ragSettings").hidden=true;$("ragMode").textContent="FEHLER";tell("Ragdoll: "+e.message);
  }finally{physicsBusy=false;$("ragEnabled").disabled=false;updateView();updateRagdollUI();}
}
async function init(readyEngine){
  engine=readyEngine;
  // Load the authored, pre-serialized scene, not a programmatically built stage.
  scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync(new URL("../assets/",import.meta.url).href,"character-lab.babylon",scene);
  ensureHandProxies(B,scene);
  binding=bindLabActor(B,scene,"Solo");rig=binding.rig;
  // Appearance is available even with Havok disabled or on a baked replay.
  ragdoll=new ActiveVisualRagdoll(B,scene,rig,{skeletons:binding.skeletons,boneKeys:binding.boneKeys,compactHead:true});
  boxingGloves=createBoxingGloves(B,scene,"Solo",ragdoll,"#214F9B");boxingGloves.setView("target");boxingGloves.setBoth(true);
  clipSource=createSoloClipSource(rig);
  let catalogWarning="";
  try{clipSource=createSoloClipSource(rig,await loadCombatCatalog(rig.names));}
  catch(error){console.warn("Solo combat catalog unavailable",error);catalogWarning=" · Kampfkatalog nicht verfügbar";}

  const camera=scene.activeCamera;camera.attachControl(canvas,true);
  scene.setRenderingAutoClearDepthStencil(2,true,true,true);scene.setRenderingAutoClearDepthStencil(3,true,true,true);
  gizmos=new B.GizmoManager(scene);gizmos.positionGizmoEnabled=true;gizmos.usePointerToAttachGizmos=false;gizmos.clearGizmoOnEmptyPointerEvent=false;
  // Only control meshes are pickable, including targets drawn in front of the
  // skin. The empty viewport remains orbitable.
  for(const name of ["body","face"])scene.getMeshByName(name).isPickable=false;
  for(const [name,mesh] of rig.controls){
    const behavior=new B.PointerDragBehavior();
    behavior.dragButtons=[0];behavior.moveAttached=false;
    behavior.updateDragPlane=false;behavior.detachCameraControls=true;
    behavior.onDragStartObservable.add(()=>{
      if(mode!=="clip")return;
      play(false);gizmos.attachToMesh(null);select("target",name,{attach:false});
    });
    behavior.onDragObservable.add(event=>{
      if(mode!=="clip")return;
      activateIK(name);
      const delta=mesh.parent?B.Vector3.TransformNormal(event.delta,mesh.parent.computeWorldMatrix(true).clone().invert()):event.delta;
      mesh.position.addInPlace(delta);dirty=true;
    });
    behavior.onDragEndObservable.add(()=>{dirty=true;refreshDragAvailability();updateInspectorValues();});
    mesh.addBehavior(behavior);dragBehaviors.set(name,behavior);
  }
  const drag=gizmos.gizmos.positionGizmo;
  drag.onDragStartObservable.add(()=>{if(mode==="clip")play(false);});
  drag.onDragObservable.add(()=>{if(mode==="clip"&&selected.type==="target"){activateIK(selected.name);dirty=true;updateInspectorValues();}});
  drag.onDragEndObservable.add(()=>{dirty=true;updateInspectorValues();});
  function refreshClipOptions(){
    const selector=$("clip");selector.replaceChildren();
    for(const category of soloClipGroups(clipSource,rig,$("technicalClips").checked)){
      const group=document.createElement("optgroup");group.label=category.label;
      for(const motion of category.options){const o=document.createElement("option");o.value=motion.value;o.textContent=motion.label;group.append(o);}
      selector.append(group);
    }
    if(![...selector.options].some(o=>o.value===clip))clip=selector.options[0]?.value??"Bind pose";
    selector.value=clip;
  }
  refreshClipOptions();
  clipSource.evaluate(clip,0);rig.snapControls();
  $("technicalClips").onchange=()=>{
    const previous=clip;refreshClipOptions();
    if(clip!==previous){play(false);tick=0;alignTargets();seek(0);}
  };
  makeList();select("target","LeftHand");updateTimeline();
  const mat=scene.getMeshByName("face").material;faceTexture=mat.albedoTexture;
  $("face").onchange=()=>{if(faceTexture)faceTexture.dispose();faceTexture=new B.Texture(new URL("../assets/",import.meta.url).href+$("face").value+".png",scene,true,false);faceTexture.hasAlpha=true;mat.albedoTexture=faceTexture;mat.useAlphaFromAlbedoTexture=true;mat.transparencyMode=B.Material.MATERIAL_ALPHABLEND;};
  $("color").oninput=()=>scene.getMeshByName("body").material.albedoColor=B.Color3.FromHexString($("color").value);
  $("filter").oninput=renderBones;
  $("clip").onchange=()=>{play(false);clip=$("clip").value;tick=0;alignTargets();seek(0);tell("Clip gewechselt; IK-Offsets zurückgesetzt.");};
  $("snap").onclick=()=>{if(mode==="clip"){evaluate();rig.snapControls();dirty=true;updateInspectorValues();tell("Punkte an aktuelle Pose gesetzt.");}};
  $("zeroIK").onclick=()=>{rig.resetOffsets();clipSource.evaluate(clip,tick/TICK_RATE);rig.snapControls();dirty=true;renderInspector();updateTargetStates();tell("IK und FK gelöst · Punkte an der Originalpose.");};
  $("reset").onclick=()=>{play(false);setMode("clip");tick=0;alignTargets();seek(0);};
  $("clipMode").onclick=()=>setMode("clip");$("replayMode").onclick=()=>setMode("replay");
  $("play").onclick=()=>{if(tick>=dur())seek(0);play(!playing);};$("first").onclick=()=>{play(false);seek(0);};$("prev").onclick=()=>{play(false);seek(tick-1);};$("next").onclick=()=>{play(false);seek(tick+1);};$("seek").oninput=()=>{play(false);seek(Number($("seek").value));};
  $("addKey").onclick=addKey;$("bake").onclick=bake;$("deleteKey").onclick=()=>{frames=frames.filter(f=>f.tick!==tick);if(mode==="replay"&&!frames.length)setMode("clip");seek(tick);};$("saveReplay").onclick=exportReplay;
  $("clearReplay").onclick=()=>{frames=[];setMode("clip");updateTimeline();tell("Replay geleert.");};
  $("loadReplay").onclick=()=>$("replayFile").click();$("replayFile").onchange=async()=>{try{const file=$("replayFile").files[0];if(!file)return;if(file.size>300*1024*1024)throw new Error("Datei zu groß.");frames=validateReplay(JSON.parse(await file.text()),rig.names);setMode("replay");seek(frames[0].tick);tell("Replay importiert.");}catch(e){tell("Import abgelehnt: "+e.message);}finally{$("replayFile").value="";}};
  $("showTargets").onchange=()=>{for(const m of rig.controls.values())m.setEnabled($("showTargets").checked);refreshDragAvailability();};
  $("showTargets").onchange();
  $("soloEditor").addEventListener("toggle",()=>{if($("soloEditor").open&&mode==="clip"){ $("showTargets").checked=true;$("showTargets").onchange(); }});
  $("showBones").onchange=()=>{dirty=true;};
  $("front").onclick=()=>{camera.alpha=Math.PI/2;camera.beta=Math.PI/2;};$("side").onclick=()=>{camera.alpha=0;camera.beta=Math.PI/2;};$("orbit").onclick=()=>{camera.alpha=Math.PI*.39;camera.beta=1.32;};
  $("ragEnabled").onchange=()=>setSimulation($("ragEnabled").checked);
  for(const [view,id] of Object.entries(VIEW_IDS))$(id).onclick=()=>setView(view);
  updateView();
  for(const [id,key] of [["ragStiffness","stiffness"],["ragDamping","damping"],["ragBlend","blend"],["ragHandPosition","handPositionWeight"],["ragFootPosition","footPositionWeight"],["ragHandSlack","handSlack"],["ragFootSlack","footSlack"]])$(id).oninput=()=>{if(ragdoll){ragdoll[key]=Number($(id).value);updateRagdollUI();}};
  $("ragNeutral").oninput=()=>{if(ragdoll){ragdoll.neutralBlend=Number($("ragNeutral").value);updateRagdollUI();}};
  $("ragGravity").oninput=()=>{if(ragdoll){ragdoll.setGravityScale(Number($("ragGravity").value));updateRagdollUI();}};
  $("ragNbp").onclick=async()=>{
    if(physicsBusy)return;
    const wasRunning=Boolean(ragdoll?.enabled);
    if(!wasRunning)await setSimulation(true,"ragdoll");
    if(!ragdoll?.enabled)return;
    const active=wasRunning&&ragdoll.neutralBlend===1&&ragdoll.gravityScale===0;
    ragdoll.neutralBlend=active?NEUTRAL_PROFILE.defaultBlend:1;
    ragdoll.setGravityScale(active?1:0);
    $("ragNeutral").value=String(ragdoll.neutralBlend);$("ragGravity").value=String(ragdoll.gravityScale);
    if(!active){play(false);if(viewMode==="target")await setView("ragdoll");}
    updateRagdollUI();
    tell(active?"Spielprofil · normale Schwerkraft · 15 % Neutralhaltung":"NBP-Test · 100 % Neutralhaltung unterhalb des Halses · 0g");
  };
  $("ragNudge").onclick=()=>ragdoll?.nudge();
  $("ragReset").onclick=()=>{evaluate();ragdoll?.reset();};
  $("status").textContent="Szene bereit · "+rig.clips.size+" Szenen-Clips · "+clipSource.options.length+" Combat-Clips"+catalogWarning;$("loading").hidden=true;
  // Physics steps run before onBeforeCameraRender; the overlay must reflect
  // the latest integrated bodies even while the animation timeline is paused.
  scene.onBeforeCameraRenderObservable.add(cam=>{if(cam===scene.activeCamera){ragdoll.syncSkinAppearance();boxingGloves.sync();updateBones();}});
  let uiTime=0;
  engine.runRenderLoop(()=>{
    const now=performance.now(),dt=Math.min(.25,(now-(lastTime||now))/1000);lastTime=now;
    if(playing){acc+=dt*TICK_RATE*Number($("speed").value);const step=Math.floor(acc);acc-=step;if(step){tick+=step;if(tick>dur()){if($("loop").checked)tick%=dur()+1;else{tick=dur();play(false);}}dirty=true;}}
    if(dirty){evaluate();updateInspectorValues();}
    // Physics changes even when playback is paused. Update visual debug
    // geometry every rendered frame, after physics and before the cameras draw.
    scene.render();
    if(now-uiTime>100){uiTime=now;updateRagdollUI();$("fps").textContent=Math.round(engine.getFps())+" FPS";$("seek").value=tick;$("frameLabel").textContent=num(tick/TICK_RATE)+" s · Tick "+tick;$("deleteKey").disabled=!frames.some(f=>f.tick===tick);}
  });
  new ResizeObserver(()=>engine.resize()).observe(canvas);
  // Read-only debug API for test harness and game integration exploration.
  globalThis.characterLab={scene,rig,get ragdoll(){return ragdoll;},get viewMode(){return viewMode;},get tick(){return tick;},get frames(){return frames;},gloveStatus:()=>boxingGloves.snapshot(),controls,seek,setMode};
}
export const startup=startLab({BABYLON:B,doc:document,initialize:init});
