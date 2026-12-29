// Public host-owned lifecycle of the reusable cosmetic actor. Interface only:
// no game state, host simulation, UI or native engine initialization.
import type {HostClipIds,HostClipOptions,HostPoseDiagnostics,HostPoseInput} from "./host-pose.mjs";
import type {RotationCatalog} from "./rotation-catalog.mjs";
import type {ActorHitStatus,ActorHitSubmission,VisualReactionOptions,VisualReactionStyle} from "./expressive-visual-ragdoll.mjs";
import type {VisualHitCueInput,WorldVector} from "./visual-hit-cue.mjs";

import type {TrackingProfile} from "./visual-physics-profile.mjs";

export type ActorOnHitResult = ActorHitSubmission | Readonly<{ok:false;reason:"step-in-progress"}>;
export interface ActorDiagnostics {
  readonly id:string;
  readonly enabled:boolean;
  readonly disposed:boolean;
  readonly pendingStep:boolean;
  readonly completedSteps:number;
  readonly bodies:number;
  readonly constraints:number;
  readonly visualNodes:number;
  readonly proxyNodes:number;
  readonly ownsVisualNodes:boolean;
  readonly stepMs:number;
  readonly error:number;
  readonly source:HostPoseDiagnostics;
  readonly reaction:ActorHitStatus;
}
export interface ActorGloveEquipment {
  setEquipped(enabled:boolean):void;
  setVisible(visible:boolean):void;
  slots():readonly import("./boxing-gloves.mjs").GloveSlotSnapshot[];
}
export interface VisualActor {
  readonly id:string;
  readonly gloves?:ActorGloveEquipment;
  enable():VisualActor;
  reset():VisualActor;
  setHostCatalog(catalog:RotationCatalog):VisualActor;
  applyHostPose(pose:HostPoseInput):VisualActor;
  sampleHostClip(id:string,seconds:number,options?:HostClipOptions):VisualActor;
  hostClipIds():HostClipIds;
  onHit(cue:VisualHitCueInput):ActorOnHitResult;
  setVisualHitOptions(options?:Partial<VisualReactionOptions>|null):VisualReactionOptions;
  getVisualHitOptions():VisualReactionOptions;
  setReactionStyle(style:VisualReactionStyle):VisualReactionStyle;
  getReactionStyle():VisualReactionStyle;
  setTrackingProfile(profile:TrackingProfile):TrackingProfile;
  getTrackingProfile():TrackingProfile;
  setTransitionSmoothing(enabled:boolean):boolean;
  getTransitionSmoothing():boolean;
  visualHitStatus():ActorHitStatus;
  setHeadClearance(amount:number,directionWorld:WorldVector):VisualActor;
  beforeStep(dt?:number):void;
  afterStep():void;
  disable():VisualActor;
  dispose():void;
  diagnostics():ActorDiagnostics;
}
