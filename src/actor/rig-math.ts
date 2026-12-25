// Reusable native Babylon rig mathematics. Engine dependency is type-only;
// the host provides its Babylon namespace.
import type * as Babylon from "babylonjs";
import type { Quaternion, TransformNode, Vector3 } from "babylonjs";
export type RigMathEngine = Pick<typeof Babylon, "Quaternion" | "Vector3" | "Axis">;
export interface TwoBoneOptions { weight?:number; minFlex?:number; maxFlex?:number; }
export function jointRotation(node:TransformNode):Quaternion {
  if (!node.rotationQuaternion) throw Error("Rig node has no quaternion: "+node.name);
  return node.rotationQuaternion;
}
export const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
export const EPS=1e-7;
export function shortestArc(B:RigMathEngine, a:Vector3, b:Vector3):Quaternion {
  const x=a.normalizeToNew(), y=b.normalizeToNew(), d=clamp(B.Vector3.Dot(x,y),-1,1);
  if(d>1-EPS) return B.Quaternion.Identity();
  if(d< -1+EPS) {
    const axis=B.Vector3.Cross(x,Math.abs(x.x)<.8?B.Axis.X:B.Axis.Y).normalize();
    return B.Quaternion.RotationAxis(axis,Math.PI);
  }
  const v=B.Vector3.Cross(x,y);
  return new B.Quaternion(v.x,v.y,v.z,1+d).normalize();
}
export function worldPosition(node:TransformNode):Vector3 {node.computeWorldMatrix(true);return node.getAbsolutePosition().clone();}
export function aimDirection(B:RigMathEngine,node:TransformNode,fromWorld:Vector3,toWorld:Vector3,weight=1,maxAngle=Math.PI){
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
  const rotation=jointRotation(node);
  rotation.copyFrom(limited.multiply(rotation).normalize());
  node.computeWorldMatrix(true);
}
export function solveTwoBone(B:RigMathEngine,a:TransformNode,b:TransformNode,c:TransformNode,target:Vector3,pole:Vector3,{weight=1,minFlex=1,maxFlex=155}:TwoBoneOptions={}):number{
  if(weight<=0) return 0;
  let A=worldPosition(a), P=worldPosition(b), C=worldPosition(c);
  const l1=B.Vector3.Distance(A,P),l2=B.Vector3.Distance(P,C);
  if(Math.min(l1,l2)<EPS)return Infinity;
  let dir=target.subtract(A);
  const raw=dir.length();
  if(raw<EPS)dir=C.subtract(A);
  if(dir.length()<EPS)dir=B.Axis.Y.clone();
  dir.normalize();
  const distanceAt=(angle:number)=>Math.sqrt(Math.max(0,l1*l1+l2*l2+2*l1*l2*Math.cos(angle*Math.PI/180)));
  const d=clamp(raw,Math.max(Math.abs(l1-l2)+EPS,distanceAt(maxFlex)),Math.min(l1+l2-EPS,distanceAt(minFlex)));
  let side=pole.subtract(A);side.subtractInPlace(dir.scale(B.Vector3.Dot(side,dir)));
  if(side.length()<EPS){side=P.subtract(A);side.subtractInPlace(dir.scale(B.Vector3.Dot(side,dir)));}
  if(side.length()<EPS)side=B.Vector3.Cross(dir,Math.abs(dir.y)<.8?B.Axis.Y:B.Axis.X);
  side.normalize();
  const projection=(l1*l1+d*d-l2*l2)/(2*d);
  const mid=A.add(dir.scale(projection)).add(side.scale(Math.sqrt(Math.max(0,l1*l1-projection*projection))));
  const end=A.add(dir.scale(d));
  const qa=jointRotation(a),qb=jointRotation(b),oldA=qa.clone(),oldB=qb.clone();
  aimDirection(B,a,P.subtract(A),mid.subtract(A));
  P=worldPosition(b);C=worldPosition(c);
  aimDirection(B,b,C.subtract(P),end.subtract(P));
  if(weight<1){
    qa.copyFrom(B.Quaternion.Slerp(oldA,qa,weight));
    qb.copyFrom(B.Quaternion.Slerp(oldB,qb,weight));
  }
  return B.Vector3.Distance(worldPosition(c),target);
}
