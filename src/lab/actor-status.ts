import type { Vector3 } from "babylonjs";
import type { ActorHitStatus } from "../actor/expressive-visual-ragdoll.ts";

// Read-only structural contract: no dependency on the Duet lab implementation.
export interface ActorStatusSource {
  readonly actors: readonly { readonly name: string }[];
  playerBodySamples(): readonly {
    readonly body: Vector3;
    readonly root: Vector3;
  }[];
  visualHitStatus(actorId: string): ActorHitStatus | null;
  sourceProfile(actorId: string): string | null;
}
export interface ActorStatusOptions {
  ticks?: number;
  frozen?: boolean;
  speed?: number;
  overlays?: Partial<
    Record<
      | "playerBody"
      | "hitbox"
      | "ragdoll"
      | "shownPlayerBody"
      | "shownHitbox"
      | "shownRagdoll",
      number
    >
  >;
}
// Display-only snapshot for the lab HUD. It reads the actual reaction and host
// samples without consuming queued cues or modifying any physics or source pose.
export function readActorStatus(
  demo: ActorStatusSource,
  { ticks = 0, frozen = false, speed = 1, overlays = {} }: ActorStatusOptions =
    {},
) {
  const bodies = demo.playerBodySamples();
  const actors = demo.actors.map((actor, i) => {
    const s = demo.visualHitStatus(actor.name), sample = bodies[i];
    const active = Boolean(s?.visualReactionActive),
      queued = s?.pendingId != null;
    const phase = active && s
      ? s.reactionPhase
      : queued
      ? "queued"
      : "tracking";
    const current = active && s
      ? Object.freeze({
        cueId: s.cueId,
        region: s.region,
        progress: s.progress,
        animationSource: s.animationSource ?? null,
        animationRequested: s.options?.animation === true,
        impulseRequested: s.options?.impulse === true,
        impulseApplied: s.impulseApplied === true,
        slack: s.options?.slack === true,
        coalescedCount: s.coalescedCount,
      })
      : null;
    return Object.freeze({
      id: actor.name,
      phase,
      source: demo.sourceProfile(actor.name),
      current,
      queued: queued && s
        ? Object.freeze({ cueId: s.pendingId, region: s.pendingRegion })
        : null,
      authority: sample ? "playerbody" : "demo",
      hostPosition: sample ? Object.freeze(sample.body.asArray()) : null,
      rootOffset: sample ? sample.body.subtract(sample.root).length() : null,
    });
  });
  return Object.freeze({
    actors: Object.freeze(actors),
    transport: Object.freeze({ ticks, seconds: ticks / 60, frozen, speed }),
    overlays: Object.freeze({
      playerBody: overlays.playerBody ?? 0,
      hitbox: overlays.hitbox ?? 0,
      ragdoll: overlays.ragdoll ?? 0,
      shownPlayerBody: overlays.shownPlayerBody ?? 0,
      shownHitbox: overlays.shownHitbox ?? 0,
      shownRagdoll: overlays.shownRagdoll ?? 0,
    }),
  });
}
