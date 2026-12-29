import {clamp,jointRotation,shortestArc} from "./rig-math.mjs";
import type {ActorJointName,LimbName} from "./rig-profile.mjs";
import type {Scene,TransformNode,Vector3,Quaternion} from "babylonjs";
import type {NativeVisualEngine} from "./visual-native-resources.mjs";
import type {RotationClip} from "./rotation-catalog.mjs";
import {ActiveVisualRagdoll,type NativeSourceRig,type NativeVisualOptions} from "./active-visual-ragdoll.mjs";
import {pose,setWorldRotation} from "./visual-geometry.mjs";
import {createVisualImpulseGate,type VisualImpulseGate} from "./visual-hit-impulse.mjs";
import {sampleRegionReaction,composeVisualReactionGoals,reactionEnvelope,HIT_REACTION_DURATION} from "./visual-hit-animation.mjs";
import {HEAD_CLEARANCE_PROFILE} from "./head-clearance-profile.mjs";
import {createVisualHitRouter,type ValidatedVisualHitCue,type VisualHitRegion,type VisualHitContact,type VisualHitSubmission,type VisualHitStatus} from "./visual-hit-cue.mjs";

export type ExpressiveSourceRig = NativeSourceRig & { readonly names: readonly ActorJointName[] };
export interface VisualReactionOptions {animation:boolean;impulse:boolean;slack:boolean;}
export const VISUAL_REACTION_STYLES=Object.freeze({
  grounded:Object.freeze({elbowSweepDegrees:0}),
  playful:Object.freeze({elbowSweepDegrees:45})
} as const);
export type VisualReactionStyle=keyof typeof VISUAL_REACTION_STYLES;
export function validateVisualReactionStyle(style:unknown):VisualReactionStyle{
  if(style!=="grounded"&&style!=="playful")throw Error("Unknown visual reaction style");
  return style;
}
interface ActiveReaction {
  cue:ValidatedVisualHitCue;receiveClip:RotationClip|null;options:VisualReactionOptions;
  elapsed:number;duration:number;coalescedCount:number;lastCoalescedId:number|null;impulseApplied:boolean;
}
export interface VisualReactionStatus {
  readonly visualReactionActive:boolean;readonly reactionPhase:"reaction"|"recovery"|"idle";
  readonly progress:number;readonly cueId:number|null;readonly region:VisualHitRegion|null;
  readonly contact:VisualHitContact|null;readonly envelope:number;readonly animationSource:"Receive"|null;
  readonly impulseApplied:boolean;readonly coalescedCount:number;readonly options:Readonly<VisualReactionOptions>|null;
}
export type ActorHitStatus=Omit<VisualHitStatus,"visualReactionActive">&VisualReactionStatus;
export type ActorHitSubmission=VisualHitSubmission|Readonly<{ok:false;reason:"host-mode-inactive"}>;
const shoulderKeys=["LeftArm","RightArm"] as const;
type ShoulderKey=typeof shoulderKeys[number];
interface ContactShoulder {amount:number;away:Vector3;}
const optionKeys=["animation","impulse","slack"] as const;
function requiredNode(nodes:ReadonlyMap<ActorJointName,TransformNode>,key:ActorJointName):TransformNode{
  const node=nodes.get(key);
  if(!node)throw Error("Missing visual rig entry: "+key);
  return node;
}

