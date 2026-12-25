import {worldPosition,clamp} from "./rig.mjs";
import {VISUAL_HIT_REGIONS} from "./visual-hit-cue.mjs";

// A LOGICAL query-only channel. Never assign this bit to a Havok shape.
// The mock host owns the profile; it is not derived from visual colliders.
export const PLAYER_HIT_QUERY=32;
const segment=(id,region,from,to,radius)=>Object.freeze({id,region,from,to,radius});
export const PLAYER_HITBOX_PROFILE=Object.freeze([
  segment("head","head","Head","HeadTop_End",.28),
  segment("pelvis","torso","Hips","Spine",.14),
  segment("abdomen","torso","Spine","Spine1",.14),
  segment("chest","torso","Spine1","Spine2",.15),
  segment("upperChest","torso","Spine2","Neck",.15),
  ...["Left","Right"].flatMap(side=>{
    const prefix=side.toLowerCase(),arm=prefix+"Arm",leg=prefix+"Leg";
    return [
      segment(prefix+"UpperArm",arm,side+"Arm",side+"ForeArm",.065),
      segment(prefix+"Forearm",arm,side+"ForeArm",side+"Hand",.055),
      segment(prefix+"Hand",arm,side+"Hand",side+"HandIndex1",.075),
      segment(prefix+"Thigh",leg,side+"UpLeg",side+"Leg",.09),
      segment(prefix+"Shin",leg,side+"Leg",side+"Foot",.075),
      segment(prefix+"Foot",leg,side+"Foot",side+"ToeBase",.08)
    ];
  })
]);
const validId=id=>typeof id==="string"&&id.trim()===id&&id.length>0&&id.length<=128;
const finite3=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const finitePoint=v=>finite3(v)&&v.every(x=>Math.abs(x)<=10000);
const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const validLength=n=>Number.isFinite(n)&&n>1e-6;
const freezeVec=p=>Object.freeze([...p]);
function validTransform(n){
  const q=n?.rotationQuaternion;
  return n&&!n.isDisposed?.()&&finite3(n.position?.asArray())&&finite3(n.scaling?.asArray())&&
    n.scaling.asArray().every(v=>Math.abs(v)>1e-8)&&
    (q? q.asArray().every(Number.isFinite)&&Number.isFinite(q.lengthSquared())&&q.lengthSquared()>1e-8 : finite3(n.rotation?.asArray()));
}
function below(n,root){
  const visited=new Set();
  for(let p=n;p&&!visited.has(p);p=p.parent){
    if(!validTransform(p))return false;
    if(p===root)return true;
    visited.add(p);
  }
  return false;
}
function capsulePoint(center,shape){
  const d=sub(shape.b,shape.a),q=sub(center,shape.a);
  const t=clamp(dot(q,d)/dot(d,d),0,1);
  const axis=shape.a.map((v,i)=>v+d[i]*t);
  const delta=sub(center,axis),distance=Math.hypot(...delta);
  // A point in BOTH shapes: center if inside target; nearest target
  // surface otherwise (only returned when the query sphere overlaps it).
  const point=distance<=shape.radius?center:axis.map((v,i)=>v+delta[i]*shape.radius/distance);
  return {point,distance};
}

// Borrow ONLY the explicitly supplied source nodes. No physics bodies,
// meshes, observers, collision callbacks, source writes or world steps.
// Each snapshot samples the live authoritative pose; no stale cached geometry.
export function createPlayerHitboxRig({actorId,root,joints}={}){
  if(!validId(actorId)||!validTransform(root)||!(joints instanceof Map))throw Error("Invalid PlayerBody hitbox binding");
  const required=[...new Set(PLAYER_HITBOX_PROFILE.flatMap(s=>[s.from,s.to]))];
  const mapped=required.map(key=>joints.get(key));
  if(new Set(mapped).size!==mapped.length||mapped.some(n=>!n||n===root||n.getScene?.()!==root.getScene?.()))
    throw Error("Invalid or duplicate PlayerBody source joints");
  let source=new Map(required.map((key,i)=>[key,mapped[i]])),sourceRoot=root,active=false,disposed=false;
  const lengths=new Map();
  function requireLive(){if(disposed)throw Error("PlayerBody hitbox rig disposed");}
  function readShapes(calibrate=false){
    requireLive();
    if(!validTransform(sourceRoot))throw Error("Invalid PlayerBody source root");
    return Object.freeze(PLAYER_HITBOX_PROFILE.map(def=>{
      const from=source.get(def.from),to=source.get(def.to);
      if(!from||!to||from===to||to.parent!==from||!below(from,sourceRoot)||!validTransform(to))
        throw Error("Invalid PlayerBody source segment "+def.id);
      if(!Object.hasOwn(VISUAL_HIT_REGIONS,def.region))throw Error("Unknown PlayerBody hit region "+def.region);
      const localLength=to.position.length(),a=worldPosition(from).asArray(),b=worldPosition(to).asArray();
      const length=Math.hypot(...sub(b,a));
      if(!validLength(localLength)||!finitePoint(a)||!finitePoint(b)||!validLength(length)||length>3)
        throw Error("Invalid PlayerBody segment bounds "+def.id);
      if(calibrate)lengths.set(def.id,{localLength,length});
      else {
        const baseline=lengths.get(def.id);
        // Current grounded mock-host asset uses rigid local bone lengths,
        // with tolerance only for floating point and modest asset scaling.
        if(Math.abs(localLength/baseline.localLength-1)>.01||
           Math.abs(length/baseline.length-1)>.25)
          throw Error("PlayerBody segment length changed "+def.id);
      }
      return Object.freeze({actorId,id:def.id,region:def.region,kind:"capsule",layer:PLAYER_HIT_QUERY,
        a:freezeVec(a),b:freezeVec(b),radius:def.radius});
    }));
  }
  readShapes(true);
  function setActive(value){
    requireLive();if(typeof value!=="boolean")throw Error("Expected explicit hitbox activation boolean");
    // Validate before enabling. Inactive state always returns no candidates.
    if(value)readShapes();active=value;
  }
  function snapshot(){return Object.freeze({actorId,active,shapes:readShapes()});}
  function querySphere({actorId:requester,layer,center,radius}={}){
    requireLive();
    if(!active||requester===actorId||layer!==PLAYER_HIT_QUERY)return Object.freeze([]);
    if(!validId(requester)||!finitePoint(center)||!Number.isFinite(radius)||radius<=0||radius>3)
      throw Error("Invalid host hit query");
    const hits=[];
    for(const shape of readShapes()){
      const {point,distance}=capsulePoint(center,shape);
      if(distance<=shape.radius+radius){
        hits.push(Object.freeze({actorId,segmentId:shape.id,region:shape.region,
          pointWorld:freezeVec(point),axisDistance:distance}));
      }
    }
    return Object.freeze(hits.sort((a,b)=>a.axisDistance-b.axisDistance||(a.segmentId<b.segmentId?-1:a.segmentId>b.segmentId?1:0)));
  }
  function dispose(){if(disposed)return;active=false;disposed=true;source.clear();lengths.clear();sourceRoot=null;}
  return Object.freeze({actorId,setActive,snapshot,querySphere,dispose});
}
