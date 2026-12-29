// Typed native resource contract. Source rig nodes and host bodies are borrowed;
// only the visual controller owns these bodies, shapes and constraints.
import type * as Babylon from "babylonjs";
import type {PhysicsBody, PhysicsShape, Physics6DoFConstraint, Quaternion, TransformNode, Vector3} from "babylonjs";
import type {LimbName} from "./rig-profile.mjs";
import type {GeometryEngine} from "./visual-geometry.mjs";
import {rad} from "./visual-geometry.mjs";
import type {VisualPhysicsLink, VisualProxyKey} from "./visual-physics-profile.mjs";

export type NativeVisualEngine = GeometryEngine & Pick<typeof Babylon,
  "TransformNode" | "PhysicsBody" | "PhysicsShapeBox" | "PhysicsShapeSphere" | "PhysicsShapeCapsule" |
  "PhysicsMotionType" | "PhysicsPrestepType" | "PhysicsConstraintAxis" | "Physics6DoFConstraint">;

export interface NativeVisualItem {
  readonly key:VisualProxyKey;
  readonly node:TransformNode;
  readonly body:PhysicsBody;
  shape:PhysicsShape;
  readonly link:VisualPhysicsLink|null;
  readonly follower:boolean;
  readonly neutralQ:Quaternion|null;
  readonly inertia:Vector3;
  readonly inertiaQ:Quaternion;
  readonly mass:number;
  readonly com:Vector3;
  endpoint?:LimbName;
  endLocal?:Vector3;
  previousEndTarget?:Vector3|null;
}
export interface NativeEndpointItem extends NativeVisualItem {
  endpoint:LimbName;
  endLocal:Vector3;
}
export type NativeVisualConstraint = Physics6DoFConstraint;

// Coincident linear axes stay locked. Use authored calibrated directional
// limits when present; otherwise preserve the original symmetric radian limit.
export function nativeConstraintLimits(B:Pick<NativeVisualEngine,"PhysicsConstraintAxis">,link:VisualPhysicsLink) {
  const A=B.PhysicsConstraintAxis;
  const limits=[A.LINEAR_X,A.LINEAR_Y,A.LINEAR_Z].map(axis=>({axis,minLimit:0,maxLimit:0}));
  for(const [i,axis] of [A.ANGULAR_X,A.ANGULAR_Y,A.ANGULAR_Z].entries()){
    const range=link.angularLimits?.[i];
    limits.push({axis,minLimit:range?rad(range[0]):-link.limit,maxLimit:range?rad(range[1]):link.limit});
  }
  return limits;
}
