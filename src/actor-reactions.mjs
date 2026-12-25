import {clamp} from "./rig.mjs";
import {ActiveVisualRagdoll,setWorldRotation} from "./active-ragdoll.mjs";
import {createVisualImpulseGate} from "./actor/visual-hit-impulse.mjs";
import {sampleRegionReaction,composeVisualReactionGoals,reactionEnvelope,HIT_REACTION_DURATION} from "./actor/visual-hit-animation.mjs";
import {HEAD_CLEARANCE_PROFILE} from "./actor/head-clearance-profile.mjs";
import {createVisualHitRouter} from "./visual-hit-cue.mjs";

// Shared actor-only visual response. No gameplay hit detection, host body
// authority, scene stepping or lab UI. The host chooses explicit cues.
export class ExpressiveVisualRagdoll extends ActiveVisualRagdoll {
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
      contact:r?.cue.contact??null,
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

// One bounded event channel per actor. The lab and standalone component
// use exactly the same validation, consumption boundary and status snapshot.
export function createActorHitController(actorId,ragdoll,getReceiveClip=()=>null){
  const router=createVisualHitRouter([actorId]),options={animation:true,impulse:true,slack:true};
  const getOptions=()=>({...options});
  return Object.freeze({
    submit(raw){
      if(!ragdoll.enabled)return Object.freeze({ok:false,reason:"host-mode-inactive"});
      return router.submit(actorId,raw);
    },
    setOptions(next={}){
      for(const k of Object.keys(options))if(typeof next?.[k]==="boolean")options[k]=next[k];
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
    status(){return Object.freeze({...router.status(actorId),...ragdoll.reactionStatus()});},
    reset(){router.reset();}
  });
}
