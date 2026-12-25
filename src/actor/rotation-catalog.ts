// Canonical rotation-only animation data and sampling. No fetch, asset URLs,
// lab UI, native physics or world-root movement. The host injects Babylon.
import type { Quaternion } from "babylonjs";
import type { CharacterRig } from "./character-rig.mjs";
import type { RigMathEngine } from "./rig-math.mjs";
import { jointRotation } from "./rig-math.mjs";
export const ROTATION_CLIP_FORMAT = "mimico.combat-rotation-clip/v1";
export const ROTATION_CATALOG_FORMAT = "mimico.combat-catalog/v1";
export type RotationTuple = readonly [number, number, number, number];
export interface RotationClip {
  readonly fps: number;
  readonly duration: number;
  readonly frames: readonly (readonly number[])[];
  readonly source?: string;
  readonly sourceSHA256?: string;
}
export interface CatalogClip extends RotationClip {
  readonly source: string;
  readonly sourceSHA256: string;
}
export interface ClipAlias {
  readonly clip: string;
  readonly source: string;
  readonly sourceSHA256: string;
}
export interface RotationCatalog {
  readonly format: typeof ROTATION_CATALOG_FORMAT;
  readonly joints: readonly string[];
  readonly sourceArchiveSHA256: string;
  readonly clips: Readonly<Record<string, CatalogClip>>;
  readonly aliases: Readonly<Record<string, ClipAlias>>;
}
export type RotationEngine = Pick<RigMathEngine, "Quaternion">;
const hashPattern = /^[0-9a-f]{64}$/;
const clipIdPattern = /^[a-z][a-z0-9-]*$/;
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
export function sameJointOrder(value: unknown, names: readonly string[]): boolean {
  return Array.isArray(value) && value.length === names.length &&
    names.every((name, i) => value[i] === name);
}
export function finiteTuple(value: unknown, length: number): value is number[] {
  return Array.isArray(value) && value.length === length &&
    Array.from(value).every((x) => typeof x === "number" && Number.isFinite(x));
}
export function unitRotation(value: unknown): value is RotationTuple {
  return finiteTuple(value, 4) && Math.abs(Math.hypot(...value) - 1) <= .001;
}
const isHash = (value: unknown): value is string =>
  typeof value === "string" && hashPattern.test(value);
