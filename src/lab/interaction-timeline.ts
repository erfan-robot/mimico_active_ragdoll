// Lab-only versioned local actor interaction fixture. The host owns the clock, root keys and
// clip sampling; a cue only describes a cosmetic effect. No engine imports.
import {
  validateVisualHitCue,
  type VisualHitRegion,
  type WorldVector,
} from "../actor/visual-hit-cue.mjs";

export const INTERACTION_TIMELINE_FORMAT = "mimico.actor-interaction/v1";
export const INTERACTION_TIMELINE_LIMITS = Object.freeze({
  minTicks: 60,
  maxTicks: 1800,
  maxRoots: 200,
  maxClips: 100,
  maxCues: 100,
  maxPosition: 10,
});
export type TimelineActorId = "A" | "B";
export type TimelineRootKey = readonly [
  tick: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
];
export interface TimelineClip {
  readonly startTick: number;
  readonly endTick: number;
  readonly clip: string;
  readonly fromSeconds: number;
  readonly toSeconds: number;
}
export interface TimelineTrack {
  readonly roots: readonly TimelineRootKey[];
  readonly clips: readonly TimelineClip[];
}
export interface TimelineCueOptions {
  readonly animation?: boolean;
  readonly impulse?: boolean;
  readonly slack?: boolean;
}
export interface TimelineCue {
  readonly tick: number;
  readonly actor: TimelineActorId;
  readonly id: number;
  readonly region: VisualHitRegion;
  readonly intensity: number;
  readonly directionWorld: WorldVector;
  readonly options?: TimelineCueOptions;
}
export interface InteractionTimeline {
  readonly format: typeof INTERACTION_TIMELINE_FORMAT;
  readonly tickRate: 60;
  readonly durationTicks: number;
  readonly tracks: Readonly<Record<TimelineActorId, TimelineTrack>>;
  readonly cues: readonly TimelineCue[];
}

function fail(path: string): never {
  throw new Error("Invalid interaction timeline: " + path);
}

// Inspect own plain data, never evaluate accessors. This API expects parsed
// JSON (not a security sandbox for arbitrary JavaScript Proxy objects).
function record(
  raw: unknown,
  keys: readonly string[],
  path: string,
  optional: readonly string[] = [],
): Record<string, unknown> {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) fail(path);
  const proto = Object.getPrototypeOf(raw);
  if (proto !== Object.prototype && proto !== null) fail(path);
  const out: Record<string, unknown> = Object.create(null);
  for (const key of Reflect.ownKeys(raw)) {
    if (
      typeof key !== "string" ||
      (!keys.includes(key) && !optional.includes(key))
    ) fail(path);
    const d = Object.getOwnPropertyDescriptor(raw, key);
    if (!d || !("value" in d) || !d.enumerable) fail(path + "." + key);
    out[key] = d.value;
  }
  for (const key of keys) if (!Object.hasOwn(out, key)) fail(path + "." + key);
  return out;
}
function list(raw: unknown, min: number, max: number, path: string): unknown[] {
  if (
    !Array.isArray(raw) || raw.length < min || raw.length > max ||
    Reflect.ownKeys(raw).length !== raw.length + 1
  ) fail(path);
  const result: unknown[] = [];
  for (let i = 0; i < raw.length; i++) {
    const d = Object.getOwnPropertyDescriptor(raw, String(i));
    if (!d || !("value" in d) || !d.enumerable) fail(path + "[" + i + "]");
    result.push(d.value);
  }
  return result;
}
function finite(raw: unknown, min: number, max: number, path: string): number {
  if (
    typeof raw !== "number" || !Number.isFinite(raw) || raw < min || raw > max
  ) fail(path);
  return raw;
}
function tick(raw: unknown, max: number, path: string): number {
  const t = finite(raw, 0, max, path);
  if (!Number.isSafeInteger(t)) fail(path);
  return t;
}
function track(
  raw: unknown,
  max: number,
  clipDurations: ReadonlyMap<string, number>,
  path: string,
): TimelineTrack {
  const x = record(raw, ["roots", "clips"], path),
    L = INTERACTION_TIMELINE_LIMITS;
  let previous = -1;
  const roots = list(x.roots, 2, L.maxRoots, path + ".roots").map(
    (key, i): TimelineRootKey => {
      const p = path + ".roots[" + i + "]", v = list(key, 5, 5, p);
      const t = tick(v[0], max, p + ".tick");
      if (t <= previous) fail(p + ".order");
      previous = t;
      return Object.freeze(
        [
          t,
          finite(v[1], -L.maxPosition, L.maxPosition, p + ".x"),
          finite(v[2], -L.maxPosition, L.maxPosition, p + ".y"),
          finite(v[3], -L.maxPosition, L.maxPosition, p + ".z"),
          finite(v[4], -Math.PI, Math.PI, p + ".yaw"),
        ] as const,
      );
    },
  );
  if (roots[0][0] !== 0 || roots[roots.length - 1][0] !== max) {
    fail(path + ".rootExtent");
  }
  let previousEnd = 0;
  const clips = list(x.clips, 0, L.maxClips, path + ".clips").map(
    (rawClip, i): TimelineClip => {
      const p = path + ".clips[" + i + "]",
        c = record(rawClip, [
          "startTick",
          "endTick",
          "clip",
          "fromSeconds",
          "toSeconds",
        ], p);
      const startTick = tick(c.startTick, max, p + ".startTick"),
        endTick = tick(c.endTick, max, p + ".endTick");
      if (startTick < previousEnd || endTick <= startTick) fail(p + ".range");
      previousEnd = endTick;
      if (typeof c.clip !== "string" || !clipDurations.has(c.clip)) {
        fail(p + ".clip");
      }
      const duration = clipDurations.get(c.clip);
      if (
        typeof duration !== "number" || !Number.isFinite(duration) ||
        duration <= 0
      ) fail(p + ".catalogDuration");
      const fromSeconds = finite(
        c.fromSeconds,
        0,
        duration,
        p + ".fromSeconds",
      );
      const toSeconds = finite(
        c.toSeconds,
        fromSeconds,
        duration,
        p + ".toSeconds",
      );
      return Object.freeze({
        startTick,
        endTick,
        clip: c.clip,
        fromSeconds,
        toSeconds,
      });
    },
  );
  return Object.freeze({
    roots: Object.freeze(roots),
    clips: Object.freeze(clips),
  });
}
/** Validate against an already approved local clip catalog. Return an isolated,
 * recursively immutable copy; never change input or fetch a clip/step a world. */
