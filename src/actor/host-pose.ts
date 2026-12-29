// Explicit host-owned animation/pose sampling, separate from visual physics.
// Invalid input cannot partially mutate the rig or its diagnostic state.
import type { ActorBinding } from "./actor-binding.mjs";
import type { LocalPose, LocalTransform } from "./character-rig.mjs";
import type { ActorJointName } from "./rig-profile.mjs";
import { clamp } from "./rig-math.mjs";
import {
  copyRotationCatalog, finiteTuple, isRecord, sameJointOrder, sampleCombatClip,
  unitRotation, type CatalogClip, type RotationCatalog, type RotationEngine,
  type RotationTuple,
} from "./rotation-catalog.mjs";
export const ACTOR_POSE_FORMAT = "mimico.actor-local-pose/v1";
export const ACTOR_ROTATION_POSE_FORMAT = "mimico.actor-rotation-pose/v1";
export interface ActorLocalPoseInput {
  readonly format: typeof ACTOR_POSE_FORMAT;
  readonly joints: readonly ActorJointName[];
  readonly pose: LocalPose;
}
export interface ActorRotationPoseInput {
  readonly format: typeof ACTOR_ROTATION_POSE_FORMAT;
  readonly joints: readonly ActorJointName[];
  readonly rotations: readonly RotationTuple[];
}
export type HostPoseInput = ActorLocalPoseInput | ActorRotationPoseInput;
export type HostClipSource = "auto" | "native" | "combat";
export interface HostClipOptions { readonly source?: HostClipSource; }
export type HostPoseDiagnostics =
  | { readonly kind: "initial"; readonly id: null; readonly seconds: null }
  | { readonly kind: "pose"; readonly id: HostPoseInput["format"]; readonly seconds: null }
  | { readonly kind: "native"; readonly id: string; readonly seconds: number }
  | { readonly kind: "combat"; readonly id: string; readonly canonical: string; readonly seconds: number };
export interface HostClipIds {
  readonly native: readonly string[];
  readonly combat: readonly string[];
  readonly aliases: readonly string[];
}
export interface HostPoseSource {
  setCatalog(catalog: RotationCatalog): void;
  applyPose(input: HostPoseInput): void;
  sampleClip(id: string, seconds: number, options?: HostClipOptions): void;
  diagnostics(): HostPoseDiagnostics;
  receiveClip(): CatalogClip | null;
  clipIds(): HostClipIds;
}
type MutableTransform = { -readonly [K in keyof LocalTransform]: LocalTransform[K] };
function copyTransform(v: LocalTransform): MutableTransform { return [...v]; }
/** Pure calibrated validation shared by Actor commands and the local replay
 * importer. Validating a file does not touch any live rig or physics. */
