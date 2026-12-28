import type { VisualHitRegion, WorldVector } from "./actor/visual-hit-cue.ts";
import type { RotationClip } from "./actor/rotation-catalog.ts";

export type InteractionActorId = "A" | "B";
export type InteractionClipId = keyof typeof CLIP_DURATION;
export type InteractionRootKey = readonly [
  number,
  number,
  number,
  number,
  number,
];
export interface InteractionTrackClip {
  readonly start: number;
  readonly end: number;
  readonly clip: InteractionClipId;
  readonly fadeIn: number;
  readonly fadeOut: number;
}
export interface InteractionCueMarker {
  readonly tick: number;
  readonly id: number;
  readonly actor: InteractionActorId;
  readonly region: VisualHitRegion;
  readonly intensity: number;
}
export interface InteractionPhase {
  readonly tick: number;
  readonly label: string;
}
export interface InteractionPreview {
  readonly format: "mimico.interaction-preview/v1";
  readonly tickRate: 60;
  readonly durationTicks: number;
  readonly title: string;
  readonly actors: readonly ["A", "B"];
  readonly roots: readonly InteractionRootKey[];
  readonly tracks: Readonly<
    Record<InteractionActorId, readonly InteractionTrackClip[]>
  >;
  readonly cues: readonly InteractionCueMarker[];
  readonly phases: readonly InteractionPhase[];
}
export type ClipDurationCatalog = Readonly<
  Record<string, Pick<RotationClip, "duration">>
>;
export interface InteractionClipSample {
  readonly clip: InteractionClipId;
  readonly seconds: number;
  readonly blend: number;
}
export interface InteractionActorSample extends InteractionClipSample {
  readonly id: InteractionActorId;
  readonly position: WorldVector;
  readonly yaw: number;
}
export interface InteractionSample {
  readonly tick: number;
  readonly durationTicks: number;
  readonly phase: string;
  readonly actors: readonly [InteractionActorSample, InteractionActorSample];
}
export interface InteractionCueSample extends InteractionCueMarker {
  readonly directionWorld: WorldVector;
}

