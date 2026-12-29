// Fixed-tick cosmetic peer contacts. The adapter supplies only registered
// visual bodies; this module neither reads gameplay state nor produces hits.
import {SEGMENTS,type VisualProxyKey} from "./visual-physics-profile.mjs";

type Vec3 = readonly [number,number,number];
export interface VisualContactEndpoint {
  readonly actorId:string;
  readonly segment:VisualProxyKey;
}
export interface VisualContact {
  readonly a:VisualContactEndpoint;
  readonly b:VisualContactEndpoint;
  readonly pointWorld:Vec3|null;
  // Native observation in the supplied adapter's orientation, not a force.
  readonly normalWorld:Vec3|null;
  readonly impulse:number;
  readonly firstTick:number;
  readonly tick:number;
  readonly phase:"start"|"update"|"end";
}
const keys=new Set<string>(SEGMENTS.map(s=>s.key));
function vector(value:readonly number[]|undefined):Vec3|null {
  return value?.length===3&&value.every(Number.isFinite)
    ?Object.freeze([value[0],value[1],value[2]]):null;
}
export function createVisualContactLifecycle(actorA:string,actorB:string){
  if(!actorA||!actorB||actorA===actorB)throw Error("Distinct cosmetic actor IDs required");
  let tick=0,collecting=false;
  let previous=new Map<string,VisualContact>(),current=new Map<string,VisualContact>();
  let events:readonly VisualContact[]=Object.freeze([]);
  function reset(){tick=0;collecting=false;previous.clear();current.clear();events=Object.freeze([]);}
  function beforeStep(){
    if(collecting)throw Error("Visual contact step already open");
    tick++;collecting=true;current.clear();
  }
  function record(a:VisualContactEndpoint,b:VisualContactEndpoint,point?:readonly number[],normal?:readonly number[],impulse=0){
    // Registered actor ordering is explicit, never based on names or game IDs.
    if(!collecting||a.actorId!==actorA||b.actorId!==actorB||
      !keys.has(a.segment)||!keys.has(b.segment)||!Number.isFinite(impulse)||impulse<0)return false;
    const key=JSON.stringify([a.segment,b.segment]),old=current.get(key),prior=previous.get(key);
    // Keep the strongest observation, never accumulate repeated callbacks.
    if(old&&old.impulse>=impulse)return true;
    current.set(key,Object.freeze({
      a:Object.freeze({...a}),b:Object.freeze({...b}),
      pointWorld:vector(point),normalWorld:vector(normal),impulse,
      firstTick:prior?.firstTick??tick,tick,phase:prior?"update":"start"
    }));
    return true;
  }
  function afterStep():readonly VisualContact[]{
    if(!collecting)throw Error("Visual contact step not open");
    collecting=false;
    const active=Object.freeze([...current.values()]);
    events=Object.freeze([...active,...[...previous].filter(([key])=>!current.has(key))
      .map(([,entry])=>Object.freeze({...entry,tick,phase:"end" as const,impulse:0}))]);
    previous=new Map(current);current.clear();
    return active;
  }
  function status(actorId:string){
    if(actorId!==actorA&&actorId!==actorB)throw Error("Unknown cosmetic actor");
    return Object.freeze({actorId,tick,contacts:Object.freeze(events.map(contact=>{
      const first=actorId===actorA;
      return Object.freeze({self:first?contact.a:contact.b,peer:first?contact.b:contact.a,contact});
    }))});
  }
  return {beforeStep,record,afterStep,status,reset};
}
