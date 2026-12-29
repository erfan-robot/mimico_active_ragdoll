// Local file boundary; parsed data never controls URLs, native allocations or code.
// Only the two documented formats are accepted.
import type { ActorJointName } from "../actor/rig-profile.mjs";
import type { LocalPose, LocalTransform } from "../actor/character-rig.mjs";
import {
  ACTOR_POSE_FORMAT,
  type ActorLocalPoseInput,
  createLocalPoseValidator,
} from "../actor/host-pose.mjs";
import type { RotationEngine } from "../actor/rotation-catalog.mjs";
import {
  INTERACTION_TIMELINE_FORMAT,
  INTERACTION_TIMELINE_LIMITS,
  type InteractionTimeline,
  type TimelineActorId,
  type TimelineTrack,
  validateInteractionTimeline,
} from "./interaction-timeline.mjs";

export const POSE_REPLAY_FORMAT = "scriptfighter.pose-replay/v1";
export const MAX_REPLAY_FILE_BYTES = 12 * 1024 * 1024;
type PoseKey = Readonly<{ tick: number; pose: LocalPose }>;
export interface ImportedPoseTimeline
  extends Omit<InteractionTimeline, "format"> {
  readonly format: typeof POSE_REPLAY_FORMAT;
  readonly poseTrack: Readonly<{
    actor: TimelineActorId;
    joints: readonly ActorJointName[];
    frames: readonly PoseKey[];
  }>;
}
export type ReplayTimeline = InteractionTimeline | ImportedPoseTimeline;
export interface ReplayRig {
  readonly names: readonly ActorJointName[];
  readonly rest: LocalPose;
}

function record(
  value: unknown,
  fields: readonly string[],
  label: string,
): Record<string, unknown> {
  if (
    value === null || typeof value !== "object" || Array.isArray(value) ||
    Object.keys(value).length !== fields.length ||
    !fields.every((k) => Object.hasOwn(value, k))
  ) {
    throw Error("Invalid pose replay: " + label);
  }
  return value as Record<string, unknown>;
}
export function checkReplayFileSize(bytes: number) {
  if (
    !Number.isSafeInteger(bytes) || bytes <= 0 || bytes > MAX_REPLAY_FILE_BYTES
  ) {
    throw Error("Replay file empty or larger than 12 MiB");
  }
}
/** Byte cap is checked before JSON.parse. The file picker must also check File.size
 * before calling File.text. Selected rig is a read-only calibrated binding. */
export function parseReplayFile(
  text: string,
  durations: ReadonlyMap<string, number>,
  rigs: Readonly<Record<TimelineActorId, ReplayRig>>,
  actor: TimelineActorId | null,
): ReplayTimeline {
  if (text.length > MAX_REPLAY_FILE_BYTES) {
    throw Error("Replay file larger than 12 MiB");
  }
  checkReplayFileSize(new TextEncoder().encode(text).byteLength);
  const raw: unknown = JSON.parse(text);
  if (
    raw !== null && typeof raw === "object" &&
    Object.hasOwn(raw, "format") &&
    (raw as Record<string, unknown>).format === INTERACTION_TIMELINE_FORMAT
  ) {
    return validateInteractionTimeline(raw, durations);
  }
  const input = record(
    raw,
    ["format", "tickRate", "joints", "frames"],
    "fields",
  );
  if (input.format !== POSE_REPLAY_FORMAT || input.tickRate !== 60) {
    throw Error("Unsupported replay format/tick rate");
  }
  if (actor !== "A" && actor !== "B") {
    throw Error("Select an explicit actor A or B for pose replay");
  }
  const rig = rigs[actor];
  const names = Object.freeze([...rig.names]);
  if (
    !Array.isArray(input.joints) || input.joints.length !== names.length ||
    !names.every((name, i) =>
      input.joints instanceof Array && input.joints[i] === name
    )
  ) {
    throw Error("Pose replay joint order mismatch");
  }
  const maxTicks = INTERACTION_TIMELINE_LIMITS.maxTicks;
  if (
    !Array.isArray(input.frames) || input.frames.length < 1 ||
    input.frames.length > maxTicks
  ) {
    throw Error("Pose replay frame count outside 1–1800");
  }
  const validate = createLocalPoseValidator(names, rig.rest);
  let previous = -1;
  const frames = input.frames.map((frame: unknown): PoseKey => {
    const f = record(frame, ["tick", "pose"], "frame fields");
    if (
      typeof f.tick !== "number" || !Number.isSafeInteger(f.tick) ||
      f.tick <= previous || f.tick < 0 || f.tick >= maxTicks
    ) throw Error("Pose replay tick order/limit");
    previous = f.tick;
    const pose = validate(f.pose);
    return Object.freeze({
      tick: f.tick,
      pose: Object.freeze(pose.map((p) => Object.freeze(p))),
    });
  });
  // Timeline cursor N shows state after tick N-1; include the final key.
  const durationTicks = previous + 1;
  function track(x: number, yaw: number): TimelineTrack {
    return Object.freeze({
      roots: Object.freeze([
        Object.freeze([0, x, 0, 0, yaw] as const),
        Object.freeze([durationTicks, x, 0, 0, yaw] as const),
      ]),
      clips: Object.freeze([]),
    });
  }
  return Object.freeze({
    format: POSE_REPLAY_FORMAT,
    tickRate: 60,
    durationTicks,
    tracks: Object.freeze({
      A: track(-1.6, Math.PI / 2),
      B: track(1.6, -Math.PI / 2),
    }),
    cues: Object.freeze([]),
    poseTrack: Object.freeze({
      actor,
      joints: names,
      frames: Object.freeze(frames),
    }),
  });
}

/** Equivalent to the legacy key sampler: linear translation/scale, normalized
 * shortest-arc quaternion slerp. Endpoints are held, not extrapolated. */
export function sampleImportedPose(
  B: RotationEngine,
  track: ImportedPoseTimeline["poseTrack"],
  tick: number,
): ActorLocalPoseInput {
  const keys = track.frames;
  let pose: LocalPose;
  if (tick <= keys[0].tick) pose = keys[0].pose;
  else if (tick >= keys[keys.length - 1].tick) {
    pose = keys[keys.length - 1].pose;
  } else {
    let lo = 0, hi = keys.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (keys[m].tick <= tick) lo = m;
      else hi = m;
    }
    const a = keys[lo], b = keys[hi], w = (tick - a.tick) / (b.tick - a.tick);
    pose = a.pose.map((v, i): LocalTransform => {
      const t = b.pose[i],
        q = B.Quaternion.Slerp(
          B.Quaternion.FromArray([...v], 3),
          B.Quaternion.FromArray([...t], 3),
          w,
        ).normalize();
      const mix = (j: number) => v[j] + (t[j] - v[j]) * w;
      return [
        mix(0),
        mix(1),
        mix(2),
        q.x,
        q.y,
        q.z,
        q.w,
        mix(7),
        mix(8),
        mix(9),
      ];
    });
  }
  return { format: ACTOR_POSE_FORMAT, joints: track.joints, pose };
}
