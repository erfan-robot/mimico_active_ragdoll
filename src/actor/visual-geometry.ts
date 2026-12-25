// Calibrated source/visual geometry. No scene discovery, allocation, or physics
// stepping. The injected Babylon engine is the only math implementation.
import type * as Babylon from "babylonjs";
import type { Node,Quaternion,TransformNode,Vector3 } from "babylonjs";
import type { CharacterRig } from "./character-rig.mjs";
import type { ActorJointName } from "./rig-profile.mjs";
import type { CapsuleShape } from "./visual-physics-profile.mjs";
import { clamp,jointRotation,type RigMathEngine } from "./rig-math.mjs";
export type GeometryEngine = RigMathEngine & Pick<typeof Babylon,"Matrix">;
export interface WorldPose { readonly p:Vector3; readonly q:Quaternion; readonly scale:Vector3; }
export const rad=(d:number)=>d*Math.PI/180;
export function limitLength(v:Vector3,max:number):Vector3{const l=v.length();if(l>max&&l>1e-8)v.scaleInPlace(max/l);return v;}
// Remove only the part of the displacement inside the tolerance sphere.
export function outsideSlack(v:Vector3,slack:number):Vector3{const d=v.length();return d>slack&&d>1e-8?v.scale((d-slack)/d):v.scale(0);}
export function endpointInBody(B:RigMathEngine,shape:CapsuleShape):Vector3{
  const a=B.Vector3.FromArray(shape.a),b=B.Vector3.FromArray(shape.b),d=b.subtract(a);
  // Undo the inset used in the authored capsule geometry to recover the
  // actual wrist/ankle joint centre, rather than the rounded capsule tip.
  const inset=Math.min(shape.radius*.65,d.length()*.24/.52);
  return b.add(d.normalize().scale(inset));
}
export function rotate(B:RigMathEngine,v:Vector3,q:Quaternion):Vector3{const out=B.Vector3.Zero();v.rotateByQuaternionToRef(q,out);return out;}
export function pose(B:RigMathEngine,n:TransformNode):WorldPose{
  const scale=B.Vector3.One(),q=B.Quaternion.Identity(),p=B.Vector3.Zero();
  n.computeWorldMatrix(true).decompose(scale,q,p);
  return {p,q:q.normalize(),scale};
}
export function pos(n:TransformNode):Vector3{return n.computeWorldMatrix(true).getTranslation();}
export function localVector(B:RigMathEngine,v:Vector3,q:Quaternion):Vector3{return rotate(B,v,q.conjugate());}
export function copyLocal(B:RigMathEngine,source:TransformNode,copy:TransformNode):void{
  copy.position.copyFrom(source.position);
  copy.scaling.copyFrom(source.scaling);
  if(!copy.rotationQuaternion)copy.rotationQuaternion=B.Quaternion.Identity();
  copy.rotationQuaternion.copyFrom(source.rotationQuaternion||B.Quaternion.FromEulerVector(source.rotation));
}
export function finite(v:Vector3|Quaternion):boolean{return v.asArray().every(Number.isFinite);}
export function setWorldRotation(B:GeometryEngine,target:TransformNode,sourcePose:WorldPose,goal:Quaternion):void{
  const world=B.Matrix.Compose(sourcePose.scale,goal,sourcePose.p);
  if(!target.parent)throw Error("Visual rotation target requires a parent");
  const inverse=target.parent.computeWorldMatrix(true).clone().invert();
  const local=world.multiply(inverse),q=B.Quaternion.Identity();
  local.decompose(undefined,q,undefined);
  if(finite(q))jointRotation(target).copyFrom(q.normalize());
}
export function topological(rig:Pick<CharacterRig,"nodes">):[ActorJointName,TransformNode][]{
  const entries=[...rig.nodes];const depth=(n:Node)=>{let i=0;while(n.parent){n=n.parent;i++;}return i;};
  return entries.sort((a,b)=>depth(a[1])-depth(b[1]));
}

// Calibrate in the actual bind-pose world frame instead of assuming Mixamo
// local axes. Both native LH and browser RH scenes use this same routine.
export function arc(B:RigMathEngine,a:Vector3,b:Vector3):Quaternion{
  const u=a.normalizeToNew(),v=b.normalizeToNew(),d=clamp(B.Vector3.Dot(u,v),-1,1);
  if(d>.999999)return B.Quaternion.Identity();
  if(d<-.999999)return B.Quaternion.RotationAxis(B.Vector3.Cross(u,Math.abs(u.x)<.8?B.Axis.X:B.Axis.Y).normalize(),Math.PI);
  const c=B.Vector3.Cross(u,v);return new B.Quaternion(c.x,c.y,c.z,1+d).normalize();
}
export const perpendicular=(B:RigMathEngine,v:Vector3,axis:Vector3):Vector3=>{
  let p=v.subtract(axis.scale(B.Vector3.Dot(v,axis)));
  if(p.lengthSquared()<1e-8)p=B.Vector3.Cross(axis,Math.abs(axis.x)<.8?B.Axis.X:B.Axis.Y);
  return p.normalize();
};
export function alignFrame(B:RigMathEngine,from:Vector3,fromBend:Vector3,to:Vector3,toBend:Vector3):Quaternion{
  const swing=arc(B,from,to);
  return arc(B,rotate(B,fromBend,swing),toBend).multiply(swing).normalize();
}
