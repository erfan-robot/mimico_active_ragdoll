import {worldPosition,clamp} from "./rig.mjs";
import {bindLabActor} from "./lab-actor-binding.mjs";
import {cloneActorBinding} from "./actor-binding.mjs";
import {authorVisualRig,LAYERS,NEUTRAL_PROFILE} from "./active-ragdoll.mjs";
import {validateTrackingProfile} from "./actor/visual-physics-profile.mjs";
import {ExpressiveVisualRagdoll,createActorHitController,validateVisualReactionStyle} from "./actor-reactions.mjs";
import {validateCombatClips,sampleCombatClip,applyCombatRotations,describeCombatCatalog} from "./combat-clips.mjs";
import {LabPlayerBody,resolvePlayerBodyMovementPair} from "./lab-player-body.mjs";
import {createPlayerHitboxRig,PLAYER_HIT_QUERY} from "./player-hitboxes.mjs";
import {createHostHitWindows,LAB_HIT_WINDOWS} from "./host-hit-windows.mjs";
import {HEAD_CLEARANCE_PROFILE,headSphere,clearanceMeasure,approachClearance} from "./head-clearance.mjs";
import {createBoxingGloves,createGloveContactLog} from "./actor/boxing-gloves.mjs";
import {createVisualContactLifecycle} from "./actor/visual-contacts.mjs";
import {createPhysicalHeadContact} from "./physical-head-contact.mjs";
import {INTERACTION_PREVIEW,selectInteractionPreview,sampleInteractionPreview,interactionCuesAtTick} from "./interaction-preview.mjs";

// A repeatable actor-animation showcase. The host supplies a normalized
// timeline; these are stylized IK target gestures, not game actions or rules.
export const SPARRING_DURATION=7.2;
const SPARRING_GESTURES=[
  {actor:0,hand:"LeftHand"},{actor:1,hand:"RightHand"},
  {actor:0,hand:"RightHand"},{actor:1,hand:"LeftHand"},
];
const ease01=t=>.5-.5*Math.cos(Math.PI*clamp(t,0,1));
export function sparringFrame(progress){
  const time=clamp(progress,0,1)*SPARRING_DURATION,beat=Math.floor(time/1.5);
  if(beat>=SPARRING_GESTURES.length)return {actor:-1,hand:null,extension:0,gesture:"recovery"};
  const u=(time-beat*1.5)/1.5;
  const extension=u<.30?ease01(u/.30):u<.48?1:u<.84?1-ease01((u-.48)/.36):0;
  return {...SPARRING_GESTURES[beat],extension,gesture:u<.30?"approach":u<.48?"contact example":"recovery"};
}

export const AUTHORED_DURATION=5.4;
export function authoredFrame(progress){
  const time=clamp(progress,0,1)*AUTHORED_DURATION,beat=Math.floor(time/2.2);
  if(beat>=2)return {actor:-1,punchTime:0,punchBlend:0,receiveTime:0,receiveBlend:0};
  const t=time-beat*2.2;
  const punchBlend=t<.10?ease01(t/.10):t<1?1:t<1.20?1-ease01((t-1)/.20):0;
  const receiveTime=clamp(t-.35,0,1.2333333333333334);
  const receiveBlend=t<.28?0:t<.46?ease01((t-.28)/.18):t<1.58?1:t<1.93?1-ease01((t-1.58)/.35):0;
  return {actor:beat,punchTime:clamp(t,0,1),punchBlend,receiveTime,receiveBlend};
}

