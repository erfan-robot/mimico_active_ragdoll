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

// Host motion APIs preserve exact pose formats, native and combat namespaces,
// and readonly catalog/diagnostic contracts.
import {
  ACTOR_POSE_FORMAT,
  ACTOR_ROTATION_POSE_FORMAT,
  createHostPoseSource,
  type HostPoseInput,
  type HostPoseDiagnostics,
} from "../src/actor/host-pose.mjs";
import type { RotationCatalog, RotationTuple } from "../src/actor/rotation-catalog.mjs";
function hostPoseContract(engine: BindingEngine, bound: ActorBinding, catalog: RotationCatalog) {
  const host = createHostPoseSource(engine, bound, catalog);
  const local: HostPoseInput = { format: ACTOR_POSE_FORMAT, joints: bound.rig.names, pose: bound.rig.capture() };
  const rotations: readonly RotationTuple[] = bound.rig.capture().map(v=>[v[3],v[4],v[5],v[6]]);
  const rotated: HostPoseInput = { format: ACTOR_ROTATION_POSE_FORMAT, joints: bound.rig.names, rotations };
  host.applyPose(local);
  host.applyPose(rotated);
  host.sampleClip("Walk", .5, {source:"native"});
  host.sampleClip("punch", .5, {source:"combat"});
  host.setCatalog(catalog);
  const last:HostPoseDiagnostics = host.diagnostics();
  if(last.kind==="combat"){const canonical:string=last.canonical;void canonical;}
  // @ts-expect-error unsupported motion namespace
  host.sampleClip("punch", .1, {source:"ragdoll"});
  // @ts-expect-error invalid quaternion tuple length
  host.applyPose({format:ACTOR_ROTATION_POSE_FORMAT,joints:bound.rig.names,rotations:[[0,0,1]]});
  // @ts-expect-error source metadata must not be mutated through returned clip
  host.receiveClip()!.duration=4;
  // @ts-expect-error pose data is readonly
  catalog.clips.punch.frames[0][0]=42;
}
void hostPoseContract;

import type { CapsuleShape, VisualProxyShape, VisualProxyKey, VisualMembershipLayer, VisualSegmentDefinition } from "../src/actor/visual-physics-profile.mjs";
import { LAYERS, SEGMENTS } from "../src/actor/visual-physics-profile.mjs";
import { endpointInBody, type GeometryEngine } from "../src/actor/visual-geometry.mjs";
function physicsProfileContract(engine: GeometryEngine) {
  const visual:VisualMembershipLayer=LAYERS.VISUAL;
  const proxy:VisualProxyKey="LeftForeArm";
  const segment:VisualSegmentDefinition=SEGMENTS[0];
  const capsule:CapsuleShape={kind:"capsule",a:[0,0,0],b:[0,0,1],radius:.1};
  const shape:VisualProxyShape={kind:"sphere",center:[0,0,0],radius:.4};
  endpointInBody(engine,capsule);
  // @ts-expect-error a sphere does not supply a capsule axis
  endpointInBody(engine,shape);
  // @ts-expect-error gameplay membership isn't cosmetic membership
  const gameplay:VisualMembershipLayer=LAYERS.GAMEPLAY;
  // @ts-expect-error the ankle is an endpoint, not a native visual proxy
  const invalidProxy:VisualProxyKey="LeftFoot";
  // @ts-expect-error calibrated segment values are readonly
  segment.mass=9;
  void [visual,proxy,gameplay,invalidProxy];
}
void physicsProfileContract;

import { composeVisualReactionGoals, type ReactionCue } from "../src/actor/visual-hit-animation.mjs";
import { createVisualImpulseGate, type ImpulseTarget } from "../src/actor/visual-hit-impulse.mjs";
function visualResponseContract(ragdoll: ImpulseTarget) {
  const applied = createVisualImpulseGate().apply(ragdoll, {});
  if (!applied.ok) {
    // @ts-expect-error a rejection carries no magnitude
    applied.magnitude;
  }
  // @ts-expect-error unknown reaction region
  const bad: ReactionCue = { region: "tail", proxy: "Spine2", intensity: 1 };
  // @ts-expect-error every goal needs a rotation
  composeVisualReactionGoals(new Map([["Spine2", {}]]), new Map());
  void bad;
}
void visualResponseContract;

import {authorVisualRig, type VisualRigAuthorEngine, type AuthoredVisualRig, type AuthoredPhysicsProxy} from "../src/actor/visual-rig-authoring.mjs";
function authoringContract(engine:VisualRigAuthorEngine,scene:Scene,bound:ActorBinding) {
  const built:AuthoredVisualRig=authorVisualRig(engine,scene,bound.rig,{prefix:"Actor_",createFloor:false});
  const proxy:AuthoredPhysicsProxy|undefined=built.physicsNodes.get("LeftForeArm");
  const metadata=proxy?.metadata.visualPhysics;
  if(metadata?.shape.kind==="capsule"){
    const axisEnd:readonly [number,number,number]=metadata.shape.b;
    void axisEnd;
    // @ts-expect-error a capsule has no sphere center
    metadata.shape.center;
  }
  // @ts-expect-error unsupported visual proxy (foot is an endpoint)
  built.physicsNodes.get("LeftFoot");
  // @ts-expect-error invalid option type
  authorVisualRig(engine,scene,bound.rig,{createFloor:"false"});
  // @ts-expect-error cannot access floor metadata without checking for null
  built.floorNode.metadata.visualFloor;
}
void authoringContract;