// Fixed-tick actor-only rehearsal fixture. It describes mock-host positions,
// target animation samples and pre-authored visual cues, not game actions
// or hit detection. Sampling never modifies a host or an engine world.
const deepFreeze = <T>(x: T): T => {
  if (x && typeof x === "object") {
    Object.values(x as object).forEach(deepFreeze);
    Object.freeze(x);
  }
  return x;
};
export const INTERACTION_PREVIEW = deepFreeze<InteractionPreview>({
  format: "mimico.interaction-preview/v1",
  tickRate: 60,
  durationTicks: 720,
  title: "Interaktions-Replay · Rollenwechsel",
  actors: ["A", "B"],
  // [tick, A.x, A.z, B.x, B.z]; units metres; horizontal mock host only.
  roots: [
    [0, -1.06, -.18, 1.06, .18],
    [48, -.77, -.06, .9, .13],
    [90, -.55, .02, .56, .07],
    [125, -.60, .05, .79, .24],
    [180, -.89, .26, .92, -.13],
    [222, -.72, .24, .63, -.04],
    [255, -.55, .15, .52, -.04],
    [295, -.82, -.10, .63, -.13],
    [348, -.97, -.30, .85, .23],
    [390, -.67, -.29, .77, .13],
    [435, -.53, -.13, .53, .06],
    [473, -.58, -.12, .83, .31],
    [520, -.78, .08, .91, .32],
    [565, -.61, .12, .64, .20],
    [602, -.57, .18, .51, .08],
    [640, -.9, .05, .66, -.02],
    [690, -1.06, -.18, 1.06, .18],
    [720, -1.06, -.18, 1.06, .18],
  ],
  tracks: {
    // The clips use the two already validated original source assets.
    // The host chooses each actor's independent sampling time.
    A: [
      { start: 48, end: 112, clip: "punch", fadeIn: 12, fadeOut: 18 },
      { start: 254, end: 334, clip: "receive", fadeIn: 12, fadeOut: 21 },
      { start: 389, end: 458, clip: "punch", fadeIn: 11, fadeOut: 17 },
      { start: 601, end: 681, clip: "receive", fadeIn: 10, fadeOut: 22 },
    ],
    B: [
      { start: 89, end: 167, clip: "receive", fadeIn: 10, fadeOut: 20 },
      { start: 215, end: 277, clip: "punch", fadeIn: 12, fadeOut: 15 },
      { start: 434, end: 514, clip: "receive", fadeIn: 12, fadeOut: 22 },
      { start: 560, end: 624, clip: "punch", fadeIn: 11, fadeOut: 18 },
    ],
  },
  // These are pre-authored staging markers. They are never inferred from
  // Havok contacts; they produce only cosmetic reactions.
  cues: [
    { tick: 91, id: 1, actor: "B", region: "torso", intensity: .82 },
    { tick: 256, id: 2, actor: "A", region: "leftArm", intensity: .72 },
    { tick: 436, id: 3, actor: "B", region: "head", intensity: .86 },
    { tick: 603, id: 4, actor: "A", region: "torso", intensity: .9 },
  ],
  phases: [
    { tick: 0, label: "Annäherung" },
    { tick: 48, label: "A · Originalanimation" },
    { tick: 91, label: "B · visuelle Reaktion" },
    { tick: 180, label: "Abstand und Rollenwechsel" },
    { tick: 215, label: "B · Originalanimation" },
    { tick: 256, label: "A · visuelle Reaktion" },
    { tick: 348, label: "Neue Position" },
    { tick: 389, label: "A · Originalanimation" },
    { tick: 436, label: "B · visuelle Reaktion" },
    { tick: 520, label: "Kurze Distanzänderung" },
    { tick: 560, label: "B · Originalanimation" },
    { tick: 603, label: "A · visuelle Reaktion" },
    { tick: 690, label: "Zurück zur Ausgangspose" },
  ],
});
// Extended local rehearsal. Both actors have independent source tracks;
// markers stage visual effects only, never infer gameplay from animation.
const clip = (
  start: number,
  end: number,
  clip: InteractionClipId,
  fadeIn = 14,
  fadeOut = 18,
): InteractionTrackClip => ({ start, end, clip, fadeIn, fadeOut });
export const EXPANDED_INTERACTION_PREVIEW = deepFreeze<InteractionPreview>({
  format: "mimico.interaction-preview/v1",
  tickRate: 60,
  durationTicks: 1560,
  title: "Interaktions-Replay · Vollständiger Katalog",
  actors: ["A", "B"],
  roots: [
    [0, -1.06, -.18, 1.06, .18],
    [40, -.83, -.08, .88, .14],
    [86, -.56, .02, .61, .09],
    [122, -.60, .04, .79, .24],
    [175, -.92, .20, .99, -.10],
    [230, -.72, .24, .65, -.03],
    [270, -.58, .16, .54, -.05],
    [310, -.80, -.08, .66, -.13],
    [355, -.58, -.18, .58, .02],
    [411, -.96, -.29, .95, .18],
    [445, -.72, -.24, .80, .15],
    [484, -.55, -.12, .56, .09],
    [527, -.72, -.02, .90, .32],
    [560, -.82, .08, .86, .22],
    [610, -.60, .12, .61, .18],
    [654, -.55, .16, .56, .08],
    [708, -.61, .18, .68, -.02],
    [754, -.99, .10, 1.0, -.18],
    [795, -.88, -.16, .78, -.18],
    [850, -.62, -.11, .59, -.07],
    [880, -.82, .15, .64, .13],
    [945, -1.0, .25, .94, -.12],
    [1000, -.69, .18, .81, .03],
    [1045, -.53, .04, .57, .02],
    [1100, -.86, -.20, .84, .22],
    [1216, -.99, -.24, .95, .20],
    [1265, -.58, -.06, .61, .09],
    [1325, -.81, .13, .69, .05],
    [1380, -.75, .09, .78, -.15],
    [1420, -.54, .05, .55, -.05],
    [1484, -.92, -.11, .96, .16],
    [1530, -1.06, -.18, 1.06, .18],
    [1560, -1.06, -.18, 1.06, .18],
  ],
  tracks: {
    A: [
      clip(40, 170, "hook-punch"),
      clip(205, 411, "body-block"),
      clip(445, 507, "punching-1", 12, 16),
      clip(560, 754, "punching-bag"),
      clip(855, 929, "receive", 10, 18),
      clip(1000, 1060, "punch", 12, 16),
      clip(1200, 1352, "outward-block"),
      clip(1370, 1474, "mutant-punch", 32, 30),
    ],
    B: [
      clip(83, 171, "inward-block"),
      clip(218, 308, "mutant-punch", 28, 26),
      clip(318, 394, "punching-3", 12, 18),
      clip(475, 549, "receive", 10, 18),
      clip(580, 732, "outward-block"),
      clip(795, 945, "roundhouse-kick", 20, 22),
      clip(1010, 1216, "body-block"),
      clip(1228, 1358, "hook-punch"),
      clip(1410, 1484, "receive", 10, 18),
    ],
  },
  cues: [
    { tick: 110, id: 1, actor: "B", region: "torso", intensity: .65 },
    { tick: 270, id: 2, actor: "A", region: "leftArm", intensity: .65 },
    { tick: 356, id: 3, actor: "A", region: "torso", intensity: .78 },
    { tick: 484, id: 4, actor: "B", region: "torso", intensity: .84 },
    { tick: 654, id: 5, actor: "B", region: "rightArm", intensity: .68 },
    { tick: 860, id: 6, actor: "A", region: "torso", intensity: .82 },
    { tick: 1045, id: 7, actor: "B", region: "leftArm", intensity: .66 },
    { tick: 1280, id: 8, actor: "A", region: "rightArm", intensity: .67 },
    { tick: 1420, id: 9, actor: "B", region: "head", intensity: .8 },
  ],
  phases: [
    { tick: 0, label: "Annäherung" },
    { tick: 40, label: "Bewegungspaar 1" },
    { tick: 175, label: "Abstand und Rollenwechsel" },
    { tick: 205, label: "Bewegungspaar 2" },
    { tick: 411, label: "Neue Position" },
    { tick: 445, label: "Bewegungspaar 3" },
    { tick: 560, label: "Längere Animationssequenz" },
    { tick: 754, label: "Abstand" },
    { tick: 795, label: "Bewegungsvariation" },
    { tick: 945, label: "Kurze Pause" },
    { tick: 1000, label: "Bewegungspaar 4" },
    { tick: 1200, label: "Rollenwechsel" },
    { tick: 1380, label: "Letzte Sequenz" },
    { tick: 1484, label: "Zurück zur Ausgangspose" },
  ],
});
const clamp = (v: number, l: number, h: number) => Math.max(l, Math.min(h, v));
const ease = (t: number) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
const ACTORS = ["A", "B"] as const;
const CLIP_DURATION = Object.freeze({
  punch: 1,
  receive: 37 / 30,
  "hook-punch": 65 / 30,
  "mutant-punch": 33 / 30,
  "punching-1": 31 / 30,
  "punching-3": 38 / 30,
  "punching-bag": 97 / 30,
  "body-block": 103 / 30,
  "inward-block": 44 / 30,
  "outward-block": 76 / 30,
  "roundhouse-kick": 75 / 30,
});
const validTick = (x: number, max: number) =>
  Number.isSafeInteger(x) && x >= 0 && x <= max;

