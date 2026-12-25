// Canonical visual physics profile. These masks intentionally keep gameplay
// bodies and cosmetic physics in distinct layers. No native engine imported.
import type { ActorJointName } from "./rig-profile.mjs";

export const LAYERS = Object.freeze({
  GAMEPLAY: 1,
  GAMEPLAY_WORLD: 2,
  VISUAL: 4,
  VISUAL_WORLD: 8,
  VISUAL_PARTNER: 16,
} as const);
export type CollisionLayer = typeof LAYERS[keyof typeof LAYERS];
export type VisualMembershipLayer = typeof LAYERS.VISUAL | typeof LAYERS.VISUAL_PARTNER;
export const VIS_PREFIX = "VIS_";
export const PHY_PREFIX = "PHY_";
export type Side = "Left" | "Right";
export type VisualProxyKey = "Hips" | "Spine2" | "Head" |
  `${Side}${"Arm" | "ForeArm" | "Hand" | "UpLeg" | "Leg"}`;
export interface VisualSegmentDefinition {
  readonly key: VisualProxyKey;
  readonly parent: VisualProxyKey | null;
  readonly from: ActorJointName;
  readonly to: ActorJointName;
  readonly radius: number;
  readonly mass: number;
  readonly limit: number;
  readonly sphere?: boolean;
  readonly follower?: boolean;
}
export type BodyVector = readonly [number, number, number];
export type BodyQuaternion = readonly [number, number, number, number];
export interface CapsuleShape {
  readonly kind: "capsule";
  readonly a: BodyVector;
  readonly b: BodyVector;
  readonly radius: number;
}
export interface SphereShape {
  readonly kind: "sphere";
  readonly center: BodyVector;
  readonly radius: number;
}
export type VisualProxyShape = CapsuleShape | SphereShape;
export type AngularRange = readonly [number, number];
export type AngularLimits = readonly [AngularRange, AngularRange, AngularRange];
export interface VisualPhysicsLink {
  readonly parent: VisualProxyKey;
  readonly pivotA: BodyVector;
  axisA: BodyVector;
  axisB: BodyVector;
  perpAxisA: BodyVector;
  perpAxisB: BodyVector;
  readonly limit: number;
  angularLimits?: AngularLimits;
  jointType?: "elbow" | "knee" | "wrist";
  neutralRotation?: BodyQuaternion;
  servoScale?: number;
  dampingScale?: number;
}
export interface VisualPhysicsMetadata {
  readonly joint: VisualProxyKey;
  readonly shape: VisualProxyShape;
  readonly link: VisualPhysicsLink | null;
  readonly mass: number;
  readonly motion: "visualFollower" | "dynamic" | "animated";
}

const sides: readonly Side[] = ["Left", "Right"];
export const SEGMENTS: readonly VisualSegmentDefinition[] = Object.freeze([
  {key:"Hips",parent:null,from:"Hips",to:"Spine",radius:.125,mass:4,limit:0},
  {key:"Spine2",parent:"Hips",from:"Spine1",to:"Neck",radius:.135,mass:3,limit:.65},
  {key:"Head",parent:null,from:"Head",to:"HeadTop_End",radius:.40,mass:2.6,limit:0,sphere:true,follower:true},
  ...sides.flatMap((side): VisualSegmentDefinition[] => [
    {key:`${side}Arm`,parent:"Spine2",from:`${side}Arm`,to:`${side}ForeArm`,radius:.065,mass:.65,limit:2.2},
    {key:`${side}ForeArm`,parent:`${side}Arm`,from:`${side}ForeArm`,to:`${side}Hand`,radius:.055,mass:.48,limit:2.2},
    // Mimico's long mitten-shaped hand fits a capsule from wrist through Index4.
    {key:`${side}Hand`,parent:`${side}ForeArm`,from:`${side}Hand`,to:`${side}HandIndex4`,radius:.065,mass:.18,limit:.85},
    {key:`${side}UpLeg`,parent:"Hips",from:`${side}UpLeg`,to:`${side}Leg`,radius:.095,mass:1.25,limit:1.75},
    {key:`${side}Leg`,parent:`${side}UpLeg`,from:`${side}Leg`,to:`${side}Foot`,radius:.075,mass:.9,limit:2.2},
  ]),
]);
// Skylab neutral body posture (NASA SP-3000): interior angles 122° elbow,
// 128° hip and 133° knee. These become flexion angles, NOT range limits.
// The shoulders are adapted for Mimico; the neck and head remain original.
export const NEUTRAL_PROFILE = Object.freeze({
  elbowFlex:58,hipFlex:52,kneeFlex:47,shoulderForward:36,
  shoulderAbduction:15,hipAbduction:8,headPitch:0,defaultBlend:.15,
} as const);
export const ENDPOINT_PROFILE = Object.freeze({
  hands:.9,feet:.97,handSlack:.025,footSlack:.015,
} as const);
