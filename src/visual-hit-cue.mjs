// Explicit host-to-visual-actor event contract. This module has no physics,
// animation, gameplay, contact callback or PlayerBody authority.
export const VISUAL_HIT_REGIONS=Object.freeze({
  torso:Object.freeze({proxy:"Spine2",pinnedHead:false}),
  leftArm:Object.freeze({proxy:"LeftArm",pinnedHead:false}),
  rightArm:Object.freeze({proxy:"RightArm",pinnedHead:false}),
  leftLeg:Object.freeze({proxy:"LeftUpLeg",pinnedHead:false}),
  rightLeg:Object.freeze({proxy:"RightUpLeg",pinnedHead:false}),
  // The head is a kinematic visual follower, not an impulsable body.
  head:Object.freeze({proxy:"Spine2",pinnedHead:true}),
});
const reject=reason=>Object.freeze({ok:false,reason});

export function validateVisualHitCue(raw){
  if(!raw||typeof raw!=="object")return reject("invalid-cue");
  // A monotonic, nonnegative host cue ID per actor and lab session permits
  // duplicate/out-of-order rejection without an unbounded identifier history.
  if(!Number.isSafeInteger(raw.id)||raw.id<0)return reject("invalid-id");
  if(typeof raw.region!=="string"||!Object.hasOwn(VISUAL_HIT_REGIONS,raw.region))return reject("invalid-region");
  if(!Number.isFinite(raw.intensity)||raw.intensity<0||raw.intensity>1)return reject("invalid-intensity");
  if(!Array.isArray(raw.directionWorld)||raw.directionWorld.length!==3||!raw.directionWorld.every(Number.isFinite))return reject("invalid-direction");
  const length=Math.hypot(...raw.directionWorld);
  if(!Number.isFinite(length)||length<1e-8)return reject("invalid-direction");
  const descriptor=VISUAL_HIT_REGIONS[raw.region];
  // Optional host query evidence. Old manual/replay cues retain their exact
  // shape. The host owns segment-to-region mapping; this contract validates
  // the metadata and the router verifies the intended recipient.
  let contact;
  if(raw.contact!==undefined){
    const c=raw.contact,validId=x=>typeof x==="string"&&x.trim()===x&&x.length>0&&x.length<=128;
    if(!c||!validId(c.sourceActorId)||!validId(c.targetActorId)||c.sourceActorId===c.targetActorId||
       !validId(c.segmentId)||!validId(c.windowId)||!Number.isSafeInteger(c.tick)||c.tick<0||
       !Array.isArray(c.pointWorld)||c.pointWorld.length!==3||!c.pointWorld.every(x=>Number.isFinite(x)&&Math.abs(x)<=10000))
      return reject("invalid-contact");
    contact=Object.freeze({sourceActorId:c.sourceActorId,targetActorId:c.targetActorId,segmentId:c.segmentId,windowId:c.windowId,
      tick:c.tick,pointWorld:Object.freeze([...c.pointWorld])});
  }
  const cue=Object.freeze({id:raw.id,region:raw.region,proxy:descriptor.proxy,pinnedHead:descriptor.pinnedHead,
    directionWorld:Object.freeze(raw.directionWorld.map(x=>x/length)),intensity:raw.intensity,...(contact?{contact}:{})});
  return Object.freeze({ok:true,cue});
}

export function createVisualHitRouter(actorIds){
  const fresh=()=>({lastId:null,pending:null,phase:"idle"});
  const actors=new Map(actorIds.map(id=>[id,fresh()]));
  function submit(actorId,raw){
    const state=actors.get(actorId);
    if(!state)return reject("unknown-actor");
    const result=validateVisualHitCue(raw);
    if(!result.ok)return result;
    const cue=result.cue;
    if(cue.contact&&cue.contact.targetActorId!==actorId)return reject("contact-target-mismatch");
    if(state.lastId!==null&&cue.id<=state.lastId)return reject("duplicate-or-old-id");
    // A single pending cue per recipient: a newer cue replaces a pending one,
    // never builds a backlog or accumulates visual energy. Consumption is
    // explicitly owned by the later fixed-step visual reaction layer.
    const replacedId=state.pending?.id??null;
    state.lastId=cue.id;state.pending=cue;state.phase="queued";
    return Object.freeze({ok:true,actorId,cue,replacedId});
  }
  function take(actorId){
    const state=actors.get(actorId);
    if(!state?.pending)return null;
    const cue=state.pending;state.pending=null;state.phase="consumed";return cue;
  }
  function status(actorId){
    const state=actors.get(actorId);
    return state?Object.freeze({actorId,phase:state.phase,lastAcceptedId:state.lastId,pendingId:state.pending?.id??null,pendingRegion:state.pending?.region??null,
      visualReactionActive:false}):null;
  }
  function reset(){for(const id of actors.keys())actors.set(id,fresh());}
  return {submit,take,status,reset};
}