export function validateInteractionPreview(
  raw: unknown,
  clips: ClipDurationCatalog | null = null,
): InteractionPreview {
  // JSON/JS input is unknown. The existing runtime checks below establish the
  // fixture contract before it is returned for sampling.
  const f = raw as InteractionPreview | null | undefined;
  if (
    f?.format !== "mimico.interaction-preview/v1" || f.tickRate !== 60 ||
    !validTick(f.durationTicks, 1800) || f.durationTicks < 60 ||
    !Array.isArray(f.actors) || f.actors.join("|") !== "A|B"
  ) {
    throw Error("Invalid interaction preview format");
  }
  const max = f.durationTicks;
  if (
    !Array.isArray(f.roots) || f.roots.length < 2 || f.roots.length > 200 ||
    f.roots[0][0] !== 0 || f.roots.at(-1)![0] !== max
  ) {
    throw Error("Invalid root track extent");
  }
  let previous = -1;
  for (const key of f.roots) {
    if (
      !Array.isArray(key) || key.length !== 5 || !validTick(key[0], max) ||
      key[0] <= previous ||
      !key.slice(1).every((x) => Number.isFinite(x) && Math.abs(x) <= 3) ||
      key[3] - key[1] < .5
    ) {
      throw Error("Invalid root key");
    }
    previous = key[0];
  }
  for (const name of ACTORS) {
    const track = f.tracks?.[name];
    if (!Array.isArray(track) || track.length > 100) {
      throw Error("Invalid actor track");
    }
    let end = -1;
    for (const c of track as readonly InteractionTrackClip[]) {
      if (
        !Object.hasOwn(CLIP_DURATION, c.clip) ||
        (clips &&
          (!Object.hasOwn(clips, c.clip) ||
            Math.abs(clips[c.clip].duration - CLIP_DURATION[c.clip]) > 1e-6)) ||
        !validTick(c.start, max) || !validTick(c.end, max) || c.start < end ||
        c.end <= c.start ||
        !validTick(c.fadeIn, c.end - c.start) ||
        !validTick(c.fadeOut, c.end - c.start) ||
        c.fadeIn + c.fadeOut > c.end - c.start
      ) {
        throw Error("Invalid clip track");
      }
      end = c.end;
    }
  }
  let lastTick = -1, lastId = -1;
  if (!Array.isArray(f.cues) || f.cues.length > 100) {
    throw Error("Invalid cue list");
  }
  for (const c of f.cues) {
    if (
      !validTick(c.tick, max - 1) || c.tick <= lastTick ||
      !Number.isSafeInteger(c.id) || c.id <= lastId ||
      !ACTORS.includes(c.actor) ||
      !["torso", "head", "leftArm", "rightArm", "leftLeg", "rightLeg"].includes(
        c.region,
      ) ||
      !Number.isFinite(c.intensity) || c.intensity < 0 || c.intensity > 1
    ) throw Error("Invalid cue marker");
    lastTick = c.tick;
    lastId = c.id;
  }
  if (
    !Array.isArray(f.phases) || !f.phases.length || f.phases.length > 100 ||
    f.phases[0].tick !== 0
  ) throw Error("Invalid phases");
  previous = -1;
  for (const p of f.phases) {
    if (
      !validTick(p.tick, max) || p.tick <= previous ||
      typeof p.label !== "string" || !p.label.length || p.label.length > 120
    ) throw Error("Invalid phase marker");
    previous = p.tick;
  }
  return f;
}
validateInteractionPreview(INTERACTION_PREVIEW);
validateInteractionPreview(EXPANDED_INTERACTION_PREVIEW);
// Never start a fixture whose referenced clip or timing is absent.
// The exact original pair remains an independent fallback.
export function selectInteractionPreview(
  clips: ClipDurationCatalog | null,
): InteractionPreview {
  try {
    return validateInteractionPreview(EXPANDED_INTERACTION_PREVIEW, clips);
  } catch {
    return validateInteractionPreview(INTERACTION_PREVIEW, clips);
  }
}

