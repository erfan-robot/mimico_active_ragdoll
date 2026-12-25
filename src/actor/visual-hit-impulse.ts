// A purely artistic, bounded native impulse delivered to one visual body.
// Never takes a host body, a gameplay hit event, or an arbitrary physics body.
import type * as Babylon from "babylonjs";
import type { Vector3 } from "babylonjs";
import { validateVisualHitCue, type VisualHitProxy, type VisualHitRejectionReason } from "./visual-hit-cue.mjs";
import { LAYERS } from "./visual-physics-profile.mjs";

export type ImpulseEngine = Pick<typeof Babylon, "Vector3" | "PhysicsMotionType">;
// Structural view of the parts of ActiveVisualRagdoll that are read here.
export interface ImpulseItem {
  readonly key: string;
  readonly link: unknown;
  readonly follower?: unknown;
  readonly mass: number;
  readonly node: { readonly position: Vector3 };
  readonly shape: { readonly filterMembershipMask: number; readonly filterCollideMask: number };
  readonly body: {
    getMotionType(): number;
    applyImpulse(impulse: Vector3, location: Vector3): void;
  };
}
export interface ImpulseTarget {
  readonly B: ImpulseEngine;
  readonly enabled: boolean;
  readonly visualLayer: number;
  readonly items: readonly ImpulseItem[];
}
export type ImpulseRejectionReason =
  | VisualHitRejectionReason
  | "visual-ragdoll-inactive"
  | "not-a-visual-dynamic-proxy"
  | "invalid-visual-proxy-pose";
export type ImpulseResult =
  | Readonly<{ ok: false; applied: false; reason: ImpulseRejectionReason }>
  | Readonly<{ ok: true; applied: boolean; proxy: VisualHitProxy; magnitude: number }>;
export interface VisualImpulseGate {
  apply(ragdoll: ImpulseTarget | null | undefined, raw: unknown): ImpulseResult;
  reset(): void;
}

const MAX_IMPULSE = 1;
const IMPULSE_PER_MASS = .7;
const MAX_LEVER_ARM = .08;
const GAMEPLAY = LAYERS.GAMEPLAY | LAYERS.GAMEPLAY_WORLD;
const VISUAL = LAYERS.VISUAL | LAYERS.VISUAL_PARTNER;

const reject = (reason: ImpulseRejectionReason): ImpulseResult =>
  Object.freeze({ ok: false, applied: false, reason });

function isVisualDynamicProxy(ragdoll: ImpulseTarget, item: ImpulseItem): boolean {
  // Reject non-driven/follower entries before touching native physics data.
  // Legacy JS consumers may supply a partial item even though the TS type
  // requires shape/body for a live dynamic proxy.
  if (!item.link || item.follower || !item.shape || !item.body ||
      typeof item.body.getMotionType !== "function" || typeof item.body.applyImpulse !== "function") return false;
  const { filterMembershipMask: member, filterCollideMask: collide } = item.shape;
  return item.body.getMotionType() === ragdoll.B.PhysicsMotionType.DYNAMIC &&
    member === ragdoll.visualLayer && (ragdoll.visualLayer & VISUAL) !== 0 &&
    ((member | collide) & GAMEPLAY) === 0 &&
    Number.isFinite(item.mass) && item.mass > 0;
}

export function createVisualImpulseGate(): VisualImpulseGate {
  let lastId: number | null = null;

  function apply(ragdoll: ImpulseTarget | null | undefined, raw: unknown): ImpulseResult {
    const checked = validateVisualHitCue(raw);
    if (!checked.ok) return reject(checked.reason);
    if (!ragdoll?.enabled) return reject("visual-ragdoll-inactive");
    const { cue } = checked;
    if (lastId !== null && cue.id <= lastId) return reject("duplicate-or-old-id");
    const item = ragdoll.items.find((x) => x.key === cue.proxy);
    if (!item || !isVisualDynamicProxy(ragdoll, item)) return reject("not-a-visual-dynamic-proxy");

    const magnitude = Math.min(MAX_IMPULSE, item.mass * IMPULSE_PER_MASS) * cue.intensity;
    if (magnitude === 0) {
      lastId = cue.id;
      return Object.freeze({ ok: true, applied: false, proxy: cue.proxy, magnitude });
    }
    const B = ragdoll.B;
    if (!item.node?.position || typeof item.node.position.clone !== "function") return reject("invalid-visual-proxy-pose");
    const direction = new B.Vector3(...cue.directionWorld), point = item.node.position.clone();
    if (!point.asArray().every(Number.isFinite)) return reject("invalid-visual-proxy-pose");
    // A source hit point is NOT the current cosmetic proxy position. Limit
    // the lever arm to a small visual-only offset; pinned-head hits retain
    // the torso-center fallback. Existing cues still use the proxy center.
    if (cue.contact && !cue.pinnedHead) {
      const offset = new B.Vector3(...cue.contact.pointWorld).subtract(point);
      const distance = offset.length();
      if (Number.isFinite(distance) && distance > 1e-8) {
        point.addInPlace(offset.scale(Math.min(1, MAX_LEVER_ARM / distance)));
      }
    }
    item.body.applyImpulse(direction.scale(magnitude), point);
    lastId = cue.id;
    return Object.freeze({ ok: true, applied: true, proxy: cue.proxy, magnitude });
  }
  function reset(): void {
    lastId = null;
  }
  return { apply, reset };
}
