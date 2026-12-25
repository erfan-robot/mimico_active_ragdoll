// Compile-time contract checks; no runtime engine required.
import type {
  VisualHitCueInput,
  VisualHitRegion,
  VisualHitSubmission,
  WorldVector,
} from "../src/actor/visual-hit-cue.mjs";
import { createVisualHitRouter, validateVisualHitCue } from "../src/actor/visual-hit-cue.mjs";

const direction: WorldVector = [1, 0, 0];
const region: VisualHitRegion = "leftArm";
const cue: VisualHitCueInput = { id: 1, region, directionWorld: direction, intensity: .5 };
const result = validateVisualHitCue(cue);
if (result.ok) {
  const valid: VisualHitRegion = result.cue.region;
  void valid;
  // @ts-expect-error validated cue is readonly
  result.cue.intensity = 0;
}
const routed: VisualHitSubmission = createVisualHitRouter(["A", "B"]).submit("B", cue);
if (routed.ok) {
  const target: string = routed.actorId;
  void target;
}
// @ts-expect-error invalid region is rejected by the public input type
const wrong: VisualHitCueInput = { ...cue, region: "not-a-region" };
// @ts-expect-error directions contain exactly three coordinates
const wrongVector: WorldVector = [1, 2];
void wrong;
void wrongVector;

// Real Babylon type declarations are used at build time only, not imported
// into the browser actor modules. The caller supplies an explicit binding.
import type {ActorAsset, ActorBinding, BindingEngine} from "../src/actor/actor-binding.mjs";
import {createActorBinding, cloneActorBinding} from "../src/actor/actor-binding.mjs";
import type {ActorJointName, ActorControlName} from "../src/actor/rig-profile.mjs";
import type {LocalTransform, LocalPose} from "../src/actor/character-rig.mjs";
import type {Scene} from "babylonjs";

function boundActor(engine:BindingEngine, scene:Scene, asset:ActorAsset):ActorBinding {
  const first=createActorBinding(engine,scene,asset);
  const local:LocalPose=first.rig.capture();
  first.rig.apply(local);
  const joint:ActorJointName="LeftForeArm",control:ActorControlName="LeftHandPole";
  first.joints.get(joint);
  first.controls.get(control);
  // @ts-expect-error a rig is not part of the unbound asset contract
  asset.rig;
  // @ts-expect-error unknown joints are not part of this rig profile
  first.joints.get("LeftElbow");
  // @ts-expect-error unknown control
  first.controls.get("RightArmPole");
  // @ts-expect-error map ownership cannot be changed through the binding contract
  first.joints.clear();
  // @ts-expect-error ten local transform components required
  const malformed:LocalTransform=[1,2,3];
  void malformed;
  return cloneActorBinding(engine,scene,first,"copy");
}
void boundActor;
