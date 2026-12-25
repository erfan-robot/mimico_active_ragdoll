import {PLAYER_HITBOX_PROFILE,PLAYER_HIT_QUERY} from "./player-hitboxes.mjs";
import {validateVisualHitCue} from "./visual-hit-cue.mjs";

// Finite scripted lab timeline, no game attack rules. The two windows
// correspond to the existing authored punch samples at 60 Hz.
export const LAB_HIT_WINDOWS=Object.freeze([
  Object.freeze({id:"A-punch",sourceActorId:"A",targetActorId:"B",start:20,end:28}),
  Object.freeze({id:"B-punch",sourceActorId:"B",targetActorId:"A",start:152,end:160})
]);

// The caller owns the clock, sphere, activation, source pose and cue channel.
// One nonoverlapping fixed-tick window at a time; no arbitrary accumulated
// event history. Only accept one confirmed overlap per window/target.
export function createHostHitWindows({actorIds,windows,activate,query,submit,lastAcceptedId}={}){
  const validId=x=>typeof x==="string"&&x.trim()===x&&x.length>0&&x.length<=128;
  if(!Array.isArray(actorIds)||actorIds.length<2||new Set(actorIds).size!==actorIds.length||!actorIds.every(validId)||
     !Array.isArray(windows)||windows.length>64||[activate,query,submit,lastAcceptedId].some(fn=>typeof fn!=="function"))
    throw Error("Invalid host hit-window configuration");
  const ids=new Set(actorIds),seen=new Set();
  const schedule=windows.map(w=>{
    if(!w||!validId(w.id)||seen.has(w.id)||!ids.has(w.sourceActorId)||!ids.has(w.targetActorId)||w.sourceActorId===w.targetActorId||
       !Number.isSafeInteger(w.start)||!Number.isSafeInteger(w.end)||w.start<0||w.end<w.start)
      throw Error("Invalid host hit window");
    seen.add(w.id);
    return Object.freeze({id:w.id,sourceActorId:w.sourceActorId,targetActorId:w.targetActorId,start:w.start,end:w.end});
  }).sort((a,b)=>a.start-b.start);
  if(schedule.some((w,i)=>i>0&&w.start<=schedule[i-1].end))throw Error("Host hit windows overlap");
  const accepted=new Map();
  let active=null,lastTick=-1;
  function setWindow(w){
    if(w===active)return;
    if(active)activate(active.targetActorId,false);
    active=null;
    if(w){activate(w.targetActorId,true);active=w;}
  }
  function status(){return Object.freeze({tick:lastTick,activeWindow:active,accepted:Object.freeze([...accepted.values()]),windowCount:schedule.length});}
  function step(tick,sample){
    if(!Number.isSafeInteger(tick)||tick<0||tick<lastTick)throw Error("Invalid or backwards hit-window tick; reset first");
    if(tick===lastTick)return null;
    const w=schedule.find(w=>tick>=w.start&&tick<=w.end)??null;
    setWindow(w);lastTick=tick;
    if(!w||accepted.has(w.id))return null;
    // The host chooses shape/direction/intensity for this animation sample;
    // an absent shape is a miss. Query never consults decorative contacts.
    const raw=sample?.(w);
    if(!raw)return null;
    if(raw.layer!==undefined&&raw.layer!==PLAYER_HIT_QUERY)return null;
    const hits=query(w.sourceActorId,w.targetActorId,{center:raw.center,radius:raw.radius,layer:PLAYER_HIT_QUERY});
    const hit=hits.find(h=>h.actorId===w.targetActorId&&PLAYER_HITBOX_PROFILE.some(s=>s.id===h.segmentId&&s.region===h.region));
    if(!hit)return null;
    const id=(lastAcceptedId(w.targetActorId)??-1)+1;
    const checked=validateVisualHitCue({id,region:hit.region,directionWorld:raw.directionWorld,intensity:raw.intensity,
      contact:{sourceActorId:w.sourceActorId,targetActorId:w.targetActorId,segmentId:hit.segmentId,windowId:w.id,tick,pointWorld:hit.pointWorld}});
    if(!checked.ok)return null;
    const result=submit(w.targetActorId,checked.cue);
    if(!result.ok)return null;
    const event=Object.freeze({actorId:w.targetActorId,cue:result.cue});
    accepted.set(w.id,event);
    return event;
  }
  function reset(){setWindow(null);lastTick=-1;accepted.clear();}
  return Object.freeze({step,status,reset});
}
