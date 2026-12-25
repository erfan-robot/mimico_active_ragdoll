// Canonical 33-joint asset profile. Keys are independent of engine node names.
export const JOINT_PARENTS = Object.freeze({
  "Hips": null,
  "Spine": "Hips",
  "Spine1": "Spine",
  "Spine2": "Spine1",
  "Neck": "Spine2",
  "Head": "Neck",
  "HeadTop_End": "Head",
  "LeftShoulder": "Spine2",
  "LeftArm": "LeftShoulder",
  "LeftForeArm": "LeftArm",
  "LeftHand": "LeftForeArm",
  "LeftHandIndex1": "LeftHand",
  "LeftHandIndex2": "LeftHandIndex1",
  "LeftHandIndex3": "LeftHandIndex2",
  "LeftHandIndex4": "LeftHandIndex3",
  "LeftUpLeg": "Hips",
  "LeftLeg": "LeftUpLeg",
  "LeftFoot": "LeftLeg",
  "LeftToeBase": "LeftFoot",
  "LeftToe_End": "LeftToeBase",
  "RightShoulder": "Spine2",
  "RightArm": "RightShoulder",
  "RightForeArm": "RightArm",
  "RightHand": "RightForeArm",
  "RightHandIndex1": "RightHand",
  "RightHandIndex2": "RightHandIndex1",
  "RightHandIndex3": "RightHandIndex2",
  "RightHandIndex4": "RightHandIndex3",
  "RightUpLeg": "Hips",
  "RightLeg": "RightUpLeg",
  "RightFoot": "RightLeg",
  "RightToeBase": "RightFoot",
  "RightToe_End": "RightToeBase"
} as const);
export type ActorJointName = keyof typeof JOINT_PARENTS;
export const ACTOR_JOINT_NAMES = Object.freeze((Object.keys(JOINT_PARENTS) as ActorJointName[]).sort());
export const CHAINS = {
  LeftHand: ["LeftArm", "LeftForeArm", "LeftHand"],
  RightHand: ["RightArm", "RightForeArm", "RightHand"],
  LeftFoot: ["LeftUpLeg", "LeftLeg", "LeftFoot"],
  RightFoot: ["RightUpLeg", "RightLeg", "RightFoot"],
} as const satisfies Record<string,readonly [ActorJointName,ActorJointName,ActorJointName]>;
export type LimbName = keyof typeof CHAINS;
export type ActorControlName = LimbName | `${LimbName}Pole` | "HeadLook" | "Hips";
export const LIMB_NAMES = Object.keys(CHAINS) as LimbName[];
export const CONTROL_NAMES:ActorControlName[] = [...LIMB_NAMES.flatMap(k=>[k,`${k}Pole` as const]), "HeadLook","Hips"];
