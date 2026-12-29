// Lab-only read-only classification of native peer contact notifications.
// A notification is not a game hit or unique physical collision.
import type { PhysicsBody } from "babylonjs";
import { LAYERS } from "../actor/index.mjs";
const arm = /(?:Arm|Hand)$/;
const trunk = new Set(["Hips", "Spine2"]);
const segment = (body: PhysicsBody) => {
  const key: unknown = body.transformNode.metadata?.visualPhysics?.joint;
  if (typeof key !== "string" || !/^[A-Za-z0-9]+$/.test(key)) {
    throw Error("Missing replay body segment metadata");
  }
  return key;
};
export function observeReplayPeerContacts(bodies: readonly PhysicsBody[]) {
  const a = bodies.filter((b) =>
    b.shape?.filterMembershipMask === LAYERS.VISUAL
  );
  const b = new Set(
    bodies.filter((b) =>
      b.shape?.filterMembershipMask === LAYERS.VISUAL_PARTNER
    ),
  );
  if (a.length !== 13 || b.size !== 13) {
    throw Error("Expected 13 native peer bodies per Actor");
  }
  const pairs = new Map<string, number>();
  const labels = new Map([...a, ...b].map((x) => [x, segment(x)]));
  let total = 0,
    armEvents = 0,
    bodyEvents = 0,
    headEvents = 0,
    peakImpulse = 0,
    disposed = false;
  const unsubscribers: (() => void)[] = [];
  for (const x of a) {
    x.setCollisionCallbackEnabled(true);
    const observable = x.getCollisionObservable();
    const observer = observable.add((ev) => {
      if (disposed) return;
      const other = ev.collider === x
        ? ev.collidedAgainst
        : ev.collidedAgainst === x
        ? ev.collider
        : null;
      if (!other || !b.has(other)) return;
      const left = labels.get(x)!, right = labels.get(other)!;
      const pair = left + " / " + right;
      pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
      total++;
      if (arm.test(left) && arm.test(right)) armEvents++;
      if (
        (arm.test(left) && trunk.has(right)) ||
        (arm.test(right) && trunk.has(left))
      ) bodyEvents++;
      if (left === "Head" || right === "Head") headEvents++;
      if (Number.isFinite(ev.impulse)) {
        peakImpulse = Math.max(peakImpulse, Math.abs(ev.impulse));
      }
    });
    unsubscribers.push(() => observable.remove(observer));
  }
  return Object.freeze({
    status: () =>
      Object.freeze({
        total,
        armEvents,
        bodyEvents,
        headEvents,
        peakImpulse,
        pairs: Object.freeze(
          [...pairs].sort(([a], [b]) => a.localeCompare(b)).map((
            [pair, events],
          ) => Object.freeze({ pair, events })),
        ),
      }),
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const f of unsubscribers) f();
    },
  });
}
