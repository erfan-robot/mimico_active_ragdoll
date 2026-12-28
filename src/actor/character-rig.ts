// Source pose/IK only. Asset discovery remains in the lab adapter.
import type {Animation,Quaternion,Scene,TransformNode} from "babylonjs";
import {CHAINS,LIMB_NAMES, type ActorJointName,type ActorControlName,type LimbName} from "./rig-profile.mjs";
import {applyCombatRotations} from "./rotation-catalog.mjs";
import {clamp,EPS,worldPosition,aimDirection,solveTwoBone,jointRotation,type RigMathEngine} from "./rig-math.mjs";
export type LocalTransform = readonly [number,number,number,number,number,number,number,number,number,number];
export type LocalPose = readonly LocalTransform[];
export interface ActorClipChannel { readonly animation:Animation; readonly target:TransformNode; }
export interface ActorClip { readonly from:number; readonly to:number; readonly targetedAnimations:readonly ActorClipChannel[]; stop?():void; }
export interface RigSource {
  readonly nodes:ReadonlyMap<ActorJointName,TransformNode>;
  readonly controls:ReadonlyMap<ActorControlName,TransformNode>;
  readonly clips:ReadonlyMap<string,ActorClip>;
}
export class CharacterRig {
  readonly B:RigMathEngine;
  readonly scene:Scene;
  readonly nodes:ReadonlyMap<ActorJointName,TransformNode>;
  readonly controls:ReadonlyMap<ActorControlName,TransformNode>;
  readonly clips:ReadonlyMap<string,ActorClip>;
  readonly names:ActorJointName[];
  readonly rest:LocalTransform[];
  readonly jointNodes:Set<TransformNode>;
  readonly weights:Record<LimbName,number> = {LeftHand:0,RightHand:0,LeftFoot:0,RightFoot:0};
  readonly limits:Record<LimbName,{minFlex:number;maxFlex:number}> = {
    LeftHand:{minFlex:1,maxFlex:155},RightHand:{minFlex:1,maxFlex:155},
    LeftFoot:{minFlex:1,maxFlex:145},RightFoot:{minFlex:1,maxFlex:145},
  };
  fk:Partial<Record<ActorJointName,readonly [number,number,number]>>={};
  headWeight=0;
  hipsWeight=0;
  errors:Partial<Record<LimbName,number>>={};
  constructor(B:RigMathEngine,scene:Scene,{nodes,controls,clips}:RigSource){
    this.B=B;this.scene=scene;this.nodes=nodes;
    if(this.nodes.size!==33)throw new Error("Expected 33 Mixamo joints, got "+this.nodes.size);
    for(const n of this.nodes.values()) if(!n.rotationQuaternion)n.rotationQuaternion=B.Quaternion.FromEulerVector(n.rotation);
    this.names=[...this.nodes.keys()].sort();
    this.rest=this.capture();
    this.clips=clips;
    for(const a of this.clips.values())a.stop?.();
    this.jointNodes=new Set(this.nodes.values());
    this.controls=controls;
    for(const [k,v] of this.controls)if(!v)throw new Error("Missing control "+k);
  }
  private joint(key:ActorJointName):TransformNode {
    const node=this.nodes.get(key);
    if(!node)throw Error("Missing joint "+key);
    return node;
  }
  private control(key:ActorControlName):TransformNode {
    const node=this.controls.get(key);
    if(!node)throw Error("Missing control "+key);
    return node;
  }
  capture():LocalTransform[]{
    return this.names.map(k=>{
      const n=this.joint(k),p=n.position,q=jointRotation(n),s=n.scaling;
      return [p.x,p.y,p.z,q.x,q.y,q.z,q.w,s.x,s.y,s.z];
    });
  }
  apply(pose:LocalPose){
    for(let i=0;i<this.names.length;i++){
      const n=this.joint(this.names[i]),v=pose[i];
      n.position.copyFromFloats(v[0],v[1],v[2]);
      jointRotation(n).copyFromFloats(v[3],v[4],v[5],v[6]).normalize();
      n.scaling.copyFromFloats(v[7],v[8],v[9]);
    }
  }
  duration(name:string){const c=this.clips.get(name);return c?(c.to-c.from)/(c.targetedAnimations[0]?.animation.framePerSecond||60):0;}
  base(name:string,time:number){
    this.apply(this.rest);
    const c=this.clips.get(name);
    if(c){
      for(const {animation,target} of c.targetedAnimations){
        if(!this.jointNodes.has(target))continue;
        const frame=clamp(c.from+time*animation.framePerSecond,c.from,c.to);
        // Babylon's evaluate is dynamically typed; the native channel property
        // selects the destination type just as in the original implementation.
        const value=animation.evaluate(frame);
        if(!value)continue;
        switch(animation.targetProperty){
          case "position": target.position.copyFrom(value); break;
          case "rotationQuaternion": jointRotation(target).copyFrom(value); break;
          case "scaling": target.scaling.copyFrom(value); break;
        }
      }
    }
  }
  evaluate(name:string,time:number){
    this.base(name,time);
    this.applyOffsets();
  }
  // Rotation-only sources share exactly the native IK/FK pipeline. Restore
  // bind positions/scales first; neither input rotations nor host root move.
  evaluateRotations(rotations:readonly Quaternion[]){
    if(rotations.length!==this.names.length)throw Error("Combat pose size mismatch");
    this.apply(this.rest);
    applyCombatRotations(this,rotations);
    this.applyOffsets();
  }
  private applyOffsets(){
    const B=this.B;
    for(const [k,xyz] of Object.entries(this.fk)){
      const n=this.nodes.get(k as ActorJointName);if(!n||!xyz)continue;
      const q=B.Quaternion.FromEulerAngles(xyz[0]*Math.PI/180,xyz[1]*Math.PI/180,xyz[2]*Math.PI/180);
      jointRotation(n).multiplyInPlace(q).normalize();
    }
    const hip=this.joint("Hips");
    if(this.hipsWeight>0){
      const world=worldPosition(hip),goal=this.control("Hips").position;
      const desired=B.Vector3.Lerp(world,goal,this.hipsWeight);
      if(!hip.parent)throw Error("Hips requires a parent");
      const inv=hip.parent.computeWorldMatrix(true).clone().invert();
      hip.position.copyFrom(B.Vector3.TransformCoordinates(desired,inv));
    }
    for(const key of LIMB_NAMES){
      const [a,b,c]=CHAINS[key];
      this.errors[key]=solveTwoBone(B,this.joint(a),this.joint(b),this.joint(c),this.control(key).position,this.control(`${key}Pole`).position,{...this.limits[key],weight:this.weights[key]});
    }
    if(this.headWeight>0){
      const head=this.joint("Head"),h=worldPosition(head);
      const wm=head.computeWorldMatrix(true);
      const forward=B.Vector3.TransformNormal(B.Axis.Z,wm).normalize();
      const desired=this.control("HeadLook").position.subtract(h);
      if(desired.length()>EPS)aimDirection(B,head,forward,desired,this.headWeight,Math.PI/3);
    }
  }
  snapControls(){
    const B=this.B;
    for(const key of LIMB_NAMES){
      const [a,b,c]=CHAINS[key].map(k=>worldPosition(this.joint(k)));
      this.control(key).position.copyFrom(c);
      const d=c.subtract(a).normalize(),v=b.subtract(a);
      let pole=v.subtract(d.scale(B.Vector3.Dot(v,d)));
      if(pole.length()<.015)pole=new B.Vector3(0,0,key.endsWith("Foot")?1:-1);
      this.control(`${key}Pole`).position.copyFrom(b.add(pole.normalize().scale(.35)));
    }
    const head=this.joint("Head");
    this.control("HeadLook").position.copyFrom(worldPosition(head).add(B.Vector3.TransformNormal(B.Axis.Z,head.computeWorldMatrix(true)).normalize().scale(.7)));
    this.control("Hips").position.copyFrom(worldPosition(this.joint("Hips")));
  }
  resetOffsets(){this.fk={};this.headWeight=0;this.hipsWeight=0;for(const k of LIMB_NAMES)this.weights[k]=0;}
}
