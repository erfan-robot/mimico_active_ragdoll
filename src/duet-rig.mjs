import {CharacterRig,CONTROL_NAMES,worldPosition,clamp} from "./rig.mjs";
import {ActiveVisualRagdoll,authorVisualRig,LAYERS,NEUTRAL_PROFILE,setWorldRotation} from "./active-ragdoll.mjs";
import {validateCombatClips,sampleCombatClip,applyCombatRotations} from "./combat-clips.mjs";
import {LabPlayerBody} from "./lab-player-body.mjs";
import {createVisualHitRouter} from "./visual-hit-cue.mjs";
import {createVisualImpulseGate} from "./visual-hit-impulse.mjs";
import {sampleRegionReaction,composeVisualReactionGoals,reactionEnvelope,HIT_REACTION_DURATION} from "./visual-hit-animation.mjs";
import {HEAD_CLEARANCE_PROFILE,headSphere,clearanceMeasure,approachClearance} from "./head-clearance.mjs";
import {INTERACTION_PREVIEW,selectInteractionPreview,sampleInteractionPreview,interactionCuesAtTick} from "./interaction-preview.mjs";

// Lab-only preview: real visual-layer contacts drive a bounded secondary
// torso target on the cosmetic Havok servo. No reference pose, root transform,
// collision mask or gameplay state is changed. The reusable actor can adopt
// this behavior after the preview has been reviewed.
class ExpressiveDuetRagdoll extends ActiveVisualRagdoll {
  constructor(...args){
    super(...args);
    this.torsoResponse=.85;
    this.torsoContact=0;
    this.torsoAway=this.B.Vector3.Zero();
    this.clearanceAmount=0;
    this.clearanceAway=this.B.Vector3.Zero();
    this.visualImpulseGate=createVisualImpulseGate();
    this.hitReaction=null;this.lastReaction=null;
  }
  clearHeadClearance(){this.clearanceAmount=0;this.clearanceAway.setAll(0);}
  setHeadClearance(amount,away){this.clearanceAmount=amount;this.clearanceAway.copyFrom(away);}
  clearanceRotation(degrees){
    if(this.clearanceAmount<=0||this.clearanceAway.lengthSquared()<1e-8)return this.B.Quaternion.Identity();
    const axis=this.B.Vector3.Cross(this.B.Axis.Y,this.clearanceAway).normalize();
    return this.B.Quaternion.RotationAxis(axis,degrees*Math.PI/180*this.clearanceAmount);
  }
  applyVisualHeadClearance(){
    if(!this.enabled||this.clearanceAmount<=0)return;
    const B=this.B,ref=this.rig.nodes.get("Head"),target=this.visual.get("Head");
    const p=B.Vector3.Zero(),q=B.Quaternion.Identity(),scale=B.Vector3.One();
    ref.computeWorldMatrix(true).decompose(scale,q,p);
    const goal=this.clearanceRotation(HEAD_CLEARANCE_PROFILE.maxHeadDegrees).multiply(q.normalize()).normalize();
    setWorldRotation(B,target,{p,q,scale},goal);target.computeWorldMatrix(true);
    // Only the visual head rotates; the neck stays connected/pinned and all
    // joint translations/scales remain the original authored data.
    for(const [key] of this.headEntries)this.visual.get(key).computeWorldMatrix(true);
  }
  afterStep(){super.afterStep();this.applyVisualHeadClearance();}
  syncHead(){super.syncHead();this.applyVisualHeadClearance();}
  clearTorsoContact(){
    this.torsoContact=0;
    this.torsoAway.setAll(0);
  }
  touchTorso(key,away,impulse){
    if(!this.peerContact||!this.enabled||!(key==="Spine2"||key==="Hips")||!Number.isFinite(impulse)||impulse<=0)return;
    const horizontal=new this.B.Vector3(away.x,0,away.z);
    if(!horizontal.asArray().every(Number.isFinite)||horizontal.lengthSquared()<1e-8)return;
    // Stylized animation envelope, not game damage or a real-world force model.
    // Max rather than sum: repeated callbacks cannot accumulate an unbounded effect.
    this.torsoContact=Math.max(this.torsoContact,clamp(.24+impulse*4,0,1));
    this.torsoAway.copyFrom(horizontal.normalize());
  }
  torsoAmount(){return this.torsoContact*clamp(this.torsoResponse,0,1);}
  beginVisualHit(cue,receiveClip,options){
    // One short active visual window. Additional accepted cues while it is
    // running are consumed/coalesced, not stacked as impulses or timers.
    if(this.hitReaction){
      this.hitReaction.coalescedCount++;
      this.hitReaction.lastCoalescedId=cue.id;
      return;
    }
    if(!this.enabled||cue.intensity<=0)return;
    const r={cue,receiveClip,options:{...options},elapsed:0,duration:HIT_REACTION_DURATION,coalescedCount:0,lastCoalescedId:null,impulseApplied:false};
    if(r.options.impulse)r.impulseApplied=this.applyVisualHitImpulse(cue).applied;
    this.hitReaction=r;this.lastReaction=null;
  }
  clearVisualReaction(){this.hitReaction=null;this.lastReaction=null;}
  reactionStatus(){
    const r=this.hitReaction||this.lastReaction;
    const active=this.hitReaction!==null,progress=active?Math.min(1,r.elapsed/r.duration):r?1:0;
    return Object.freeze({visualReactionActive:active,reactionPhase:active?(progress<.5?"reaction":"recovery"):"idle",
      progress,cueId:r?.cue.id??null,region:r?.cue.region??null,
      envelope:active?reactionEnvelope(r.elapsed,r.duration)*r.cue.intensity:0,
      animationSource:r?.options.animation&&r.receiveClip?"Receive":null,impulseApplied:r?.impulseApplied??false,coalescedCount:r?.coalescedCount??0,options:r?Object.freeze({...r.options}):null});
  }
  reactionSlack(){
    const r=this.hitReaction;
    return r?.options.slack?reactionEnvelope(r.elapsed,r.duration)*r.cue.intensity:0;
  }
  reactionAffectsEndpoint(key){
    const region=this.hitReaction?.cue.region;
    return region==="torso"||region==="head"?key.endsWith("Hand"):
      region==="leftArm"?key==="LeftHand":region==="rightArm"?key==="RightHand":
      region==="leftLeg"?key==="LeftFoot":region==="rightLeg"?key==="RightFoot":false;
  }
  endpointWeight(key){
    const baseline=super.endpointWeight(key);
    return this.reactionAffectsEndpoint(key)?baseline*(1-.65*this.reactionSlack()):baseline;
  }
  endpointSlack(key){
    const baseline=super.endpointSlack(key);
    return this.reactionAffectsEndpoint(key)?Math.min(.10,baseline+.045*this.reactionSlack()):baseline;
  }
  beforeStep(dt=1/60){
    if(this.hitReaction){
      const r=this.hitReaction;r.elapsed+=dt;
      if(r.elapsed>=r.duration){r.elapsed=r.duration;this.lastReaction=r;this.hitReaction=null;}
    }
    this.torsoContact*=Math.exp(-dt/.34);
    if(this.torsoContact<1e-4)this.clearTorsoContact();
    super.beforeStep(dt);
  }
  goalPoses(){
    const goals=super.goalPoses(),torso=goals.get("Spine2"),baseTorso=torso?.q.clone(),amount=this.torsoAmount();
    if(torso&&amount>0){
      const axis=this.B.Vector3.Cross(this.B.Axis.Y,this.torsoAway);
      if(axis.lengthSquared()>1e-8){
        // A maximum 25 degree offset to the existing cosmetic servo target.
        // Havok constraints and the normal damping/recovery still govern motion.
        const lean=this.B.Quaternion.RotationAxis(axis.normalize(),amount*25*Math.PI/180);
        goals.set("Spine2",{...torso,q:lean.multiply(torso.q).normalize()});
      }
    }
    const r=this.hitReaction;
    let output=goals;
    if(r?.options.animation&&r.receiveClip){
      const deltas=sampleRegionReaction(this.B,r.receiveClip,this.rig.names,r.cue,r.elapsed,r.duration);
      output=composeVisualReactionGoals(output,deltas);
    }
    // Relax the selected existing native proxy's target only for the envelope.
    // The persistent servo/profile and source pose are not changed.
    const slack=this.reactionSlack();
    if(r&&slack>0){
      const selected=output.get(r.cue.proxy),item=this.items.find(x=>x.key===r.cue.proxy);
      if(selected&&item?.link){
        output.set(r.cue.proxy,{...selected,q:this.B.Quaternion.Slerp(selected.q,item.node.rotationQuaternion,slack*.42).normalize()});
      }
    }
    if(this.clearanceAmount>0){
      const t=output.get("Spine2"),h=output.get("Head");
      if(t&&baseTorso){
        let q=this.clearanceRotation(HEAD_CLEARANCE_PROFILE.maxTorsoDegrees).multiply(t.q).normalize();
        // Keep the combined authored/contact/OnHit clearance target bounded
        // relative to the original servo target, even while effects overlap.
        const angle=2*Math.acos(clamp(Math.abs(this.B.Quaternion.Dot(baseTorso,q)),0,1))*180/Math.PI;
        if(angle>45)q=this.B.Quaternion.Slerp(baseTorso,q,45/angle).normalize();
        output.set("Spine2",{...t,q});
      }
      if(h)output.set("Head",{...h,q:this.clearanceRotation(HEAD_CLEARANCE_PROFILE.maxHeadDegrees).multiply(h.q).normalize()});
    }
    return output;
  }
  torsoAngle(){
    const q=n=>{const r=this.B.Quaternion.Identity();n.computeWorldMatrix(true).decompose(undefined,r,undefined);return r.normalize();};
    const ref=q(this.rig.nodes.get("Spine2")),visual=q(this.visual.get("Spine2"));
    return 2*Math.acos(clamp(Math.abs(this.B.Quaternion.Dot(ref,visual)),0,1))*180/Math.PI;
  }
  applyVisualHitImpulse(cue){return this.visualImpulseGate.apply(this,cue);}
  reset(){this.clearHeadClearance();this.clearTorsoContact();this.clearVisualReaction();this.visualImpulseGate.reset();super.reset();}
  setPeerContact(on){super.setPeerContact(on);if(!this.peerContact)this.clearTorsoContact();}
  disable(){this.clearHeadClearance();this.clearTorsoContact();this.clearVisualReaction();this.visualImpulseGate.reset();super.disable();}
}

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

