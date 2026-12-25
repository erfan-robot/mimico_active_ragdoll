// Explicit host-to-visual-actor event contract. No native engine, UI,
// gameplay, collision callback or PlayerBody authority.
export const VISUAL_HIT_REGIONS = Object.freeze({
  torso: Object.freeze({ proxy: "Spine2", pinnedHead: false }),
  leftArm: Object.freeze({ proxy: "LeftArm", pinnedHead: false }),
  rightArm: Object.freeze({ proxy: "RightArm", pinnedHead: false }),
  leftLeg: Object.freeze({ proxy: "LeftUpLeg", pinnedHead: false }),
  rightLeg: Object.freeze({ proxy: "RightUpLeg", pinnedHead: false }),
  // The head is a kinematic visual follower, not an impulsable body.
  head: Object.freeze({ proxy: "Spine2", pinnedHead: true }),
} as const);

export type VisualHitRegion = keyof typeof VISUAL_HIT_REGIONS;
export type VisualHitProxy = typeof VISUAL_HIT_REGIONS[VisualHitRegion]["proxy"];
export type WorldVector = readonly [number, number, number];

export interface VisualHitContact {
  readonly sourceActorId: string;
  readonly targetActorId: string;
  readonly segmentId: string;
  readonly windowId: string;
  readonly tick: number;
  readonly pointWorld: WorldVector;
}

export interface VisualHitCueInput {
  readonly id: number;
  readonly region: VisualHitRegion;
  readonly intensity: number;
  readonly directionWorld: WorldVector;
  readonly contact?: VisualHitContact;
}

export interface ValidatedVisualHitCue extends VisualHitCueInput {
  readonly proxy: VisualHitProxy;
  readonly pinnedHead: boolean;
}

export type VisualHitRejectionReason =
  | "invalid-cue"
  | "invalid-id"
  | "invalid-region"
  | "invalid-intensity"
  | "invalid-direction"
  | "invalid-contact"
  | "unknown-actor"
  | "contact-target-mismatch"
  | "duplicate-or-old-id";

export type VisualHitRejection = Readonly<{
  ok: false;
  reason: VisualHitRejectionReason;
}>;
export type VisualHitValidation = VisualHitRejection | Readonly<{
  ok: true;
  cue: ValidatedVisualHitCue;
}>;

export type VisualHitSubmission = VisualHitRejection | Readonly<{
  ok: true;
  actorId: string;
  cue: ValidatedVisualHitCue;
  replacedId: number | null;
}>;

export type VisualHitPhase = "idle" | "queued" | "consumed";
export interface VisualHitStatus {
  readonly actorId: string;
  readonly phase: VisualHitPhase;
  readonly lastAcceptedId: number | null;
  readonly pendingId: number | null;
  readonly pendingRegion: VisualHitRegion | null;
  readonly visualReactionActive: false;
}
export interface VisualHitRouter {
  submit(actorId: string, raw: unknown): VisualHitSubmission;
  take(actorId: string): ValidatedVisualHitCue | null;
  status(actorId: string): VisualHitStatus | null;
  reset(): void;
}

const reject = (reason: VisualHitRejectionReason): VisualHitRejection =>
  Object.freeze({ ok: false, reason });
const objectRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object";
const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const nonnegativeId = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isRegion = (value: unknown): value is VisualHitRegion =>
  typeof value === "string" && Object.hasOwn(VISUAL_HIT_REGIONS, value);
const isVector = (value: unknown): value is [number, number, number] =>
  Array.isArray(value) && value.length === 3 &&
  finite(value[0]) && finite(value[1]) && finite(value[2]);
const freezeVector = (value: WorldVector): WorldVector =>
  Object.freeze([value[0], value[1], value[2]] as const);
const validId = (value: unknown): value is string =>
  typeof value === "string" && value.trim() === value &&
  value.length > 0 && value.length <= 128;

