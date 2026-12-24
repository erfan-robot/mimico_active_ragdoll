import {LAYERS} from "./active-ragdoll.mjs";
import {validateVisualHitCue} from "./visual-hit-cue.mjs";

// A purely artistic, bounded native impulse delivered to one visual body.
// Never takes a host body, a gameplay hit event, or an arbitrary physics body.
export function createVisualImpulseGate(){
  let lastId=null;
  const reject=reason=>Object.freeze({ok:false,applied:false,reason});
  function apply(ragdoll,raw){
    const checked=validateVisualHitCue(raw);
    if(!checked.ok)return reject(checked.reason);
    if(!ragdoll?.enabled)return reject("visual-ragdoll-inactive");
    const {cue}=checked;
    if(lastId!==null&&cue.id<=lastId)return reject("duplicate-or-old-id");
    const item=ragdoll.items.find(x=>x.key===cue.proxy);
    const B=ragdoll.B,gameplay=LAYERS.GAMEPLAY|LAYERS.GAMEPLAY_WORLD;
    if(!item||!item.link||item.follower||item.body.getMotionType()!==B.PhysicsMotionType.DYNAMIC||
       item.shape.filterMembershipMask!==ragdoll.visualLayer||
       !(ragdoll.visualLayer&(LAYERS.VISUAL|LAYERS.VISUAL_PARTNER))||
       (item.shape.filterMembershipMask|item.shape.filterCollideMask)&gameplay||
       !Number.isFinite(item.mass)||item.mass<=0)return reject("not-a-visual-dynamic-proxy");
    const magnitude=Math.min(1,item.mass*.7)*cue.intensity;
    if(magnitude===0){
      lastId=cue.id;
      return Object.freeze({ok:true,applied:false,proxy:cue.proxy,magnitude});
    }
    const direction=B.Vector3.FromArray(cue.directionWorld),point=item.node.position.clone();
    if(!point.asArray().every(Number.isFinite))return reject("invalid-visual-proxy-pose");
    item.body.applyImpulse(direction.scale(magnitude),point);
    lastId=cue.id;
    return Object.freeze({ok:true,applied:true,proxy:cue.proxy,magnitude});
  }
  function reset(){lastId=null;}
  return {apply,reset};
}
