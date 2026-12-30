// Public reusable actor boundary. The host supplies assets, world and inputs.
export {createVisualActor,ACTOR_FIXED_DT,type ActorEnvironment,type VisualActorEngine} from "./visual-actor.mjs";
export {createActorBinding,cloneActorBinding,validateActorBinding,ACTOR_JOINT_NAMES,type ActorAsset,type ActorBinding,type BindingEngine} from "./actor-binding.mjs";
export {ACTOR_POSE_FORMAT,ACTOR_ROTATION_POSE_FORMAT,type HostPoseInput,type HostClipOptions,type HostClipIds,type HostPoseDiagnostics} from "./host-pose.mjs";
export {LAYERS,TRACKING_PROFILE_DEFAULT,TRACKING_PROFILE_SOFT_ARMS,type TrackingProfile,type TrackingRegion,type VisualMembershipLayer,type VisualProxyKey} from "./visual-physics-profile.mjs";
export {authorVisualRig,type AuthoredVisualRig,type VisualRigAuthorOptions} from "./visual-rig-authoring.mjs";
export type {VisualActor,ActorDiagnostics,ActorOnHitResult,ActorGloveEquipment} from "./actor-api.mjs";
export type {VisualHitCueInput,VisualHitRegion,WorldVector} from "./visual-hit-cue.mjs";
export {VISUAL_REACTION_STYLES,type ActorHitStatus,type VisualReactionOptions,type VisualReactionStyle} from "./expressive-visual-ragdoll.mjs";
export type {RotationCatalog,RotationClip} from "./rotation-catalog.mjs";
export {createBoxingGloves,createGloveContactLog,type BoxingGloves,type GloveSlotSnapshot,type GloveContactRecord} from "./boxing-gloves.mjs";
export {createVisualContactLifecycle,type VisualContact,type VisualContactEndpoint} from "./visual-contacts.mjs";

// Asset adapters can construct the complete typed maps without deep imports.
import {CONTROL_NAMES} from "./rig-profile.mjs";
export const ACTOR_CONTROL_NAMES=Object.freeze([...CONTROL_NAMES]);
export type {ActorJointName,ActorControlName} from "./rig-profile.mjs";
export type {ActorClip,ActorClipChannel} from "./character-rig.mjs";
