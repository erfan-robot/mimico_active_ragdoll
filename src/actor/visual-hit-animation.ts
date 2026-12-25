// A short source-authored visual reaction layer. This never evaluates or
// writes an authoritative rig: consumers compose deltas into visual goals.
import type * as Babylon from "babylonjs";
import type { Quaternion } from "babylonjs";
import { type RotationClip, sampleJointRotation } from "./rotation-catalog.mjs";
import type { VisualHitProxy, VisualHitRegion } from "./visual-hit-cue.mjs";
import type { ActorJointName } from "./rig-profile.mjs";

export type ReactionEngine = Pick<typeof Babylon, "Quaternion" | "Axis">;
export interface ReactionCue {
  readonly region: VisualHitRegion;
  readonly proxy: VisualHitProxy;
  readonly intensity: number;
}
type JointWeights = Readonly<Partial<Record<ActorJointName, number>>>;

export const HIT_REACTION_DURATION = .72;
const MAX_OFFSET_RADIANS = 40 * Math.PI / 180;
const ACCENT_RADIANS = .16;

const regions: Readonly<Record<VisualHitRegion, JointWeights>> = Object.freeze({
  torso: Object.freeze({ Spine2: 1, LeftArm: .35, RightArm: .35 }),
  leftArm: Object.freeze({ LeftArm: 1, LeftForeArm: .82, LeftHand: .45, Spine2: .16 }),
  rightArm: Object.freeze({ RightArm: 1, RightForeArm: .82, RightHand: .45, Spine2: .16 }),
  leftLeg: Object.freeze({ LeftUpLeg: 1, LeftLeg: .82, Spine2: .16 }),
  rightLeg: Object.freeze({ RightUpLeg: 1, RightLeg: .82, Spine2: .16 }),
  // Pinned head is intentionally not a driven region: cosmetic torso fallback.
  head: Object.freeze({ Spine2: .9, LeftArm: .2, RightArm: .2 }),
});
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
// q and -q are the same rotation; keep w >= 0 so angles take the short way.
const shortestForm = (q: Quaternion): Quaternion => q.w < 0 ? q.scaleInPlace(-1) : q;

export function reactionEnvelope(seconds: number, duration = HIT_REACTION_DURATION): number {
  if (!Number.isFinite(seconds) || !Number.isFinite(duration) || duration <= 0 ||
    seconds <= 0 || seconds >= duration) return 0;
  // Smooth onset/recovery, exactly zero at both ends.
  return Math.sin(Math.PI * seconds / duration) ** 2;
}

export function sampleRegionReaction(
  B: ReactionEngine,
  receiveClip: RotationClip,
  joints: readonly string[],
  cue: ReactionCue,
  seconds: number,
  duration = HIT_REACTION_DURATION,
): Map<ActorJointName, Quaternion> {
  const mask = Object.hasOwn(regions, cue?.region) ? regions[cue.region] : null;
  if (!mask || !Number.isFinite(cue.intensity) || cue.intensity < 0 || cue.intensity > 1) {
    throw Error("Invalid visual reaction cue");
  }
  const weights = Object.entries(mask) as [ActorJointName, number][];
  const envelope = reactionEnvelope(seconds, duration) * cue.intensity;
  if (envelope === 0) return new Map(weights.map(([joint]) => [joint, B.Quaternion.Identity()]));

  const progress = clamp01(seconds / duration), time = progress * receiveClip.duration;
  const deltas = new Map<ActorJointName, Quaternion>();
  for (const [joint, weight] of weights) {
    const index = joints.indexOf(joint);
    if (index < 0) throw Error("Missing reaction joint " + joint);
    const start = sampleJointRotation(B, receiveClip, index, 0);
    const sample = sampleJointRotation(B, receiveClip, index, time);
    let delta = shortestForm(start.conjugate().multiply(sample).normalize());
    // Keep the authored rotation as primary source. A small restrained
    // mirrored visual accent on the primary proxy differentiates regions.
    if (joint === cue.proxy) {
      const sign = cue.region.startsWith("left") ? 1 : cue.region.startsWith("right") ? -1 : 1;
      const accent = B.Quaternion.RotationAxis(B.Axis.Z, sign * Math.sin(Math.PI * progress) * ACCENT_RADIANS);
      delta = shortestForm(delta.multiply(accent).normalize());
    }
    const angle = 2 * Math.acos(clamp01(delta.w));
    // At most a modest authored local rotation offset; native constraints
    // still decide the actual visual motion. This is artistic, not gameplay.
    const blend = Math.min(envelope * weight, angle > 1e-8 ? MAX_OFFSET_RADIANS / angle : 1);
    deltas.set(joint, B.Quaternion.Slerp(B.Quaternion.Identity(), delta, blend).normalize());
  }
  return deltas;
}

export function composeVisualReactionGoals<K, G extends { readonly q: Quaternion }>(
  goals: ReadonlyMap<K, G>,
  deltas: ReadonlyMap<K, Quaternion>,
): Map<K, G> {
  const output = new Map(goals);
  for (const [joint, delta] of deltas) {
    const goal = goals.get(joint);
    if (goal) output.set(joint, { ...goal, q: goal.q.multiply(delta).normalize() });
  }
  return output;
}