export function validateInteractionTimeline(
  raw: unknown,
  clipDurations: ReadonlyMap<string, number>,
): InteractionTimeline {
  const L = INTERACTION_TIMELINE_LIMITS,
    x = record(
      raw,
      ["format", "tickRate", "durationTicks", "tracks", "cues"],
      "fixture",
    );
  if (x.format !== INTERACTION_TIMELINE_FORMAT || x.tickRate !== 60) {
    fail("format/tickRate");
  }
  const durationTicks = tick(x.durationTicks, L.maxTicks, "durationTicks");
  if (durationTicks < L.minTicks) fail("durationTicks");
  const tracks = record(x.tracks, ["A", "B"], "tracks");
  const validatedTracks = Object.freeze({
    A: track(tracks.A, durationTicks, clipDurations, "tracks.A"),
    B: track(tracks.B, durationTicks, clipDurations, "tracks.B"),
  });
  let priorTick = -1, priorId = -1;
  const cues = list(x.cues, 0, L.maxCues, "cues").map(
    (rawCue, i): TimelineCue => {
      const p = "cues[" + i + "]",
        c = record(
          rawCue,
          ["tick", "id", "actor", "region", "intensity", "directionWorld"],
          p,
          ["options"],
        );
      const t = tick(c.tick, durationTicks - 1, p + ".tick");
      if (t <= priorTick) fail(p + ".order");
      if (c.actor !== "A" && c.actor !== "B") fail(p + ".actor");
      // Make a plain dense vector before using the public visual cue validator.
      const directionWorld = list(
        c.directionWorld,
        3,
        3,
        p + ".directionWorld",
      );
      const hit = validateVisualHitCue({
        id: c.id,
        region: c.region,
        intensity: c.intensity,
        directionWorld,
      });
      if (!hit.ok) fail(p + "." + hit.reason);
      if (hit.cue.id <= priorId) fail(p + ".id");
      priorTick = t;
      priorId = hit.cue.id;
      let options: TimelineCueOptions | undefined;
      if (Object.hasOwn(c, "options")) {
        const o = record(c.options, [], p + ".options", [
          "animation",
          "impulse",
          "slack",
        ]);
        const checked: {
          animation?: boolean;
          impulse?: boolean;
          slack?: boolean;
        } = {};
        for (const key of ["animation", "impulse", "slack"] as const) {
          if (Object.hasOwn(o, key)) {
            const value = o[key];
            if (typeof value !== "boolean") fail(p + ".options." + key);
            checked[key] = value;
          }
        }
        options = Object.freeze(checked);
      }
      const { id, region, intensity } = hit.cue;
      return Object.freeze({
        tick: t,
        actor: c.actor,
        id,
        region,
        intensity,
        directionWorld: hit.cue.directionWorld,
        ...(options ? { options } : {}),
      });
    },
  );
  return Object.freeze({
    format: INTERACTION_TIMELINE_FORMAT,
    tickRate: 60,
    durationTicks,
    tracks: validatedTracks,
    cues: Object.freeze(cues),
  });
}
