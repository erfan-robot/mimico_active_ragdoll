// A Lab-only host clock. No actor, browser or native-engine allocation.
import type { VisualActor } from "../actor/actor-api.mjs";
import type {
  TimelineActorId,
  TimelineRootKey,
  TimelineTrack,
} from "./interaction-timeline.mjs";

import { POSE_REPLAY_FORMAT, type ReplayTimeline } from "./replay-import.mjs";
import type { ActorLocalPoseInput } from "../actor/host-pose.mjs";

const ids = ["A", "B"] as const;
const dt = 1 / 60;
export type ReplayActor = Pick<
  VisualActor,
  | "applyHostPose"
  | "sampleHostClip"
  | "setVisualHitOptions"
  | "onHit"
  | "beforeStep"
  | "afterStep"
>;
export interface TimelineHost {
  readonly actors: Readonly<Record<TimelineActorId, ReplayActor>>;
  setRoot(
    id: TimelineActorId,
    root: readonly [number, number, number, number],
  ): void;
  samplePose?(
    track: import("./replay-import.mjs").ImportedPoseTimeline["poseTrack"],
    tick: number,
  ): ActorLocalPoseInput;
  resetPhysics(prepare: () => void): void;
  stepPhysics(dt: number): void;
}
function rootAt(
  keys: readonly TimelineRootKey[],
  tick: number,
): readonly [number, number, number, number] {
  const i = keys.findIndex((k) => k[0] >= tick);
  const b = keys[i < 0 ? keys.length - 1 : i], a = keys[Math.max(0, i - 1)];
  const f = b[0] === a[0] ? 0 : (tick - a[0]) / (b[0] - a[0]);
  const yawDelta = Math.atan2(Math.sin(b[4] - a[4]), Math.cos(b[4] - a[4]));
  return [
    a[1] + f * (b[1] - a[1]),
    a[2] + f * (b[2] - a[2]),
    a[3] + f * (b[3] - a[3]),
    a[4] + f * yawDelta,
  ];
}
function sample(track: TimelineTrack, actor: ReplayActor, tick: number) {
  // Half-open clip ranges; gaps have an explicit bind-pose target, never a
  // stateful leftover sample. The host can author transitions in its fixture.
  const c = track.clips.find((c) => tick >= c.startTick && tick < c.endTick);
  if (!c) actor.sampleHostClip("Bind pose", 0, { source: "native" });
  else {actor.sampleHostClip(
      c.clip,
      c.fromSeconds +
        (c.toSeconds - c.fromSeconds) * (tick - c.startTick) /
          (c.endTick - c.startTick),
      { source: "combat" },
    );}
}
/** Consumes a catalogue-validated immutable timeline. Cursor = completed ticks;
 * at cursor N>0 the rendered pose is the result after tick N-1. */
export function createTimelinePlayer(
  fixture: ReplayTimeline,
  host: TimelineHost,
) {
  let tick = 0, cueCount = 0, failed = false;
  const defaultOptions = { animation: true, impulse: true, slack: true };
  function targets(at: number) {
    for (const id of ids) {
      host.setRoot(id, rootAt(fixture.tracks[id].roots, at));
      if (
        fixture.format === POSE_REPLAY_FORMAT && fixture.poseTrack.actor === id
      ) {
        if (!host.samplePose) throw Error("Host lacks local pose sampling");
        host.actors[id].applyHostPose(host.samplePose(fixture.poseTrack, at));
      } else sample(fixture.tracks[id], host.actors[id], at);
    }
  }
  function restart() {
    failed = true;
    host.resetPhysics(() => targets(0));
    for (const id of ids) host.actors[id].setVisualHitOptions(defaultOptions);
    tick = cueCount = 0;
    failed = false;
  }
  function step() {
    if (failed) throw Error("Replay must be restarted after a failed tick");
    if (tick >= fixture.durationTicks) return false;
    failed = true;
    targets(tick);
    const cue = fixture.cues[cueCount];
    if (cue?.tick === tick) {
      const actor = host.actors[cue.actor];
      actor.setVisualHitOptions({ ...defaultOptions, ...cue.options });
      const { id, region, intensity, directionWorld } = cue;
      const submitted = actor.onHit({ id, region, intensity, directionWorld });
      if (!submitted.ok || typeof submitted.replacedId === "number") {
        throw Error("Actor rejected or replaced a pending fixture cue " + id);
      }
      cueCount++;
    }
    for (const id of ids) host.actors[id].beforeStep(dt);
    host.stepPhysics(dt);
    for (const id of ids) host.actors[id].afterStep();
    tick++;
    failed = false;
    return true;
  }
  function seek(target: number) {
    if (
      !Number.isSafeInteger(target) || target < 0 ||
      target > fixture.durationTicks
    ) throw Error("Replay tick outside fixture");
    restart();
    while (tick < target) step();
  }
  restart();
  return Object.freeze({
    step,
    seek,
    restart,
    status: () =>
      Object.freeze({
        tick,
        durationTicks: fixture.durationTicks,
        cueCount,
        failed,
      }),
  });
}