// Shared actor-only visual response. No gameplay hit detection, host body
// authority, scene stepping or lab UI. The host chooses explicit cues.
export class ExpressiveVisualRagdoll extends ActiveVisualRagdoll {
  declare rig:ExpressiveSourceRig;
  declare torsoResponse:number;
  declare torsoContact:number;
  declare torsoAway:Vector3;
  declare shoulderContacts:Record<ShoulderKey,ContactShoulder>;
  declare clearanceAmount:number;
  declare clearanceAway:Vector3;
  declare visualImpulseGate:VisualImpulseGate;
  declare hitReaction:ActiveReaction|null;
  declare lastReaction:ActiveReaction|null;
  private reactionStyle:VisualReactionStyle="grounded";
  private reactionStyleBlend=0;
  private headPresentationDelta:Quaternion;
  constructor(B:NativeVisualEngine,scene:Scene,rig:ExpressiveSourceRig,options:NativeVisualOptions={}){
    super(B,scene,rig,options);
    this.headPresentationDelta=this.B.Quaternion.Identity();
    this.torsoResponse=.85;
    this.torsoContact=0;
    this.torsoAway=this.B.Vector3.Zero();
    this.shoulderContacts={LeftArm:{amount:0,away:this.B.Vector3.Zero()},RightArm:{amount:0,away:this.B.Vector3.Zero()}};
    this.clearanceAmount=0;
    this.clearanceAway=this.B.Vector3.Zero();
    this.visualImpulseGate=createVisualImpulseGate();
    this.hitReaction=null;this.lastReaction=null;
  }
  clearHeadClearance(){this.clearanceAmount=0;this.clearanceAway.setAll(0);}
  setHeadClearance(amount:number,away:Vector3){this.clearanceAmount=amount;this.clearanceAway.copyFrom(away);}
  clearanceRotation(degrees:number){
    if(this.clearanceAmount<=0||this.clearanceAway.lengthSquared()<1e-8)return this.B.Quaternion.Identity();
    const axis=this.B.Vector3.Cross(this.B.Axis.Y,this.clearanceAway).normalize();
    return this.B.Quaternion.RotationAxis(axis,degrees*Math.PI/180*this.clearanceAmount);
  }
  applyVisualHeadClearance(){
    if(!this.enabled||this.clearanceAmount<=0)return;
    const B=this.B,ref=requiredNode(this.rig.nodes,"Head"),target=requiredNode(this.visual,"Head");
    const p=B.Vector3.Zero(),q=B.Quaternion.Identity(),scale=B.Vector3.One();
    ref.computeWorldMatrix(true).decompose(scale,q,p);
    const goal=this.clearanceRotation(HEAD_CLEARANCE_PROFILE.maxHeadDegrees).multiply(q.normalize()).normalize();
    setWorldRotation(B,target,{p,q,scale},goal);target.computeWorldMatrix(true);
    // Only the visual head rotates; the neck stays connected/pinned and all
    // joint translations/scales remain the original authored data.
    for(const [key] of this.headEntries)requiredNode(this.visual,key).computeWorldMatrix(true);
  }
  clearPhysicalHeadPresentation(){
    this.headPresentationDelta.copyFrom(this.B.Quaternion.Identity());
    this.syncHead();
  }
  // Optional render-only alignment toward the separate native cosmetic head
  // sphere. Apply after the ordinary visual pose; never alter a native target,
  // source pose, parent transform, local position or bone length.
  alignPhysicalHeadPresentation(center:Vector3,overlap:number,dt=1/60){
    if(!this.enabled||!center.asArray().every(Number.isFinite)||!Number.isFinite(overlap)||!Number.isFinite(dt)||dt<=0)return;
    const B=this.B,target=requiredNode(this.visual,"Head"),ref=requiredNode(this.rig.nodes,"Head");
    const shape=this.visualShape("Head");if(shape.kind!=="sphere")return;
    const current=pose(B,target),src=pose(B,ref);
    const from=B.Vector3.Zero();B.Vector3.FromArray(shape.center).rotateByQuaternionToRef(current.q,from);
    const to=center.subtract(current.p);
    const limit=60,angle=(q:Quaternion)=>2*Math.acos(clamp(Math.abs(B.Quaternion.Dot(src.q,q)),0,1))*180/Math.PI;
    const bounded=(q:Quaternion)=>{const a=angle(q);return a>limit?B.Quaternion.Slerp(src.q,q,limit/a).normalize():q;};
    let delta=B.Quaternion.Identity();
    if(overlap>.0001&&from.lengthSquared()>1e-8&&to.lengthSquared()>1e-8){
      const ideal=bounded(shortestArc(B,from,to).multiply(current.q).normalize());
      delta=ideal.multiply(current.q.conjugate()).normalize();
    }
    this.headPresentationDelta.copyFrom(B.Quaternion.Slerp(this.headPresentationDelta,delta,1-Math.exp(-dt/.067)).normalize());
    const goal=bounded(this.headPresentationDelta.multiply(current.q).normalize());
    setWorldRotation(B,target,src,goal);target.computeWorldMatrix(true);
    for(const [key] of this.headEntries)requiredNode(this.visual,key).computeWorldMatrix(true);
    this.syncSkinAppearance();
  }
  setReactionStyle(style:VisualReactionStyle):VisualReactionStyle{
    this.reactionStyle=validateVisualReactionStyle(style);return this.reactionStyle;
  }
  getReactionStyle():VisualReactionStyle{return this.reactionStyle;}
  protected override visualElbowPole(key:LimbName,root:Vector3,desired:Vector3,pole:Vector3):Vector3{
    if(this.reactionStyleBlend===0||!key.endsWith("Hand"))return pole;
    const side=key==="LeftHand"?"LeftArm":"RightArm";
    const amount=Math.max(this.shoulderAmount(side),this.reactionAffectsEndpoint(key)?this.reactionSlack():0);
    const axis=desired.subtract(root);
    if(amount<=0||axis.lengthSquared()<1e-8)return pole;
    // Rotate the bend plane around the SAME desired wrist axis, not the
    // endpoint or any native body. Mirror the side, keep fixed limb lengths.
    const radians=VISUAL_REACTION_STYLES.playful.elbowSweepDegrees*Math.PI/180*this.reactionStyleBlend*clamp(amount,0,1)*(side==="LeftArm"?1:-1);
    const rotation=this.B.Quaternion.RotationAxis(axis.normalize(),radians);
    const rotated=this.B.Vector3.Zero();
    pole.subtract(root).rotateByQuaternionToRef(rotation,rotated);
    return root.add(rotated);
  }
  override afterStep(){super.afterStep();this.applyVisualHeadClearance();this.syncSkinAppearance();}
  override syncHead(){super.syncHead();this.applyVisualHeadClearance();this.syncSkinAppearance();}
  clearTorsoContact(){
    this.torsoContact=0;
    this.torsoAway.setAll(0);
    for(const key of shoulderKeys){this.shoulderContacts[key].amount=0;this.shoulderContacts[key].away.setAll(0);}
  }
  touchTorso(key:string,away:Pick<Vector3,"x"|"z">,impulse:number){
    if(!this.peerContact||!this.enabled||!(key==="Spine2"||key==="Hips")||!Number.isFinite(impulse)||impulse<=0)return;
    const horizontal=new this.B.Vector3(away.x,0,away.z);
    if(!horizontal.asArray().every(Number.isFinite)||horizontal.lengthSquared()<1e-8)return;
    // Stylized animation envelope, not game damage or a real-world force model.
    // Max rather than sum: repeated callbacks cannot accumulate an unbounded effect.
    this.torsoContact=Math.max(this.torsoContact,clamp(.24+impulse*4,0,1));
    this.torsoAway.copyFrom(horizontal.normalize());
  }
  // Route the existing coalesced cosmetic peer observation to torso or the
  // contacted arm's shoulder. Never forward a game hit or add native bodies.
  touchUpperBody(key:string,away:Pick<Vector3,"x"|"z">,impulse:number){
    this.touchTorso(key,away,impulse);
    if(!this.peerContact||!this.enabled||!Number.isFinite(impulse)||impulse<=0)return;
    const side=key.startsWith("Left")?"Left":key.startsWith("Right")?"Right":null;
    if(!side||!["Arm","ForeArm","Hand"].includes(key.slice(side.length)))return;
    const horizontal=new this.B.Vector3(away.x,0,away.z);
    if(!horizontal.asArray().every(Number.isFinite)||horizontal.lengthSquared()<1e-8)return;
    const contact=this.shoulderContacts[`${side}Arm`],amount=clamp(.20+impulse*4,0,1);
    // Strongest recent observation wins, no callback-count accumulation.
    if(amount>=contact.amount){contact.amount=amount;contact.away.copyFrom(horizontal.normalize());}
  }
  shoulderAmount(key:ShoulderKey){return this.shoulderContacts[key].amount*clamp(this.torsoResponse,0,1);}
  upperBodyContactStatus(){
    return Object.freeze({torso:this.torsoAmount(),leftShoulder:this.shoulderAmount("LeftArm"),rightShoulder:this.shoulderAmount("RightArm")});
  }
  torsoAmount(){return this.torsoContact*clamp(this.torsoResponse,0,1);}
  beginVisualHit(cue:ValidatedVisualHitCue,receiveClip:RotationClip|null,options:VisualReactionOptions){
    // One short active visual window. Additional accepted cues while it is
    // running are consumed/coalesced, not stacked as impulses or timers.
    if(this.hitReaction){
      this.hitReaction.coalescedCount++;
      this.hitReaction.lastCoalescedId=cue.id;
      return;
    }
    if(!this.enabled||cue.intensity<=0)return;
    const r:ActiveReaction={cue,receiveClip,options:{...options},elapsed:0,duration:HIT_REACTION_DURATION,coalescedCount:0,lastCoalescedId:null,impulseApplied:false};
    if(r.options.impulse)r.impulseApplied=this.applyVisualHitImpulse(cue).applied;
    this.hitReaction=r;this.lastReaction=null;
  }
  clearVisualReaction(){this.hitReaction=null;this.lastReaction=null;}
  reactionStatus():VisualReactionStatus{
    const current=this.hitReaction,r=current||this.lastReaction;
    const active=current!==null,progress=current?Math.min(1,current.elapsed/current.duration):r?1:0;
    return Object.freeze({visualReactionActive:active,reactionPhase:active?(progress<.5?"reaction":"recovery"):"idle",
      progress,cueId:r?.cue.id??null,region:r?.cue.region??null,
      contact:r?.cue.contact??null,
      envelope:current?reactionEnvelope(current.elapsed,current.duration)*current.cue.intensity:0,
      animationSource:r?.options.animation&&r.receiveClip?"Receive":null,impulseApplied:r?.impulseApplied??false,coalescedCount:r?.coalescedCount??0,options:r?Object.freeze({...r.options}):null});
  }
  reactionSlack(){
    const r=this.hitReaction;
    return r?.options.slack?reactionEnvelope(r.elapsed,r.duration)*r.cue.intensity:0;
  }
  reactionAffectsEndpoint(key:LimbName){
    const region=this.hitReaction?.cue.region;
    return region==="torso"||region==="head"?key.endsWith("Hand"):
      region==="leftArm"?key==="LeftHand":region==="rightArm"?key==="RightHand":
      region==="leftLeg"?key==="LeftFoot":region==="rightLeg"?key==="RightFoot":false;
  }
  override endpointWeight(key:LimbName){
    const baseline=super.endpointWeight(key);
    return this.reactionAffectsEndpoint(key)?baseline*(1-.65*this.reactionSlack()):baseline;
  }
  override endpointSlack(key:LimbName){
    const baseline=super.endpointSlack(key);
    return this.reactionAffectsEndpoint(key)?Math.min(.10,baseline+.045*this.reactionSlack()):baseline;
  }
  override beforeStep(dt=1/60){
    // Style switching is presentation-only and bounded over fixed ticks; no
    // mid-contact pose snap when the host changes the chosen profile.
    const styleTarget=this.reactionStyle==="playful"?1:0;
    this.reactionStyleBlend+=clamp(styleTarget-this.reactionStyleBlend,-dt*8,dt*8);
    if(this.hitReaction){
      const r=this.hitReaction;r.elapsed+=dt;
      if(r.elapsed>=r.duration){r.elapsed=r.duration;this.lastReaction=r;this.hitReaction=null;}
    }
    this.torsoContact*=Math.exp(-dt/.34);
    if(this.torsoContact<1e-4){this.torsoContact=0;this.torsoAway.setAll(0);}
    for(const key of shoulderKeys){
      const contact=this.shoulderContacts[key];contact.amount*=Math.exp(-dt/.28);
      if(contact.amount<1e-4){contact.amount=0;contact.away.setAll(0);}
    }
    super.beforeStep(dt);
  }
  override goalPoses(){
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
    for(const key of shoulderKeys){
      const target=goals.get(key),contact=this.shoulderContacts[key],strength=this.shoulderAmount(key);
      if(!target||strength<=0)continue;
      const axis=this.B.Vector3.Cross(this.B.Axis.Y,contact.away);
      if(axis.lengthSquared()>1e-8){
        // Bounded 22-degree cosmetic shoulder target. The regular Havok
        // joint constraints and angular servo retain sole native ownership.
        const lean=this.B.Quaternion.RotationAxis(axis.normalize(),strength*22*Math.PI/180);
        goals.set(key,{...target,q:lean.multiply(target.q).normalize()});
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
        output.set(r.cue.proxy,{...selected,q:this.B.Quaternion.Slerp(selected.q,jointRotation(item.node),slack*.42).normalize()});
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
    const q=(n:TransformNode)=>{const r=this.B.Quaternion.Identity();n.computeWorldMatrix(true).decompose(undefined,r,undefined);return r.normalize();};
    const ref=q(requiredNode(this.rig.nodes,"Spine2")),visual=q(requiredNode(this.visual,"Spine2"));
    return 2*Math.acos(clamp(Math.abs(this.B.Quaternion.Dot(ref,visual)),0,1))*180/Math.PI;
  }
  applyVisualHitImpulse(cue:unknown){return this.visualImpulseGate.apply(this,cue);}
  override reset(){this.headPresentationDelta.copyFrom(this.B.Quaternion.Identity());this.reactionStyleBlend=this.reactionStyle==="playful"?1:0;this.clearHeadClearance();this.clearTorsoContact();this.clearVisualReaction();this.visualImpulseGate.reset();super.reset();}
  override setPeerContact(on:boolean){super.setPeerContact(on);if(!this.peerContact)this.clearTorsoContact();}
  override disable(){this.headPresentationDelta.copyFrom(this.B.Quaternion.Identity());this.clearHeadClearance();this.clearTorsoContact();this.clearVisualReaction();this.visualImpulseGate.reset();super.disable();}
}

// One bounded event channel per actor. The lab and standalone component
// use exactly the same validation, consumption boundary and status snapshot.
export function createActorHitController(actorId:string,ragdoll:ExpressiveVisualRagdoll,getReceiveClip:()=>RotationClip|null=()=>null){
  const router=createVisualHitRouter([actorId]),options:VisualReactionOptions={animation:true,impulse:true,slack:true};
  const getOptions=()=>({...options});
  return Object.freeze({
    submit(raw:unknown):ActorHitSubmission{
      if(!ragdoll.enabled)return Object.freeze({ok:false,reason:"host-mode-inactive"});
      return router.submit(actorId,raw);
    },
    setOptions(next:Partial<VisualReactionOptions>|null={}){
      for(const k of optionKeys)if(typeof next?.[k]==="boolean")options[k]=next[k];
      return getOptions();
    },
    getOptions,
    take(){return router.take(actorId);},
    consume(){
      // Wait until the native reset/teleport step has completed. Accepted
      // cues stay queued instead of injecting into bodies mid-reset.
      if(!ragdoll.enabled||ragdoll.needsReset)return;
      const cue=router.take(actorId);
      if(cue)ragdoll.beginVisualHit(cue,getReceiveClip(),options);
    },
    status():ActorHitStatus {const routed=router.status(actorId);if(!routed)throw Error("Missing actor cue router");return Object.freeze({...routed,...ragdoll.reactionStatus()});},
    reset(){router.reset();}
  });
}