function validateClip(value: unknown, names: readonly string[], id: string): asserts value is RotationClip {
  if (
    !isRecord(value) || typeof value.fps !== "number" || !Number.isFinite(value.fps) ||
    value.fps <= 0 || value.fps > 120 || !Array.isArray(value.frames) ||
    value.frames.length < 2 || value.frames.length > 36001 ||
    typeof value.duration !== "number" || !Number.isFinite(value.duration) ||
    Math.abs(value.duration - (value.frames.length - 1) / value.fps) > 1e-6 ||
    (value.source !== undefined && typeof value.source !== "string") ||
    (value.sourceSHA256 !== undefined && typeof value.sourceSHA256 !== "string")
  ) throw Error("Invalid clip " + id);
  for (const frame of value.frames) {
    if (!finiteTuple(frame, names.length * 4)) throw Error("Invalid clip frame " + id);
    for (let i = 0; i < frame.length; i += 4) {
      if (!unitRotation(frame.slice(i, i + 4))) throw Error("Invalid clip quaternion " + id);
    }
  }
}
export function validateCombatClips(data: unknown, names: readonly string[]): Readonly<Record<string, RotationClip>> {
  if (!isRecord(data) || data.format !== ROTATION_CLIP_FORMAT ||
    !sameJointOrder(data.joints, names) || !isRecord(data.clips)) {
    throw Error("Combat clip rig or format mismatch");
  }
  for (const [id, clip] of Object.entries(data.clips)) validateClip(clip, names, id);
  if (!Object.hasOwn(data.clips, "punch") || !Object.hasOwn(data.clips, "receive")) {
    throw Error("Missing required combat preview clips");
  }
  // The legacy loader keeps the supplied clip identity; the actor separately
  // copies and freezes the catalog before accepting it as a pose source.
  return data.clips as Readonly<Record<string, RotationClip>>;
}
export function copyRotationCatalog(catalog: unknown, names: readonly string[]): RotationCatalog {
  if (!isRecord(catalog) || catalog.format !== ROTATION_CATALOG_FORMAT ||
    !sameJointOrder(catalog.joints, names) || !isHash(catalog.sourceArchiveSHA256) ||
    !isRecord(catalog.aliases)) throw Error("Invalid actor rotation catalog or joint order");
  const source = validateCombatClips({ format: ROTATION_CLIP_FORMAT, joints: names, clips: catalog.clips }, names);
  const clips: Record<string, CatalogClip> = Object.create(null);
  const aliases: Record<string, ClipAlias> = Object.create(null);
  for (const [id, clip] of Object.entries(source)) {
    if (!clipIdPattern.test(id) || typeof clip.source !== "string" || !isHash(clip.sourceSHA256)) {
      throw Error("Invalid actor clip provenance");
    }
    clips[id] = Object.freeze({
      fps: clip.fps,
      duration: clip.duration,
      source: clip.source,
      sourceSHA256: clip.sourceSHA256,
      frames: Object.freeze(clip.frames.map((f) => Object.freeze([...f]))),
    });
  }
  for (const [id, a] of Object.entries(catalog.aliases)) {
    if (!clipIdPattern.test(id) || Object.hasOwn(clips, id) || !isRecord(a) ||
      typeof a.clip !== "string" || !Object.hasOwn(clips, a.clip) ||
      typeof a.source !== "string" || !isHash(a.sourceSHA256)) {
      throw Error("Invalid actor clip alias");
    }
    aliases[id] = Object.freeze({ clip: a.clip, source: a.source, sourceSHA256: a.sourceSHA256 });
  }
  return Object.freeze({
    format: ROTATION_CATALOG_FORMAT,
    joints: Object.freeze([...names]),
    sourceArchiveSHA256: catalog.sourceArchiveSHA256,
    clips: Object.freeze(clips),
    aliases: Object.freeze(aliases),
  });
}
// Neighbouring frames and blend weight for a clamped clip time.
function frameAt(clip: RotationClip, seconds: number) {
  const t = Math.max(0, Math.min(clip.duration, Number.isFinite(seconds) ? seconds : 0)) * clip.fps;
  const i = Math.min(clip.frames.length - 1, Math.floor(t)), j = Math.min(i + 1, clip.frames.length - 1);
  return { a: clip.frames[i], b: clip.frames[j], w: t - i };
}
type Frame = ReturnType<typeof frameAt>;
function blendJoint(B: RotationEngine, { a, b, w }: Frame, offset: number): Quaternion {
  return B.Quaternion.Slerp(B.Quaternion.FromArray(a, offset), B.Quaternion.FromArray(b, offset), w).normalize();
}
export function sampleCombatClip(B: RotationEngine, clip: RotationClip, seconds: number): Quaternion[] {
  const frame = frameAt(clip, seconds), rotations: Quaternion[] = [];
  for (let n = 0; n < frame.a.length; n += 4) rotations.push(blendJoint(B, frame, n));
  return rotations;
}
// Same result as sampleCombatClip(...)[joint], without sampling every other joint.
export function sampleJointRotation(B: RotationEngine, clip: RotationClip, joint: number, seconds: number): Quaternion {
  if (!Number.isSafeInteger(joint) || joint < 0) throw new RangeError("Invalid rotation joint index " + joint);
  const frame = frameAt(clip, seconds), offset = joint * 4;
  // Babylon's FromArray can supply default components for missing offsets.
  // Never silently substitute a rotation from malformed joint/clip data.
  if (!frame.a || !frame.b || offset + 4 > frame.a.length || offset + 4 > frame.b.length) {
    throw new RangeError("Rotation joint index out of range: " + joint);
  }
  return blendJoint(B, frame, offset);
}
export function applyCombatRotations(rig: Pick<CharacterRig, "names" | "nodes">, rotations: readonly Quaternion[]): void {
  if (rotations.length !== rig.names.length) throw Error("Combat pose size mismatch");
  // The host chooses the source pose; local positions/scales stay as supplied.
  rig.names.forEach((name, i) => jointRotation(rig.nodes.get(name)!).copyFrom(rotations[i]).normalize());
}
export function resolveCombatClip(catalog: Pick<RotationCatalog, "clips" | "aliases">, id: string): CatalogClip | null {
  if (Object.hasOwn(catalog.clips, id)) return catalog.clips[id];
  const alias = Object.hasOwn(catalog.aliases, id) ? catalog.aliases[id] : undefined;
  return alias && Object.hasOwn(catalog.clips, alias.clip) ? catalog.clips[alias.clip] : null;
}