// JSON/JS input is unknown even when TypeScript consumers use the public
// input type. Validate at the ownership boundary before creating a cue.
export function validateVisualHitCue(raw: unknown): VisualHitValidation {
  if (!objectRecord(raw)) return reject("invalid-cue");
  if (!nonnegativeId(raw.id)) return reject("invalid-id");
  if (!isRegion(raw.region)) return reject("invalid-region");
  if (!finite(raw.intensity) || raw.intensity < 0 || raw.intensity > 1)
    return reject("invalid-intensity");
  if (!isVector(raw.directionWorld)) return reject("invalid-direction");
  const length = Math.hypot(...raw.directionWorld);
  if (!Number.isFinite(length) || length < 1e-8) return reject("invalid-direction");
  const descriptor = VISUAL_HIT_REGIONS[raw.region];

  // Optional actual host query evidence. Older manual/replay cues retain
  // their exact shape; the host owns segment-to-region mapping.
  let contact: VisualHitContact | undefined;
  if (raw.contact !== undefined) {
    const c = raw.contact;
    if (!objectRecord(c) || !validId(c.sourceActorId) || !validId(c.targetActorId) ||
      c.sourceActorId === c.targetActorId || !validId(c.segmentId) ||
      !validId(c.windowId) || !nonnegativeId(c.tick) || !isVector(c.pointWorld) ||
      c.pointWorld.some(x => Math.abs(x) > 10000)) return reject("invalid-contact");
    contact = Object.freeze({
      sourceActorId: c.sourceActorId, targetActorId: c.targetActorId,
      segmentId: c.segmentId, windowId: c.windowId, tick: c.tick,
      pointWorld: freezeVector(c.pointWorld),
    });
  }
  const cue: ValidatedVisualHitCue = Object.freeze({
    id: raw.id, region: raw.region, proxy: descriptor.proxy,
    pinnedHead: descriptor.pinnedHead,
    directionWorld: freezeVector([
      raw.directionWorld[0] / length, raw.directionWorld[1] / length, raw.directionWorld[2] / length,
    ]),
    intensity: raw.intensity,
    ...(contact ? {contact} : {}),
  });
  return Object.freeze({ ok: true, cue });
}

interface RouterState {
  lastId: number | null;
  pending: ValidatedVisualHitCue | null;
  phase: VisualHitPhase;
}
export function createVisualHitRouter(actorIds: readonly string[]): VisualHitRouter {
  const fresh = (): RouterState => ({ lastId: null, pending: null, phase: "idle" });
  const actors = new Map(actorIds.map(id => [id, fresh()] as const));

  function submit(actorId: string, raw: unknown): VisualHitSubmission {
    const state = actors.get(actorId);
    if (!state) return reject("unknown-actor");
    const result = validateVisualHitCue(raw);
    if (!result.ok) return result;
    const cue = result.cue;
    if (cue.contact && cue.contact.targetActorId !== actorId)
      return reject("contact-target-mismatch");
    if (state.lastId !== null && cue.id <= state.lastId)
      return reject("duplicate-or-old-id");

    // One bounded pending cue per recipient: a newer cue replaces a pending
    // one and never builds an impulse backlog.
    const replacedId = state.pending?.id ?? null;
    state.lastId = cue.id;
    state.pending = cue;
    state.phase = "queued";
    return Object.freeze({ ok: true, actorId, cue, replacedId });
  }
  function take(actorId: string): ValidatedVisualHitCue | null {
    const state = actors.get(actorId);
    if (!state?.pending) return null;
    const cue = state.pending;
    state.pending = null;
    state.phase = "consumed";
    return cue;
  }
  function status(actorId: string): VisualHitStatus | null {
    const state = actors.get(actorId);
    return state ? Object.freeze({
      actorId, phase: state.phase, lastAcceptedId: state.lastId,
      pendingId: state.pending?.id ?? null, pendingRegion: state.pending?.region ?? null,
      visualReactionActive: false,
    }) : null;
  }
  function reset(): void {
    for (const id of actors.keys()) actors.set(id, fresh());
  }
  return { submit, take, status, reset };
}