export function createLocalPoseValidator(names: readonly ActorJointName[], rest: LocalPose): (pose: unknown) => LocalPose {
  // Source joint local units are asset-relative. Bound an explicit hip offset
  // by one calibrated leg length, independent of world/unit conversion.
  const leg: readonly ActorJointName[] = ["LeftUpLeg", "LeftLeg", "LeftFoot"];
  const hipLimit = leg.reduce((d, k) => d + Math.hypot(...rest[names.indexOf(k)].slice(0, 3)), 0);
  return function validateLocal(pose: unknown): LocalPose {
    if (!Array.isArray(pose) || pose.length !== names.length) throw Error("Invalid host pose joint count");
    return names.map((key, i) => {
      const v: unknown = pose[i], r = rest[i];
      if (!finiteTuple(v, 10) || !unitRotation(v.slice(3, 7))) throw Error("Invalid host joint transform " + key);
      if (v.slice(7).some((s, j) => s <= 0 || Math.abs(s - r[j + 7]) > Math.max(.0001, Math.abs(r[j + 7]) * .001))) {
        throw Error("Host pose changes calibrated scale " + key);
      }
      const delta = Math.hypot(...v.slice(0, 3).map((x, j) => x - r[j]));
      const limit = key === "Hips" ? hipLimit : Math.max(.001, Math.hypot(...r.slice(0, 3)) * .01);
      if (delta > limit) throw Error("Host pose changes calibrated local translation " + key);
      return [v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9]];
    });
  };
}
export function createHostPoseSource(B: RotationEngine, binding: ActorBinding, initialCatalog: RotationCatalog | null = null): HostPoseSource {
  const rig = binding.rig, names = [...rig.names], rest = rig.rest.map(copyTransform),
    indexes = new Map(names.map((name, i) => [binding.joints.get(name), i]));
  const validateLocal = createLocalPoseValidator(names, rest);
  let library = initialCatalog ? copyRotationCatalog(initialCatalog, names) : null;
  let last: HostPoseDiagnostics = Object.freeze({ kind: "initial", id: null, seconds: null });
  const restPose = () => rest.map(copyTransform);
  function applyRotations(rotations: unknown): void {
    if (!Array.isArray(rotations) || rotations.length !== names.length || names.some((_, i) => !unitRotation(rotations[i]))) {
      throw Error("Invalid host rotation pose");
    }
    const result = restPose();
    // Above checks every index including sparse input; only mutate the new pose.
    for (let i = 0; i < names.length; i++) {
      const q = rotations[i] as RotationTuple;
      result[i][3]=q[0]; result[i][4]=q[1]; result[i][5]=q[2]; result[i][6]=q[3];
    }
    rig.apply(result);
  }
  function applyPose(input: unknown): void {
    if (!isRecord(input) || !sameJointOrder(input.joints, names)) throw Error("Host pose joint order mismatch");
    if (input.format === ACTOR_ROTATION_POSE_FORMAT) applyRotations(input.rotations);
    else if (input.format === ACTOR_POSE_FORMAT) rig.apply(validateLocal(input.pose));
    else throw Error("Unsupported host pose format");
    last = Object.freeze({ kind: "pose", id: input.format, seconds: null });
  }
  function sampleClip(id: string, seconds: number, { source = "auto" }: HostClipOptions = {}): void {
    if (typeof id !== "string" || !id || !Number.isFinite(seconds) || !["auto", "native", "combat"].includes(source)) {
      throw Error("Invalid host clip selection");
    }
    // Both namespaces may contain ‘punch’. Auto prefers supplied combat data.
    const canonical = library?.aliases[id]?.clip ?? id, combat = library?.clips[canonical];
    if (source === "combat" || (source === "auto" && combat)) {
      if (!combat) throw Error("Unknown host combat clip " + id);
      const t = clamp(seconds, 0, combat.duration);
      applyRotations(sampleCombatClip(B, combat, t).map(v => v.asArray()));
      last = Object.freeze({ kind: "combat", id, canonical, seconds: t });
      return;
    }
    if (id === "Bind pose") {
      applyRotations(rest.map(v => v.slice(3, 7)));
      last = Object.freeze({ kind: "native", id, seconds: 0 });
      return;
    }
    const clip = binding.clips.get(id);
    if (!clip) throw Error("Unknown host native clip " + id);
    const fps = clip.targetedAnimations[0]?.animation.framePerSecond ?? 60;
    if (!Number.isFinite(clip.from) || !Number.isFinite(clip.to) || clip.to < clip.from || !Number.isFinite(fps) || fps <= 0) {
      throw Error("Invalid native clip timing " + id);
    }
    const duration = (clip.to - clip.from) / fps, t = clamp(seconds, 0, duration);
    const q = rest.map(v => v.slice(3, 7));
    // Only rotations: source translation/scale channels remain a lab feature.
    for (const { animation, target } of clip.targetedAnimations) {
      if (animation.targetProperty !== "rotationQuaternion") continue;
      const i = indexes.get(target);
      if (i === undefined) throw Error("Native animation target escaped actor binding");
      if (!Number.isFinite(animation.framePerSecond) || animation.framePerSecond <= 0) throw Error("Invalid native clip channel timing");
      const value: unknown = animation.evaluate(clamp(clip.from + t * animation.framePerSecond, clip.from, clip.to));
      // Babylon's evaluate has dynamic return type; narrow at the actual boundary.
      const raw: unknown = typeof value === "object" && value !== null && "asArray" in value && typeof value.asArray === "function"
        ? value.asArray() : null;
      if (!finiteTuple(raw, 4) || Math.hypot(...raw) < 1e-8) throw Error("Invalid native clip rotation " + id);
      q[i] = B.Quaternion.FromArray(raw).normalize().asArray();
    }
    applyRotations(q);
    last = Object.freeze({ kind: "native", id, seconds: t });
  }
  return Object.freeze({
    setCatalog(catalog: RotationCatalog) { library = copyRotationCatalog(catalog, names); },
    applyPose,
    sampleClip,
    diagnostics: () => last,
    receiveClip: () => library?.clips.receive ?? null,
    clipIds() {
      return Object.freeze({
        native: Object.freeze(["Bind pose", ...binding.clips.keys()]),
        combat: Object.freeze(library ? Object.keys(library.clips) : []),
        aliases: Object.freeze(library ? Object.keys(library.aliases) : []),
      });
    },
  });
}