export function createDuet(B,scene,{combatData=null,compactHead=false,persistentGloves=false}={}){
  const first=bindLabActor(B,scene,"A"),{rig}=first;
  rig.resetOffsets();rig.evaluate("Bind pose",0);
  for(const control of rig.controls.values())control.setEnabled(false);
  const second=cloneActorBinding(B,scene,first,"B");
  // Lab-only presentation: preserve the blue/orange pair and non-pickable skins.
  second.meshes[0].material.albedoColor=B.Color3.FromHexString("#FFAD68");
  const actors=[first,second];
  let combatClips=null,interactionFixture=INTERACTION_PREVIEW;
  for(const actor of actors)for(const mesh of actor.meshes){mesh.isPickable=false;mesh.alwaysSelectAsActiveMesh=true;}
  // Calibrate clone in original bind frame before moving roots.
  const authored=authorVisualRig(B,scene,actors[1].rig,{prefix:"B_"});
  for(const [index,actor] of actors.entries()){
    actor.name=index?"B":"A";actor.hand=index?"RightHand":"LeftHand";
    actor.ragdoll=new ExpressiveVisualRagdoll(B,scene,actor.rig,{
      ...(index?{...authored,ownFloor:false}:{}),
      skeletons:actor.skeletons,boneKeys:actor.boneKeys,compactHead,
      visualLayer:index?LAYERS.VISUAL_PARTNER:LAYERS.VISUAL,
      peerLayer:index?LAYERS.VISUAL:LAYERS.VISUAL_PARTNER
    });
    actor.ragdoll.contactCompliance=.85;
    actor.hit=createActorHitController(actor.name,actor.ragdoll,()=>combatClips?.receive||null);
  }
  const gloves=actors.map((a,i)=>createBoxingGloves(B,scene,a.name,a.ragdoll,i?"#CF421C":"#214F9B"));
  const gloveLog=createGloveContactLog();
  const visualContacts=createVisualContactLifecycle(...actors.map(a=>a.name));
  let glovesEquipped=false;
  function setGlovesEquipped(on){
    on=Boolean(on);if(on===glovesEquipped)return;
    const before=glovesEquipped;
    try{for(const equipment of gloves)equipment.setBoth(on);}
    catch(error){for(const equipment of gloves)equipment.setBoth(before);throw error;}
    glovesEquipped=on;gloveLog.reset();
  }
  if(persistentGloves)setGlovesEquipped(true);
  const gloveStatus=()=>Object.freeze({equipped:glovesEquipped,slots:Object.freeze(gloves.flatMap(g=>g.snapshot())),...gloveLog.status()});
  const actorById=id=>actors.find(a=>a.name===id);
  let playerBodies=[],playerHitboxes=[];
  const hostMode=preset=>preset==="playerbody"||preset==="movement"||preset==="authored"||preset==="hitquery"||preset==="onhit"||preset==="interaction"||preset==="clips";
  function ensurePlayerBodies(){
    if(playerBodies.length)return;
    if(!scene.getPhysicsEngine())throw Error("PlayerBody preview requires native physics");
    try{
      for(const a of actors){
        playerHitboxes.push(createPlayerHitboxRig({actorId:a.name,root:a.root,joints:a.rig.nodes,...(a.ragdoll.compactHeadEnabled?{headSphere:a.ragdoll.visualShape("Head")}:{})}));
        playerBodies.push(new LabPlayerBody(B,scene,a.name,a.root.position,a.root.rotationQuaternion));
      }
    }catch(error){disposePlayerBodies();throw error;}
  }
  function disposePlayerBodies(){
    for(const rig of playerHitboxes)rig.dispose();playerHitboxes=[];
    for(const body of playerBodies)body.dispose();playerBodies=[];
  }
  function playerHitboxSnapshots(){return playerHitboxes.map(rig=>rig.snapshot());}
  function setPlayerHitboxActive(actorId,active){
    const rig=playerHitboxes.find(r=>r.actorId===actorId);
    if(!rig)throw Error("Unknown or inactive PlayerBody hitbox actor");
    rig.setActive(active);
  }
  // The host chooses the query sphere and explicit activation; decorative
  // Havok bodies and visual hits never invoke this query automatically.
  function queryPlayerHitboxes(actorId,targetId,{center,radius,layer=PLAYER_HIT_QUERY}={}){
    if(actorId===targetId||!playerHitboxes.some(r=>r.actorId===actorId))return Object.freeze([]);
    return playerHitboxes.find(r=>r.actorId===targetId)?.querySphere({actorId,layer,center,radius})??Object.freeze([]);
  }
  function followPlayerBodies(){for(const [i,body] of playerBodies.entries())body.follow(actors[i].root);}
  function setPlayerBodyTransform(index,position,rotation){
    if(!hostMode(state.preset)||!playerBodies[index])throw Error("PlayerBody preview is not active");
    playerBodies[index].setTransform(position,rotation);
    playerBodies[index].follow(actors[index].root);
  }
  let clipCatalog=Object.freeze({motions:Object.freeze([]),aliases:Object.freeze([])}),previewTick=0;
  const previewSelections={A:"punch",B:"receive"};
  function setCombatClips(data){
    const clips=validateCombatClips(data,rig.names),fixture=selectInteractionPreview(clips);
    const descriptors=describeCombatCatalog(clips,data.aliases??{});
    combatClips=clips;interactionFixture=fixture;clipCatalog=descriptors;
    for(const a of actors)if(!Object.hasOwn(clips,previewSelections[a.name]))previewSelections[a.name]=a.name==="A"?"punch":"receive";
  }
  function previewDurationTicks(){
    if(!combatClips)return 0;
    return Math.max(1,...actors.map(a=>Math.ceil(combatClips[previewSelections[a.name]].duration*60-1e-8)));
  }
  function clipPreviewStatus(){
    const durationTicks=previewDurationTicks();
    return Object.freeze({available:!!combatClips,active:state.preset==="clips",durationTicks,tick:previewTick,
      motions:clipCatalog.motions,aliases:clipCatalog.aliases,
      actors:Object.freeze(combatClips?actors.map(a=>{
        const clip=combatClips[previewSelections[a.name]];
        return Object.freeze({actorId:a.name,id:previewSelections[a.name],source:clip.source,
          duration:clip.duration,seconds:Math.min(clip.duration,previewTick/60)});
      }):[])});
  }
  function samplePreviewActor(a){
    const clip=combatClips[previewSelections[a.name]];
    a.rig.resetOffsets();a.rig.apply(a.rig.rest);
    applyCombatRotations(a.rig,sampleCombatClip(B,clip,Math.min(clip.duration,previewTick/60)));
    a.hand="RightHand";a.ragdoll.syncHead();
  }
  function setActorPreviewClip(actorId,id){
    const a=actorById(actorId);
    if(state.preset!=="clips"||!combatClips||!a||typeof id!=="string"||!Object.hasOwn(combatClips,id))
      throw Error("Unknown or inactive source clip selection");
    // Selecting a clip never moves either host root or samples the other
    // actor. A shorter shared timeline clamps only the clock; the unchanged
    // actor was already at its last sample if the new end is earlier.
    previewSelections[actorId]=id;previewTick=Math.min(previewTick,previewDurationTicks());
    state.approach=previewTick/previewDurationTicks();
    samplePreviewActor(a);
    return clipPreviewStatus();
  }
  if(combatData)setCombatClips(combatData);
  const state={preset:"press",approach:0,height:1.13,offset:0,contact:true,stepContacts:0,pairEvents:0,lastImpulse:0,peakImpulse:0,lastPairs:[],recentContacts:[],lastPair:"",sparring:null,authored:null,interaction:null};
  const emittedInteractionCues=new Set();
  const hitWindows=createHostHitWindows({actorIds:actors.map(a=>a.name),windows:LAB_HIT_WINDOWS,
    activate:setPlayerHitboxActive,query:queryPlayerHitboxes,submit:onHit,
    lastAcceptedId:id=>actorById(id).hit.status().lastAcceptedId});
  function stepHitQuery(tick){
    if(!enabled||state.preset!=="hitquery")return null;
    return hitWindows.step(tick,w=>{
      // Optional equipped source glove provides the host query geometry.
      // Never use the cosmetic body's position as authoritative game state.
      const glove=gloves[actors.findIndex(a=>a.name===w.sourceActorId)].snapshot().find(s=>s.hand==="RightHand");
      if(glove)return {center:glove.sourceCenter,radius:glove.radius,directionWorld:[w.sourceActorId==="A"?1:-1,0,0],intensity:.65};
      const source=playerHitboxes.find(r=>r.actorId===w.sourceActorId).snapshot();
      const hand=source.shapes.find(s=>s.id==="rightHand");
      const center=hand.a.map((v,i)=>(v+hand.b[i])*.5);
      return {center,radius:hand.radius,directionWorld:[w.sourceActorId==="A"?1:-1,0,0],intensity:.65};
    });
  }
  function hitQueryStatus(){return hitWindows.status();}
  function pose(approach=state.approach,height=state.height,offset=state.offset){
    state.approach=clamp(approach,0,1);state.height=clamp(height,.9,1.35);state.offset=clamp(offset,-.25,.25);
    if(state.preset==="interaction"){
      if(!combatClips)throw Error("Combat preview clips not loaded");
      state.sparring=state.authored=state.movement=null;
      const frame=state.interaction=sampleInteractionPreview(state.approach*interactionFixture.durationTicks,interactionFixture);
      const guard=sampleCombatClip(B,combatClips.punch,0);
      for(const [index,a] of actors.entries()){
        const sample=frame.actors[index],position=B.Vector3.FromArray(sample.position);
        if(index)position.z+=state.offset;
        setPlayerBodyTransform(index,position,B.Quaternion.RotationAxis(B.Axis.Y,sample.yaw));
        a.rig.resetOffsets();a.rig.apply(a.rig.rest);
        const motion=sampleCombatClip(B,combatClips[sample.clip],sample.seconds);
        applyCombatRotations(a.rig,guard.map((g,i)=>B.Quaternion.Slerp(g,motion[i],sample.blend).normalize()));
        a.hand="RightHand";a.ragdoll.syncHead();
      }
      return;
    }
    state.interaction=null;state.movement=null;
    if(state.preset==="clips"){
      state.sparring=state.authored=null;
      const duration=previewDurationTicks();
      previewTick=Math.round(state.approach*duration);state.approach=previewTick/duration;
      for(const [i,a] of actors.entries()){
        // Fixed host staging; no imported translation/scale/root motion.
        setPlayerBodyTransform(i,new B.Vector3(i ? .85 : -.85,0,i?state.offset:0),
          B.Quaternion.RotationAxis(B.Axis.Y,i?-Math.PI/2:Math.PI/2));
        samplePreviewActor(a);
      }
      return;
    }
    if(state.preset==="playerbody"||state.preset==="onhit"||state.preset==="movement"){
      state.sparring=state.authored=null;
      ensurePlayerBodies();
      const f=state.approach,offset=state.offset;
      // Two independent scripted host transforms, owned by the demo.
      let transforms=[
        {position:new B.Vector3(-.72+.35*Math.sin(2*Math.PI*f),0,.12*Math.sin(2*Math.PI*f)),rotation:B.Quaternion.RotationAxis(B.Axis.Y,Math.PI/2+.24*Math.sin(2*Math.PI*f))},
        {position:new B.Vector3(.72-.22*Math.sin(2*Math.PI*f+.5),0,offset+.28*Math.sin(2*Math.PI*f+.5)),rotation:B.Quaternion.RotationAxis(B.Axis.Y,-Math.PI/2+.18*Math.cos(2*Math.PI*f))}
      ];
      if(state.preset==="movement"){
        const start=[[-1,0,0],[1,0,offset]],travel=1.6*Math.sin(Math.PI*f)**2;
        const requested=[[-1+travel,0,0],[1-travel,0,offset]];
        state.movement=resolvePlayerBodyMovementPair(start,requested);
        // Absolute samples are repeatable when scrubbing/resetting the lab.
        transforms=state.movement.positions.map((p,i)=>({
          position:B.Vector3.FromArray(p),rotation:B.Quaternion.RotationAxis(B.Axis.Y,i?-Math.PI/2:Math.PI/2)
        }));
      }
      for(const [i,a] of actors.entries()){
        setPlayerBodyTransform(i,transforms[i].position,transforms[i].rotation);
        a.rig.resetOffsets();
        a.rig.evaluate("Bind pose",0);
        if(combatClips){
          // Reuse a supplied authored guard pose as a source-only sample.
          applyCombatRotations(a.rig,sampleCombatClip(B,combatClips.punch,0));
        }
        a.ragdoll.syncHead();
      }
      return;
    }
    if(state.preset==="authored"||state.preset==="hitquery"){
      if(!combatClips)throw Error("Combat preview clips not loaded");
      state.sparring=null;
      const frame=state.authored=authoredFrame(state.approach);
      const guard=sampleCombatClip(B,combatClips.punch,0);
      // The demo host stages both roots independently; no imported root motion,
      // no game hit detection or hit timing decisions. The supplied clips
      // drive the source rotations; existing Havok bodies supply visual lag.
      for(const [index,a] of actors.entries()){
        const sign=index?1:-1;
        setPlayerBodyTransform(index,
          new B.Vector3(sign*(.54-.06*Math.max(frame.punchBlend,frame.receiveBlend)),0,index?state.offset:0),
          B.Quaternion.RotationAxis(B.Axis.Y,-sign*Math.PI/2));
        a.rig.resetOffsets();a.rig.apply(a.rig.rest);
        const isPunch=frame.actor===index,isReceive=state.preset==="authored"&&frame.actor>=0&&!isPunch;
        const motion=isPunch?sampleCombatClip(B,combatClips.punch,frame.punchTime):isReceive?sampleCombatClip(B,combatClips.receive,frame.receiveTime):guard;
        const weight=isPunch?frame.punchBlend:isReceive?frame.receiveBlend:0;
        applyCombatRotations(a.rig,guard.map((g,i)=>B.Quaternion.Slerp(g,motion[i],weight).normalize()));
        a.hand="RightHand";a.ragdoll.syncHead();
      }
      return;
    }
    state.authored=null;
    if(state.preset==="sparring"){
      const frame=state.sparring=sparringFrame(state.approach);
      // The scripted demo host controls roots; each actor still owns independent
      // source nodes and visual Havok bodies. Smooth in/out motion leaves room
      // for real peer contact response and recovery.
      const half=.46-.04*frame.extension;
      for(const [index,a] of actors.entries()){
        const sign=index?1:-1;
        a.root.position.set(sign*half,0,0);
        a.root.rotationQuaternion=B.Quaternion.RotationAxis(B.Axis.Y,-sign*Math.PI/2);
        const local=(x,y,z)=>B.Vector3.TransformCoordinates(new B.Vector3(x,y,z),a.root.computeWorldMatrix(true));
        a.rig.resetOffsets();
        for(const [hand,side] of [["LeftHand",1],["RightHand",-1]]){
          const t=frame.actor===index&&frame.hand===hand?frame.extension:0;
          const p=local(side*(.26-.18*t),.73+(state.height-.73)*t,.11+.45*t);
          if(index)p.z+=state.offset;
          a.rig.controls.get(hand).position.copyFrom(p);
          a.rig.controls.get(hand+"Pole").position.copyFrom(local(side*.55,.95+.07*t,-.10+.18*t));
          a.rig.weights[hand]=1;
        }
        // Keep existing readouts on the currently animated hand when active.
        a.hand=frame.actor===index?frame.hand:(index?"RightHand":"LeftHand");
        a.rig.evaluate("Bind pose",0);
        a.ragdoll.syncHead();
      }
      return;
    }
    state.sparring=null;
    const t=state.approach,torso=state.preset==="torso",sweep=state.preset==="sweep",half=.70-(torso?.28:sweep?.20:.23)*t;
    for(const [index,a] of actors.entries()){
      const sign=index?1:-1;
      a.root.position.set(sign*half,0,0);
      a.root.rotationQuaternion=B.Quaternion.RotationAxis(B.Axis.Y,-sign*Math.PI/2);
      const local=(x,y,z)=>B.Vector3.TransformCoordinates(new B.Vector3(x,y,z),a.root.computeWorldMatrix(true));
      a.hand=index?"RightHand":"LeftHand";
      const inHand=a.hand,freeHand=index?"LeftHand":"RightHand";
      a.rig.resetOffsets();
      const p=torso&&index?local(-sign*.26,.73,.11):
        sweep&&index?local(-sign*.20,state.height,.36):
        local(torso?.08:-sign*.20,.76+(state.height-.76)*t,.15+((torso?.56:sweep?.44:.47)-.15)*t);
      if(index)p.z+=state.offset;
      if(sweep&&!index)p.z+=-.30+.40*t;
      a.rig.controls.get(inHand).position.copyFrom(p);
      a.rig.controls.get(inHand+"Pole").position.copyFrom(local(-sign*.55,1.02,.08));
      a.rig.controls.get(freeHand).position.copyFrom(local(sign*.25,.73,.11));
      a.rig.controls.get(freeHand+"Pole").position.copyFrom(local(sign*.55,.95,-.10));
      a.rig.weights[inHand]=1;a.rig.weights[freeHand]=1;
      a.rig.evaluate("Bind pose",0);
      a.ragdoll.syncHead();
    }
  }
  function setPreset(preset){if(!["press","gloveClash","sweep","torso","sparring","authored","playerbody","movement","onhit","interaction","hitquery","clips"].includes(preset)||(["authored","interaction","hitquery","clips"].includes(preset))&&!combatClips)throw Error("Unknown contact preset");hitWindows.reset();if(!hostMode(preset))disposePlayerBodies();state.preset=preset;if(!persistentGloves)setGlovesEquipped(preset==="gloveClash");if(hostMode(preset))ensurePlayerBodies();for(const a of actors){a.ragdoll.neutralBlend=NEUTRAL_PROFILE.defaultBlend;a.ragdoll.blend=(["authored","interaction","hitquery","clips"].includes(preset))?.75:1;}reset();}
  pose();
  let observers=[],enabled=false;
  let clearanceEnabled=false,clearanceStrength=1,clearanceAmount=0,clearanceAxis=B.Axis.X.clone(),physicalHead=null,headPresentation=false;
  const headCenters=()=>actors.map(a=>headSphere(B,a,false).center);
  function setPhysicalHeadContact(on){
    if(Boolean(on)===Boolean(physicalHead))return;
    clearClearance();
    for(const a of actors)a.ragdoll.clearPhysicalHeadPresentation();
    if(on){if(!enabled)throw Error("Enable the lab before head contacts");const candidate=createPhysicalHeadContact(B,scene,headCenters(),compactHead?actors[0].ragdoll.visualShape("Head").radius:HEAD_CLEARANCE_PROFILE.radius);candidate.setContact(state.contact,headCenters());clearanceEnabled=false;physicalHead=candidate;}
    else{physicalHead?.dispose();physicalHead=null;}
  }
  function setHeadPresentation(on){
    headPresentation=Boolean(on);
    if(!headPresentation)for(const a of actors)a.ragdoll.clearPhysicalHeadPresentation();
    return headPresentation;
  }
  const setPhysicalHeadDebug=on=>physicalHead?.setDebug(Boolean(on));
  const physicalHeadStatus=()=>physicalHead?.status()??null;
  function clearClearance(){
    clearanceAmount=0;clearanceAxis.copyFrom(B.Axis.X);
    for(const a of actors){a.ragdoll.clearHeadClearance();a.ragdoll.syncHead();}
  }
  function setHeadClearance(on,strength=clearanceStrength){
    clearanceEnabled=Boolean(on);if(clearanceEnabled&&physicalHead){physicalHead.dispose();physicalHead=null;for(const a of actors)a.ragdoll.clearPhysicalHeadPresentation();}
    if(Number.isFinite(strength))clearanceStrength=clamp(strength,0,1);
    if(!clearanceEnabled&&!physicalHead)clearClearance();
  }
  function measureHeads(visual){
    const [a,b]=actors,ha=headSphere(B,a,visual),hb=headSphere(B,b,visual);
    return {...clearanceMeasure(B,a.root.position,b.root.position,ha.center,hb.center,clearanceAxis,compactHead?ha.radius:HEAD_CLEARANCE_PROFILE.radius),
      nativeOverlap:Math.max(0,ha.radius+hb.radius-B.Vector3.Distance(ha.center,hb.center))};
  }
  function updateClearance(){
    if((!clearanceEnabled&&!physicalHead)||!state.contact||!enabled){if(clearanceAmount>0)clearClearance();return;}
    const source=measureHeads(false);
    clearanceAxis.copyFrom(source.axis);
    clearanceAmount=approachClearance(clearanceAmount,(physicalHead?physicalHead.status().demand:source.demand)*clearanceStrength);
    actors.forEach((a,i)=>a.ragdoll.setHeadClearance(clearanceAmount,clearanceAxis.scale(i?1:-1)));
    // Keep skin and the animated proxy target in phase with the new envelope
    // before native stepping, including during paused/stepped lab transport.
    for(const a of actors)a.ragdoll.syncHead();
  }
  function headClearanceStatus(){
    const visual=measureHeads(true),source=measureHeads(false);
    return Object.freeze({enabled:clearanceEnabled,strength:clearanceStrength,amount:clearanceAmount,
      signedSeparation:visual.projection,estimatedDeficit:visual.deficit,nativeOverlap:visual.nativeOverlap,sourceDeficit:source.deficit,
      maxAddedHeadDegrees:clearanceAmount*HEAD_CLEARANCE_PROFILE.maxHeadDegrees});
  }
  function setVisualHitOptions(options={}){
    for(const a of actors)a.hit.setOptions(options);
    return getVisualHitOptions();
  }
  function getVisualHitOptions(){return actors[0].hit.getOptions();}
  function onHit(actorId,cue){
    if(!enabled||!hostMode(state.preset)||state.preset==="movement")return Object.freeze({ok:false,reason:"host-mode-inactive"});
    return actorById(actorId)?.hit.submit(cue)??Object.freeze({ok:false,reason:"unknown-actor"});
  }
  function sourceProfile(actorId){
    const index=actors.findIndex(a=>a.name===actorId);
    if(index<0)return null;
    if(state.preset==="clips")return combatClips[previewSelections[actorId]].source.replace(/\.fbx$/i,"");
    if(state.preset==="onhit"||state.preset==="playerbody"||state.preset==="movement")return combatClips?"Punching · Guard":"Bind pose";
    if(state.preset==="interaction"){
      const sample=state.interaction?.actors[index];return sample?.blend>0?(combatClips[sample.clip].source.replace(/\.fbx$/i,"")):"Punching · Guard";
    }
    if(state.preset==="authored"||state.preset==="hitquery"){
      const f=state.authored;
      if(f?.actor>=0&&f.actor===index&&f.punchBlend>0)return "Punching";
      if(state.preset==="authored"&&f?.actor>=0&&f.actor!==index&&f.receiveBlend>0)return "Receive";
      return "Punching · Guard";
    }
    return state.preset==="sparring"?"Prozedurales Sparring":"IK · Zielpose";
  }
  function emitInteractionCue(tick){
    if(!enabled||state.preset!=="interaction")return [];
    const output=[];
    for(const cue of interactionCuesAtTick(tick,interactionFixture)){
      if(emittedInteractionCues.has(cue.id))continue;
      const id=(actorById(cue.actor).hit.status().lastAcceptedId??-1)+1;
      const accepted=onHit(cue.actor,{id,region:cue.region,intensity:cue.intensity,directionWorld:cue.directionWorld});
      if(accepted.ok){emittedInteractionCues.add(cue.id);output.push({markerId:cue.id,actorId:cue.actor,cueId:id});}
    }
    return output;
  }
  function interactionStatus(){return {frame:state.interaction,cuesEmitted:emittedInteractionCues.size,cueCount:interactionFixture.cues.length,durationTicks:interactionFixture.durationTicks,title:interactionFixture.title,markers:interactionFixture.cues.map(c=>c.tick),expanded:interactionFixture!==INTERACTION_PREVIEW};}
  function takeVisualHit(actorId){return actorById(actorId)?.hit.take()??null;}
  function visualHitStatus(actorId){return actorById(actorId)?.hit.status()??null;}

  function enable({observers:automatic=true}={}){
    if(enabled)return;
    try{actors.forEach(a=>a.ragdoll.enable({observers:false}));}catch(e){actors.forEach(a=>a.ragdoll.disable());throw e;}
    enabled=true;
    const other=new Map(actors[1].ragdoll.items.map(i=>[i.body,i.key]));
    for(const item of actors[0].ragdoll.items){
      item.body.setCollisionCallbackEnabled(true);
      item.body.getCollisionObservable().add(ev=>{
        const otherBody=ev.collider===item.body?ev.collidedAgainst:ev.collider;
        if(!state.contact||!other.has(otherBody))return;
        state.stepContacts++;state.pairEvents++;
        const impulse=Math.abs(ev.impulse||0),otherKey=other.get(otherBody);
        gloveLog.record(actors[0].name,item.key,gloves[0],actors[1].name,otherKey,gloves[1],ev.point,ev.normal,impulse);
        state.lastImpulse=Math.max(state.lastImpulse,impulse);state.peakImpulse=Math.max(state.peakImpulse,impulse);
        const name=item.key+" / "+otherKey;state.lastPair=name;if(!state.lastPairs.includes(name))state.lastPairs.push(name);
        visualContacts.record({actorId:actors[0].name,segment:item.key},{actorId:actors[1].name,segment:otherKey},ev.point?.asArray(),ev.normal?.asArray(),impulse);
        // Keep the most recent real contact point per pair briefly visible.
        if(ev.point&&ev.point.asArray().every(Number.isFinite)){
          state.recentContacts=state.recentContacts.filter(c=>c.pair!==name);
          state.recentContacts.push({pair:name,point:ev.point.clone(),normal:ev.normal?.clone()||null,impulse,ttl:18});
          if(state.recentContacts.length>12)state.recentContacts.shift();
        }
      });
    }
    if(automatic)observers=[scene.onBeforePhysicsObservable.add(beforeStep),scene.onAfterPhysicsObservable.add(afterStep)];
  }
  function beforeStep(){
    if(hostMode(state.preset)){
      for(const body of playerBodies)body.holdTarget();
      followPlayerBodies();
      for(const actor of actors)actor.hit.consume();
    }
    gloveLog.beforeStep();
    visualContacts.beforeStep();
    physicalHead?.beforeStep(headCenters());
    updateClearance();
    state.stepContacts=0;state.lastPairs=[];state.lastImpulse=0;
    state.recentContacts=state.recentContacts.filter(c=>--c.ttl>0);
    for(const a of actors)a.ragdoll.beforeStep();
  }
  function afterStep(){
    const contacts=visualContacts.afterStep();
    if(contacts.length){
      const away=worldPosition(actors[0].rig.nodes.get("Hips")).subtract(worldPosition(actors[1].rig.nodes.get("Hips")));
      for(const c of contacts){
        const a=actorById(c.a.actorId),b=actorById(c.b.actorId);
        a.ragdoll.touchHand(c.a.segment);b.ragdoll.touchHand(c.b.segment);
        a.ragdoll.touchUpperBody(c.a.segment,away,c.impulse);
        b.ragdoll.touchUpperBody(c.b.segment,away.scale(-1),c.impulse);
      }
    }
    if(hostMode(state.preset))followPlayerBodies();physicalHead?.afterStep(headCenters());for(const a of actors)a.ragdoll.afterStep();
    if(headPresentation&&physicalHead&&state.contact){
      const overlap=measureHeads(true).nativeOverlap,centers=physicalHead.centers();
      actors.forEach((a,i)=>a.ragdoll.alignPhysicalHeadPresentation(centers[i],overlap));
    }
    for(const g of gloves)g.sync();}
  function clearContactStats(){state.stepContacts=0;state.pairEvents=0;state.lastPairs=[];state.lastImpulse=0;state.peakImpulse=0;state.recentContacts=[];state.lastPair="";}
  function setContact(on){
    state.contact=Boolean(on);clearContactStats();gloveLog.reset();visualContacts.reset();if(!state.contact){clearClearance();for(const a of actors)a.ragdoll.clearPhysicalHeadPresentation();}physicalHead?.setContact(state.contact,headCenters());
    for(const a of actors)a.ragdoll.setPeerContact(on);
  }
  function reset(){
    clearClearance();for(const a of actors)a.hit.reset();emittedInteractionCues.clear();
    hitWindows.reset();previewTick=0;for(const rig of playerHitboxes)rig.setActive(false);
    pose(0,state.height,state.offset);clearContactStats();visualContacts.reset();physicalHead?.reset(headCenters());
    for(const a of actors)a.ragdoll.reset();gloveLog.reset();for(const g of gloves)g.sync();
  }
  function setCompliance(value){for(const a of actors)a.ragdoll.contactCompliance=clamp(value,0,1);}
  function setTorsoResponse(value){
    const response=Number.isFinite(value)?clamp(value,0,1):0;
    for(const a of actors)a.ragdoll.torsoResponse=response;
  }
  function setReactionStyle(style){const validated=validateVisualReactionStyle(style);for(const a of actors)a.ragdoll.setReactionStyle(validated);return validated;}
  function setTrackingProfile(profile){const validated=validateTrackingProfile(profile);for(const a of actors)a.ragdoll.setTrackingProfile(validated);}
  function setTransitionSmoothing(on){for(const a of actors)a.ragdoll.setTransitionSmoothing(on);}
  function setTolerance(hand,foot){for(const a of actors){a.ragdoll.handSlack=clamp(hand,0,.1);a.ragdoll.footSlack=clamp(foot,0,.1);}}
  function setView(mode){
    for(const g of gloves)g.setView(mode);
    for(const a of actors){
      a.ragdoll.setSkinView(mode!=="target");
      for(const m of a.meshes)m.isVisible=mode!=="colliders";
    }
  }
  function dispose(){
    physicalHead?.dispose();physicalHead=null;clearClearance();for(const a of actors)a.hit.reset();emittedInteractionCues.clear();
    hitWindows.reset();if(observers.length){scene.onBeforePhysicsObservable.remove(observers[0]);scene.onAfterPhysicsObservable.remove(observers[1]);observers=[];}
    for(const g of gloves)g.dispose();glovesEquipped=false;gloveLog.reset();visualContacts.reset();for(const a of actors)a.ragdoll.dispose();disposePlayerBodies();enabled=false;
  }
  return {actors,state,pose,setPreset,setCombatClips,clipPreviewStatus,setActorPreviewClip,setPlayerBodyTransform,playerHitboxSnapshots,setPlayerHitboxActive,queryPlayerHitboxes,stepHitQuery,hitQueryStatus,onHit,emitInteractionCue,interactionStatus,takeVisualHit,visualHitStatus,sourceProfile,setVisualHitOptions,getVisualHitOptions,get playerBodies(){return [...playerBodies];},enable,beforeStep,afterStep,setContact,setTolerance,setReactionStyle,setTrackingProfile,setTransitionSmoothing,setCompliance,setTorsoResponse,setHeadClearance,headClearanceStatus,setPhysicalHeadContact,setHeadPresentation,setPhysicalHeadDebug,physicalHeadStatus,setGlovesEquipped,gloveStatus,visualContactStatus:visualContacts.status,setView,reset,dispose,
    playerBodySamples:()=>playerBodies.map((body,i)=>({body:body.snapshot().position,root:actors[i].root.position.clone(),target:worldPosition(actors[i].rig.nodes.get("Spine2")),visual:worldPosition(actors[i].ragdoll.visual.get("Spine2"))})),
    upperBodyContactStatus:()=>actors.map(a=>a.ragdoll.upperBodyContactStatus()),
    torsoSamples:()=>actors.map(a=>({angle:a.ragdoll.torsoAngle(),response:a.ragdoll.torsoAmount()})),
    wristSamples:()=>actors.map(a=>({target:worldPosition(a.rig.nodes.get(a.hand)),raw:a.ragdoll.rawEndpoint(a.hand),skin:worldPosition(a.ragdoll.visual.get(a.hand)),contact:a.ragdoll.handContact(a.hand)})),
    handGap:()=>B.Vector3.Distance(...actors.map(a=>worldPosition(a.ragdoll.visual.get(a.hand)))),
    rawHandGap:()=>B.Vector3.Distance(...actors.map(a=>a.ragdoll.rawEndpoint(a.hand)))};
}