// A second independent reference rig and two independently linked skins.
// Geometry and textures are shared; skeletons, transforms, IK and bodies aren't.
function cloneActor(B,scene,source,sourceMeshes,root){
  const copyLocal=(original,node)=>{
    node.position.copyFrom(original.position);node.scaling.copyFrom(original.scaling);
    node.rotationQuaternion=original.rotationQuaternion?.clone()||B.Quaternion.FromEulerVector(original.rotation);
    return node;
  };
  const copied=new Map();
  const cloneNode=n=>{
    if(copied.has(n))return copied.get(n);
    const c=copyLocal(n,new B.TransformNode("B_"+n.name,scene));copied.set(n,c);
    if(n.parent)c.parent=cloneNode(n.parent);
    return c;
  };
  const nodes=new Map([...source.nodes].map(([key,node])=>[key,cloneNode(node)]));
  const controls=new Map(CONTROL_NAMES.map(k=>[k,new B.TransformNode("B_CTRL_"+k,scene)]));
  const meshes=sourceMeshes.map(original=>{
    const mesh=original.clone("B_"+original.name,cloneNode(original.parent),true);
    mesh.skeleton=original.skeleton.clone("B_"+original.skeleton.name,"B_"+original.skeleton.id);
    for(const bone of mesh.skeleton.bones)bone.linkTransformNode(nodes.get(bone.name.replace(/^mixamorig/,"")));
    if(original.name==="body"){mesh.material=original.material.clone("Partner orange");mesh.material.albedoColor=B.Color3.FromHexString("#FFAD68");}
    mesh.isPickable=false;mesh.alwaysSelectAsActiveMesh=true;
    return mesh;
  });
  const rig=new CharacterRig(B,scene,{nodes,controls,clips:new Map()});
  return {rig,meshes,root:cloneNode(root)};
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

export function createDuet(B,scene,{combatData=null}={}){
  const rig=new CharacterRig(B,scene);
  const meshes=["body","face"].map(name=>scene.getMeshByName(name));
  const root=scene.getMeshByName("__root__");
  for(const mesh of meshes){
    mesh.isPickable=false;mesh.alwaysSelectAsActiveMesh=true;
    for(const bone of mesh.skeleton.bones)bone.linkTransformNode(rig.nodes.get(bone.name.replace(/^mixamorig/,"")));
  }
  rig.resetOffsets();rig.evaluate("Bind pose",0);
  for(const mesh of rig.controls.values())mesh.setEnabled(false);
  const actors=[{rig,meshes,root},cloneActor(B,scene,rig,meshes,root)];
  // Calibrate clone in original bind frame before moving roots.
  const authored=authorVisualRig(B,scene,actors[1].rig,{prefix:"B_"});
  for(const [index,actor] of actors.entries()){
    actor.name=index?"B":"A";actor.hand=index?"RightHand":"LeftHand";
    actor.ragdoll=new ExpressiveDuetRagdoll(B,scene,actor.rig,{
      ...(index?{...authored,ownFloor:false}:{}),
      skeletons:actor.meshes.map(m=>m.skeleton),
      visualLayer:index?LAYERS.VISUAL_PARTNER:LAYERS.VISUAL,
      peerLayer:index?LAYERS.VISUAL:LAYERS.VISUAL_PARTNER
    });
    actor.ragdoll.contactCompliance=.85;
  }
  const visualHitRouter=createVisualHitRouter(actors.map(a=>a.name));
  let playerBodies=[];
  const hostMode=preset=>preset==="playerbody"||preset==="authored"||preset==="onhit"||preset==="interaction";
  function ensurePlayerBodies(){
    if(playerBodies.length)return;
    if(!scene.getPhysicsEngine())throw Error("PlayerBody preview requires native physics");
    for(const a of actors)playerBodies.push(new LabPlayerBody(B,scene,a.name,a.root.position,a.root.rotationQuaternion));
  }
  function disposePlayerBodies(){for(const body of playerBodies)body.dispose();playerBodies=[];}
  function followPlayerBodies(){for(const [i,body] of playerBodies.entries())body.follow(actors[i].root);}
  function setPlayerBodyTransform(index,position,rotation){
    if(!hostMode(state.preset)||!playerBodies[index])throw Error("PlayerBody preview is not active");
    playerBodies[index].setTransform(position,rotation);
    playerBodies[index].follow(actors[index].root);
  }
  let combatClips=null,interactionFixture=INTERACTION_PREVIEW;
  function setCombatClips(data){
    const clips=validateCombatClips(data,rig.names),fixture=selectInteractionPreview(clips);
    combatClips=clips;interactionFixture=fixture;
  }
  if(combatData)setCombatClips(combatData);
  const state={preset:"press",approach:0,height:1.13,offset:0,contact:true,stepContacts:0,pairEvents:0,lastImpulse:0,peakImpulse:0,lastPairs:[],recentContacts:[],lastPair:"",sparring:null,authored:null,interaction:null};
  const emittedInteractionCues=new Set();
  function pose(approach=state.approach,height=state.height,offset=state.offset){
    state.approach=clamp(approach,0,1);state.height=clamp(height,.9,1.35);state.offset=clamp(offset,-.25,.25);
    if(state.preset==="interaction"){
      if(!combatClips)throw Error("Combat preview clips not loaded");
      state.sparring=state.authored=null;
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
    state.interaction=null;
    if(state.preset==="playerbody"||state.preset==="onhit"){
      state.sparring=state.authored=null;
      ensurePlayerBodies();
      const f=state.approach,offset=state.offset;
      // Two independent scripted host transforms, owned by the demo.
      const transforms=[
        {position:new B.Vector3(-.72+.35*Math.sin(2*Math.PI*f),0,.12*Math.sin(2*Math.PI*f)),rotation:B.Quaternion.RotationAxis(B.Axis.Y,Math.PI/2+.24*Math.sin(2*Math.PI*f))},
        {position:new B.Vector3(.72-.22*Math.sin(2*Math.PI*f+.5),0,offset+.28*Math.sin(2*Math.PI*f+.5)),rotation:B.Quaternion.RotationAxis(B.Axis.Y,-Math.PI/2+.18*Math.cos(2*Math.PI*f))}
      ];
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
    if(state.preset==="authored"){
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
        const isPunch=frame.actor===index,isReceive=frame.actor>=0&&!isPunch;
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
  function setPreset(preset){if(!["press","sweep","torso","sparring","authored","playerbody","onhit","interaction"].includes(preset)||(preset==="authored"||preset==="interaction")&&!combatClips)throw Error("Unknown contact preset");if(!hostMode(preset))disposePlayerBodies();state.preset=preset;if(hostMode(preset))ensurePlayerBodies();for(const a of actors){a.ragdoll.neutralBlend=NEUTRAL_PROFILE.defaultBlend;a.ragdoll.blend=(preset==="authored"||preset==="interaction")?.75:1;}reset();}
  pose();
  let observers=[],enabled=false;
  let clearanceEnabled=false,clearanceStrength=1,clearanceAmount=0,clearanceAxis=B.Axis.X.clone();
  function clearClearance(){
    clearanceAmount=0;clearanceAxis.copyFrom(B.Axis.X);
    for(const a of actors){a.ragdoll.clearHeadClearance();a.ragdoll.syncHead();}
  }
  function setHeadClearance(on,strength=clearanceStrength){
    clearanceEnabled=Boolean(on);
    if(Number.isFinite(strength))clearanceStrength=clamp(strength,0,1);
    if(!clearanceEnabled)clearClearance();
  }
  function measureHeads(visual){
    const [a,b]=actors,ha=headSphere(B,a,visual),hb=headSphere(B,b,visual);
    return {...clearanceMeasure(B,a.root.position,b.root.position,ha.center,hb.center,clearanceAxis),
      nativeOverlap:Math.max(0,ha.radius+hb.radius-B.Vector3.Distance(ha.center,hb.center))};
  }
  function updateClearance(){
    if(!clearanceEnabled||!state.contact||!enabled){if(clearanceAmount>0)clearClearance();return;}
    const source=measureHeads(false);
    clearanceAxis.copyFrom(source.axis);
    clearanceAmount=approachClearance(clearanceAmount,source.demand*clearanceStrength);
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
  const visualHitOptions={animation:true,impulse:true,slack:true};
  function setVisualHitOptions(options={}){
    for(const k of Object.keys(visualHitOptions))if(typeof options[k]==="boolean")visualHitOptions[k]=options[k];
    return {...visualHitOptions};
  }
  function getVisualHitOptions(){return {...visualHitOptions};}

  // Host-provided visual cues are separate from physical peer callbacks.
  // This ticket routes only; animation/impulse/recovery will consume the cue
  // at a later fixed-step stage, never inside a Havok collision callback.
  function onHit(actorId,cue){
    if(!enabled||!hostMode(state.preset))return Object.freeze({ok:false,reason:"host-mode-inactive"});
    return visualHitRouter.submit(actorId,cue);
  }
  function sourceProfile(actorId){
    const index=actors.findIndex(a=>a.name===actorId);
    if(index<0)return null;
    if(state.preset==="onhit"||state.preset==="playerbody")return combatClips?"Punching · Guard":"Bind pose";
    if(state.preset==="interaction"){
      const sample=state.interaction?.actors[index];return sample?.blend>0?(combatClips[sample.clip].source.replace(/\.fbx$/i,"")):"Punching · Guard";
    }
    if(state.preset==="authored"){
      const f=state.authored;
      if(f?.actor>=0&&f.actor===index&&f.punchBlend>0)return "Punching";
      if(f?.actor>=0&&f.actor!==index&&f.receiveBlend>0)return "Receive";
      return "Punching · Guard";
    }
    return state.preset==="sparring"?"Prozedurales Sparring":"IK · Zielpose";
  }
  function emitInteractionCue(tick){
    if(!enabled||state.preset!=="interaction")return [];
    const output=[];
    for(const cue of interactionCuesAtTick(tick,interactionFixture)){
      if(emittedInteractionCues.has(cue.id))continue;
      const id=(visualHitRouter.status(cue.actor).lastAcceptedId??-1)+1;
      const accepted=onHit(cue.actor,{id,region:cue.region,intensity:cue.intensity,directionWorld:cue.directionWorld});
      if(accepted.ok){emittedInteractionCues.add(cue.id);output.push({markerId:cue.id,actorId:cue.actor,cueId:id});}
    }
    return output;
  }
  function interactionStatus(){return {frame:state.interaction,cuesEmitted:emittedInteractionCues.size,cueCount:interactionFixture.cues.length,durationTicks:interactionFixture.durationTicks,title:interactionFixture.title,markers:interactionFixture.cues.map(c=>c.tick),expanded:interactionFixture!==INTERACTION_PREVIEW};}
  function takeVisualHit(actorId){return visualHitRouter.take(actorId);}
  function visualHitStatus(actorId){
    const routed=visualHitRouter.status(actorId),actor=actors.find(a=>a.name===actorId);
    return routed&&actor?Object.freeze({...routed,...actor.ragdoll.reactionStatus()}):null;
  }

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
        state.lastImpulse=Math.max(state.lastImpulse,impulse);state.peakImpulse=Math.max(state.peakImpulse,impulse);
        const name=item.key+" / "+otherKey;state.lastPair=name;if(!state.lastPairs.includes(name))state.lastPairs.push(name);
        actors[0].ragdoll.touchHand(item.key);actors[1].ragdoll.touchHand(otherKey);
        const away=worldPosition(actors[0].rig.nodes.get("Hips")).subtract(worldPosition(actors[1].rig.nodes.get("Hips")));
        actors[0].ragdoll.touchTorso(item.key,away,impulse);
        actors[1].ragdoll.touchTorso(otherKey,away.scale(-1),impulse);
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
      for(const actor of actors){
        // Wait until the native reset/teleport step has completed. Accepted
        // cues remain pending instead of injecting into bodies mid-reset.
        if(actor.ragdoll.needsReset)continue;
        const cue=visualHitRouter.take(actor.name);
        if(cue)actor.ragdoll.beginVisualHit(cue,combatClips?.receive||null,visualHitOptions);
      }
    }
    updateClearance();
    state.stepContacts=0;state.lastPairs=[];state.lastImpulse=0;
    state.recentContacts=state.recentContacts.filter(c=>--c.ttl>0);
    for(const a of actors)a.ragdoll.beforeStep();
  }
  function afterStep(){if(hostMode(state.preset))followPlayerBodies();for(const a of actors)a.ragdoll.afterStep();}
  function clearContactStats(){state.stepContacts=0;state.pairEvents=0;state.lastPairs=[];state.lastImpulse=0;state.peakImpulse=0;state.recentContacts=[];state.lastPair="";}
  function setContact(on){
    state.contact=Boolean(on);clearContactStats();if(!state.contact)clearClearance();
    for(const a of actors)a.ragdoll.setPeerContact(on);
  }
  function reset(){
    clearClearance();visualHitRouter.reset();emittedInteractionCues.clear();
    pose(0,state.height,state.offset);clearContactStats();
    for(const a of actors)a.ragdoll.reset();
  }
  function setCompliance(value){for(const a of actors)a.ragdoll.contactCompliance=clamp(value,0,1);}
  function setTorsoResponse(value){
    const response=Number.isFinite(value)?clamp(value,0,1):0;
    for(const a of actors)a.ragdoll.torsoResponse=response;
  }
  function setTolerance(hand,foot){for(const a of actors){a.ragdoll.handSlack=clamp(hand,0,.1);a.ragdoll.footSlack=clamp(foot,0,.1);}}
  function setView(mode){
    for(const a of actors){
      for(const link of a.ragdoll.skinLinks){const n=mode==="target"?link.original:a.ragdoll.visual.get(link.key);if(link.bone.getTransformNode()!==n)link.bone.linkTransformNode(n);}
      for(const m of a.meshes)m.isVisible=mode!=="colliders";
    }
  }
  function dispose(){
    clearClearance();visualHitRouter.reset();emittedInteractionCues.clear();
    if(observers.length){scene.onBeforePhysicsObservable.remove(observers[0]);scene.onAfterPhysicsObservable.remove(observers[1]);observers=[];}
    for(const a of actors)a.ragdoll.dispose();disposePlayerBodies();enabled=false;
  }
  return {actors,state,pose,setPreset,setCombatClips,setPlayerBodyTransform,onHit,emitInteractionCue,interactionStatus,takeVisualHit,visualHitStatus,sourceProfile,setVisualHitOptions,getVisualHitOptions,get playerBodies(){return [...playerBodies];},enable,beforeStep,afterStep,setContact,setTolerance,setCompliance,setTorsoResponse,setHeadClearance,headClearanceStatus,setView,reset,dispose,
    playerBodySamples:()=>playerBodies.map((body,i)=>({body:body.snapshot().position,root:actors[i].root.position.clone(),target:worldPosition(actors[i].rig.nodes.get("Spine2")),visual:worldPosition(actors[i].ragdoll.visual.get("Spine2"))})),
    torsoSamples:()=>actors.map(a=>({angle:a.ragdoll.torsoAngle(),response:a.ragdoll.torsoAmount()})),
    wristSamples:()=>actors.map(a=>({target:worldPosition(a.rig.nodes.get(a.hand)),raw:a.ragdoll.rawEndpoint(a.hand),skin:worldPosition(a.ragdoll.visual.get(a.hand)),contact:a.ragdoll.handContact(a.hand)})),
    handGap:()=>B.Vector3.Distance(...actors.map(a=>worldPosition(a.ragdoll.visual.get(a.hand)))),
    rawHandGap:()=>B.Vector3.Distance(...actors.map(a=>a.ragdoll.rawEndpoint(a.hand)))};
}
