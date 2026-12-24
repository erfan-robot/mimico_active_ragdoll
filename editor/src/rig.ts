// @ts-nocheck
// The rig works on the glTF-linked TransformNodes, not on independent Bone copies.
// Both the body and face skeleton therefore receive the same local transforms.
export const PREFIX = "mixamorig";
export const CHAINS = {
  LeftHand: ["LeftArm", "LeftForeArm", "LeftHand"],
  RightHand: ["RightArm", "RightForeArm", "RightHand"],
  LeftFoot: ["LeftUpLeg", "LeftLeg", "LeftFoot"],
  RightFoot: ["RightUpLeg", "RightLeg", "RightFoot"],
};
export const GODOT_STATES = {idle:"idle_02",walk:"Walk",run:"running",jump:"jump",fall:"fall",flying:"flying",taunt:"taunt",punch:"punch",stunned:"stunned"};
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const TICK_RATE=60;
export const CONTROL_NAMES = [...Object.keys(CHAINS).flatMap(k=>[k,k+"Pole"]), "HeadLook","Hips"];
const EPS=1e-7;
export function shortestArc(B, a, b) {
  const x=a.normalizeToNew(), y=b.normalizeToNew(), d=clamp(B.Vector3.Dot(x,y),-1,1);
  if(d>1-EPS) return B.Quaternion.Identity();
  if(d< -1+EPS) {
    const axis=B.Vector3.Cross(x,Math.abs(x.x)<.8?B.Axis.X:B.Axis.Y).normalize();
    return B.Quaternion.RotationAxis(axis,Math.PI);
  }
  const v=B.Vector3.Cross(x,y);
  return new B.Quaternion(v.x,v.y,v.z,1+d).normalize();
}
export function worldPosition(node) {node.computeWorldMatrix(true);return node.getAbsolutePosition().clone();}
function aimDirection(B,node,fromWorld,toWorld,weight=1,maxAngle=Math.PI){
  // Transform both vectors into the parent's local space. This handles the
  // negative root scale of the native left-handed glTF import as well.
  let from=fromWorld,to=toWorld;
  if(node.parent){
    const inverse=node.parent.computeWorldMatrix(true).clone().invert();
    from=B.Vector3.TransformNormal(from,inverse);
    to=B.Vector3.TransformNormal(to,inverse);
  }
  if(Math.min(from.length(),to.length())<EPS)return;
  const delta=shortestArc(B,from,to);
  const angle=2*Math.acos(clamp(delta.w,-1,1));
  const limited=B.Quaternion.Slerp(B.Quaternion.Identity(),delta,Math.min(1,maxAngle/Math.max(angle,EPS))*weight);
  node.rotationQuaternion.copyFrom(limited.multiply(node.rotationQuaternion).normalize());
  node.computeWorldMatrix(true);
}
export function solveTwoBone(B,a,b,c,target,pole,{weight=1,minFlex=1,maxFlex=155}={}){
  if(weight<=0) return 0;
  let A=worldPosition(a), P=worldPosition(b), C=worldPosition(c);
  const l1=B.Vector3.Distance(A,P),l2=B.Vector3.Distance(P,C);
  if(Math.min(l1,l2)<EPS)return Infinity;
  let dir=target.subtract(A);
  const raw=dir.length();
  if(raw<EPS)dir=C.subtract(A);
  if(dir.length()<EPS)dir=B.Axis.Y.clone();
  dir.normalize();
  const distanceAt=angle=>Math.sqrt(Math.max(0,l1*l1+l2*l2+2*l1*l2*Math.cos(angle*Math.PI/180)));
  const d=clamp(raw,Math.max(Math.abs(l1-l2)+EPS,distanceAt(maxFlex)),Math.min(l1+l2-EPS,distanceAt(minFlex)));
  let side=pole.subtract(A);side.subtractInPlace(dir.scale(B.Vector3.Dot(side,dir)));
  if(side.length()<EPS){side=P.subtract(A);side.subtractInPlace(dir.scale(B.Vector3.Dot(side,dir)));}
  if(side.length()<EPS)side=B.Vector3.Cross(dir,Math.abs(dir.y)<.8?B.Axis.Y:B.Axis.X);
  side.normalize();
  const projection=(l1*l1+d*d-l2*l2)/(2*d);
  const mid=A.add(dir.scale(projection)).add(side.scale(Math.sqrt(Math.max(0,l1*l1-projection*projection))));
  const end=A.add(dir.scale(d));
  const oldA=a.rotationQuaternion.clone(),oldB=b.rotationQuaternion.clone();
  aimDirection(B,a,P.subtract(A),mid.subtract(A));
  P=worldPosition(b);C=worldPosition(c);
  aimDirection(B,b,C.subtract(P),end.subtract(P));
  if(weight<1){
    a.rotationQuaternion.copyFrom(B.Quaternion.Slerp(oldA,a.rotationQuaternion,weight));
    b.rotationQuaternion.copyFrom(B.Quaternion.Slerp(oldB,b.rotationQuaternion,weight));
  }
  return B.Vector3.Distance(worldPosition(c),target);
}
export class CharacterRig {
  declare controls: Map<string, any>;
  declare weights: Record<string, number>;
  declare headWeight: number;
  declare hipsWeight: number;
  constructor(B,scene,{nodes,controls,clips}={}){
    this.B=B;this.scene=scene;
    this.nodes=nodes||new Map(scene.transformNodes.filter(n=>n.name.startsWith(PREFIX)).map(n=>[n.name.slice(PREFIX.length),n]));
    if(this.nodes.size!==33)throw new Error("Expected 33 Mixamo joints, got "+this.nodes.size);
    for(const n of this.nodes.values()) if(!n.rotationQuaternion)n.rotationQuaternion=B.Quaternion.FromEulerVector(n.rotation);
    this.names=[...this.nodes.keys()].sort();
    this.rest=this.capture();
    this.clips=clips||new Map(scene.animationGroups.map(a=>[a.name,a]));
    for(const a of this.clips.values())a.stop();
    this.controls=controls||new Map(CONTROL_NAMES.map(k=>[k,scene.getMeshByName("CTRL_"+k)]));
    for(const [k,v] of this.controls)if(!v)throw new Error("Missing control "+k);
    this.weights=Object.fromEntries(Object.keys(CHAINS).map(k=>[k,0]));
    this.limits=Object.fromEntries(Object.keys(CHAINS).map(k=>[k,{minFlex:1,maxFlex:k.endsWith("Foot")?145:155}]));
    this.fk={};this.headWeight=0;this.hipsWeight=0;this.errors={};
  }
  capture(){return this.names.map(k=>{const n=this.nodes.get(k);return [...n.position.asArray(),...n.rotationQuaternion.asArray(),...n.scaling.asArray()];});}
  apply(pose){for(let i=0;i<this.names.length;i++){const n=this.nodes.get(this.names[i]),v=pose[i];n.position.copyFromFloats(...v.slice(0,3));n.rotationQuaternion.copyFromFloats(...v.slice(3,7)).normalize();n.scaling.copyFromFloats(...v.slice(7,10));}}
  duration(name){const c=this.clips.get(name);return c?(c.to-c.from)/(c.targetedAnimations[0]?.animation.framePerSecond||60):0;}
  base(name,time){
    this.apply(this.rest);
    const c=this.clips.get(name);
    if(c){
      for(const {animation,target} of c.targetedAnimations){
        if(!target||!this.nodes.has(target.name.slice(PREFIX.length)))continue;
        const frame=clamp(c.from+time*animation.framePerSecond,c.from,c.to);
        const value=animation.evaluate(frame);
        if(["position","rotationQuaternion","scaling"].includes(animation.targetProperty)&&value)target[animation.targetProperty].copyFrom(value);
      }
    }
  }
  evaluate(name,time){
    const B=this.B;this.base(name,time);
    for(const [k,xyz] of Object.entries(this.fk)){
      const n=this.nodes.get(k);if(!n)continue;
      const q=B.Quaternion.FromEulerAngles(...xyz.map(v=>v*Math.PI/180));
      n.rotationQuaternion.multiplyInPlace(q).normalize();
    }
    const hip=this.nodes.get("Hips");
    if(this.hipsWeight>0){
      const world=worldPosition(hip),goal=this.controls.get("Hips").position;
      const desired=B.Vector3.Lerp(world,goal,this.hipsWeight);
      const inv=hip.parent.computeWorldMatrix(true).clone().invert();
      hip.position.copyFrom(B.Vector3.TransformCoordinates(desired,inv));
    }
    for(const [key,chain] of Object.entries(CHAINS)){
      this.errors[key]=solveTwoBone(B,...chain.map(k=>this.nodes.get(k)),this.controls.get(key).position,this.controls.get(key+"Pole").position,{...this.limits[key],weight:this.weights[key]});
    }
    if(this.headWeight>0){
      const head=this.nodes.get("Head"),h=worldPosition(head);
      const wm=head.computeWorldMatrix(true);
      // Rig forward in glTF world is +Z; local +Z is calibrated by rest orientation (see tests).
      const forward=B.Vector3.TransformNormal(B.Axis.Z,wm).normalize();
      const desired=this.controls.get("HeadLook").position.subtract(h);
      if(desired.length()>EPS){
        aimDirection(B,head,forward,desired,this.headWeight,Math.PI/3);
      }
    }
  }
  snapControls(){
    const B=this.B;
    for(const [key,chain] of Object.entries(CHAINS)){
      const [a,b,c]=chain.map(k=>worldPosition(this.nodes.get(k)));
      this.controls.get(key).position.copyFrom(c);
      const d=c.subtract(a).normalize(),v=b.subtract(a);
      let pole=v.subtract(d.scale(B.Vector3.Dot(v,d)));
      if(pole.length()<.015)pole=new B.Vector3(0,0,key.endsWith("Foot")?1:-1);
      this.controls.get(key+"Pole").position.copyFrom(b.add(pole.normalize().scale(.35)));
    }
    const head=this.nodes.get("Head");
    this.controls.get("HeadLook").position.copyFrom(worldPosition(head).add(B.Vector3.TransformNormal(B.Axis.Z,head.computeWorldMatrix(true)).normalize().scale(.7)));
    this.controls.get("Hips").position.copyFrom(worldPosition(this.nodes.get("Hips")));
  }
  resetOffsets(){this.fk={};this.headWeight=0;this.hipsWeight=0;for(const k in this.weights)this.weights[k]=0;}
}
export function interpolatePose(B,a,b,t){
  return a.map((v,i)=>{
    const w=b[i],q=B.Quaternion.Slerp(B.Quaternion.FromArray(v,3),B.Quaternion.FromArray(w,3),t).normalize();
    return [...v.slice(0,3).map((x,j)=>x+(w[j]-x)*t),...q.asArray(),...v.slice(7,10).map((x,j)=>x+(w[j+7]-x)*t)];
  });
}
export function replayPose(B,frames,tick){
  if(!frames.length)return null;
  if(tick<=frames[0].tick)return frames[0].pose;
  if(tick>=frames.at(-1).tick)return frames.at(-1).pose;
  let lo=0,hi=frames.length-1;
  while(hi-lo>1){let m=(lo+hi)>>1;if(frames[m].tick<=tick)lo=m;else hi=m;}
  const a=frames[lo],b=frames[hi];
  return interpolatePose(B,a.pose,b.pose,(tick-a.tick)/(b.tick-a.tick));
}
export function validateReplay(obj,names){
  if(!obj||obj.format!=="scriptfighter.pose-replay/v1"||obj.tickRate!==TICK_RATE||!Array.isArray(obj.joints)||obj.joints.join("|")!==names.join("|")||!Array.isArray(obj.frames)||!obj.frames.length||obj.frames.length>36001)throw new Error("Replay format, rig or length mismatch.");
  let last=-1;
  for(const f of obj.frames){
    if(!Number.isInteger(f.tick)||f.tick<=last||f.tick>36000||!Array.isArray(f.pose)||f.pose.length!==names.length)throw new Error("Invalid tick or pose.");
    last=f.tick;
    for(const v of f.pose)if(!Array.isArray(v)||v.length!==10||v.some(x=>typeof x!=="number"||!Number.isFinite(x)||Math.abs(x)>100000)||Math.hypot(...v.slice(3,7))<.5||Math.hypot(...v.slice(3,7))>1.5||v.slice(7).some(x=>x<=0))throw new Error("Invalid transform.");
  }
  return obj.frames;
}