import {ActiveVisualRagdoll, type NativeVisualOptions} from "../src/actor/active-visual-ragdoll.mjs";
import {nativeConstraintLimits, type NativeVisualEngine, type NativeVisualItem} from "../src/actor/visual-native-resources.mjs";
import type {VisualPhysicsLink} from "../src/actor/visual-physics-profile.mjs";
function nativeVisualContract(engine:NativeVisualEngine,scene:Scene,bound:ActorBinding,link:VisualPhysicsLink) {
  const visual = new ActiveVisualRagdoll(engine,scene,bound.rig,{visualLayer:LAYERS.VISUAL,peerLayer:LAYERS.VISUAL_PARTNER});
  const item:NativeVisualItem|undefined=visual.items[0];
  const bodyMass:number|undefined=item?.mass;void bodyMass;
  nativeConstraintLimits(engine,link);
  visual.endpointItems.get("LeftFoot");
  visual.beforeStep(1/60);
  // @ts-expect-error a gameplay collision layer may never be used for native visual bodies
  const invalidMask:NativeVisualOptions={visualLayer:LAYERS.GAMEPLAY};
  // @ts-expect-error an elbow is not an endpoint
  visual.endpointItems.get("LeftForeArm");
  // @ts-expect-error timestep must be numeric
  visual.beforeStep("1/60");
  void invalidMask;
}
void nativeVisualContract;

import {ExpressiveVisualRagdoll,createActorHitController,type ActorHitStatus,type VisualReactionOptions} from "../src/actor/expressive-visual-ragdoll.mjs";
function expressiveVisualContract(engine:NativeVisualEngine,scene:Scene,bound:ActorBinding){
  const visual=new ExpressiveVisualRagdoll(engine,scene,bound.rig);
  const controller=createActorHitController("actor",visual);
  const options:VisualReactionOptions=controller.setOptions({slack:false});
  const status:ActorHitStatus=controller.status();
  controller.submit({id:1,region:"head",intensity:.5,directionWorld:[1,0,0]});
  const routedCue=controller.take();
  if(routedCue)visual.beginVisualHit(routedCue,null,options);
  visual.endpointWeight("RightHand");
  if(status.contact){const tick:number=status.contact.tick;void tick;}
  // @ts-expect-error a gameplay/body collider cannot replace the expressive visual actor
  createActorHitController("actor",{enabled:true,needsReset:false});
  // @ts-expect-error a malformed cue is not a validated reaction command
  visual.beginVisualHit({id:1},null,options);
  // @ts-expect-error reaction options are booleans
  controller.setOptions({impulse:1});
  // @ts-expect-error not an endpoint
  visual.endpointWeight("RightForeArm");
  // @ts-expect-error status is a frozen snapshot
  status.progress=1;
}
void expressiveVisualContract;

// Strongly typed public entrypoint; only the host drives pose and clock.
import {createVisualActor, type ActorEnvironment, type VisualActorEngine,
  type VisualActor,type ActorOnHitResult,type ActorDiagnostics} from "../src/actor/index.mjs";
function publicActorContract(engine:VisualActorEngine,environment:ActorEnvironment,binding:ActorBinding) {
  const actor:VisualActor=createVisualActor(engine,environment,binding);
  const chain:VisualActor=actor.enable().reset().disable().enable();
  const result:ActorOnHitResult=chain.onHit(cue);
  if(!result.ok&&result.reason==="step-in-progress"){void result.reason;}
  const snapshot:ActorDiagnostics=actor.diagnostics();
  const options=actor.setVisualHitOptions({slack:false});
  const style:"grounded"|"playful"=actor.setReactionStyle("playful");
  void style;
  // @ts-expect-error unknown visual style
  actor.setReactionStyle("unbounded");
  const profile=actor.setTrackingProfile({torso:1,arms:.65,legs:1});
  // @ts-expect-error a complete profile is required
  actor.setTrackingProfile({arms:.7});
  // @ts-expect-error returned profile is immutable
  profile.arms=1;
  void profile;
  actor.sampleHostClip("Walk",0);
  actor.beforeStep();actor.afterStep();
  actor.dispose();
  // @ts-expect-error a visual actor does not accept a gameplay collider layer
  createVisualActor(engine,{...environment,visualMembership:LAYERS.GAMEPLAY},binding);
  // @ts-expect-error pose sampling requires seconds
  actor.sampleHostClip("Walk");
  // @ts-expect-error reject malformed region at the public typed boundary
  actor.onHit({...cue,region:"invalid-region"});
  // @ts-expect-error public direction must contain three coordinates
  actor.setHeadClearance(.5,[1,0]);
  // @ts-expect-error immutable diagnostic snapshot
  snapshot.completedSteps=0;
  // @ts-expect-error a fixed-step command returns no actor
  actor.beforeStep().reset();
  void [snapshot,options];
}
void publicActorContract;