function sampleRoot(f: InteractionPreview, t: number): number[] {
  const next = f.roots.findIndex((k) => k[0] >= t);
  if (next <= 0) return f.roots[0].slice(1);
  const a = f.roots[next - 1],
    b = f.roots[next],
    w = ease((t - a[0]) / (b[0] - a[0]));
  return a.slice(1).map((x, i) => x + (b[i + 1] - x) * w);
}
function sampleClip(
  track: readonly InteractionTrackClip[],
  t: number,
): InteractionClipSample {
  const c = track.find((k) => t >= k.start && t <= k.end);
  if (!c) return { clip: "punch", seconds: 0, blend: 0 };
  const u = t - c.start, left = c.end - t;
  const blend = Math.min(
    c.fadeIn ? ease(u / c.fadeIn) : 1,
    c.fadeOut ? ease(left / c.fadeOut) : 1,
  );
  return {
    clip: c.clip,
    seconds: CLIP_DURATION[c.clip] * clamp(u / (c.end - c.start), 0, 1),
    blend,
  };
}
export function sampleInteractionPreview(
  rawTick: number,
  f: InteractionPreview = INTERACTION_PREVIEW,
): InteractionSample {
  if (!Number.isFinite(rawTick)) throw Error("Expected finite preview tick");
  const t = clamp(rawTick, 0, f.durationTicks),
    [ax, az, bx, bz] = sampleRoot(f, t);
  const dx = bx - ax, dz = bz - az, yaw = Math.atan2(dx, dz);
  const actors: [InteractionActorSample, InteractionActorSample] = [
    { id: "A", position: [ax, 0, az], yaw, ...sampleClip(f.tracks.A, t) },
    {
      id: "B",
      position: [bx, 0, bz],
      yaw: yaw - Math.PI,
      ...sampleClip(f.tracks.B, t),
    },
  ];
  return {
    tick: t,
    durationTicks: f.durationTicks,
    phase: [...f.phases].reverse().find((p) => p.tick <= t)!.label,
    actors,
  };
}
export function interactionCuesAtTick(
  tick: number,
  f: InteractionPreview = INTERACTION_PREVIEW,
): readonly InteractionCueSample[] {
  if (!validTick(tick, f.durationTicks - 1)) return [];
  const sample = sampleInteractionPreview(tick, f),
    a = sample.actors[0].position,
    b = sample.actors[1].position;
  const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz);
  return f.cues.filter((c) => c.tick === tick).map((c) => {
    const sign = c.actor === "B" ? 1 : -1;
    return { ...c, directionWorld: [dx / len * sign, 0, dz / len * sign] };
  });
}
