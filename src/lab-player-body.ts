import type * as Babylon from "babylonjs";
import type {
  PhysicsBody,
  PhysicsShapeCapsule,
  Quaternion,
  Scene,
  TransformNode,
  Vector3,
} from "babylonjs";
import { LAYERS } from "./actor/visual-physics-profile.mjs";
import type { WorldVector } from "./actor/visual-hit-cue.mjs";
export type PlayerBodyEngine = Pick<
  typeof Babylon,
  | "TransformNode"
  | "PhysicsShapeCapsule"
  | "Vector3"
  | "PhysicsBody"
  | "PhysicsMotionType"
>;
export type GroundedPair = readonly [WorldVector, WorldVector];

// Lab-only example of host authority. These primitive dimensions are a
// mock host choice, not a shape derived from the visual ragdoll or game rules.
export const LAB_PLAYER_CAPSULE = Object.freeze({
  a: Object.freeze([0, .30, 0] as const),
  b: Object.freeze([0, 1.35, 0] as const),
  radius: .30,
});

// Two upright grounded mock-host capsules. Sweep relative horizontal motion
// so even a command that swaps sides in one tick cannot tunnel through.
// Stop both at first contact; deliberately no sliding, arbitrary terrain,
// dynamic response or visual feedback. Callers must supply separated starts.
export function resolvePlayerBodyMovementPair(
  start: GroundedPair,
  requested: GroundedPair,
) {
  const valid = (pair: unknown): pair is GroundedPair =>
    Array.isArray(pair) && pair.length === 2 && pair.every(
      (p) =>
        Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) &&
        p[1] === 0,
    );
  if (!valid(start) || !valid(requested)) {
    throw Error("Expected two finite grounded capsule positions");
  }
  const relative = (
    pair: GroundedPair,
  ) => [pair[1][0] - pair[0][0], pair[1][2] - pair[0][2]];
  const r = relative(start), end = relative(requested);
  const d = end.map((x, i) => x - r[i]),
    dot = (a: readonly number[], b: readonly number[]) =>
      a[0] * b[0] + a[1] * b[1];
  const diameter = 2 * LAB_PLAYER_CAPSULE.radius;
  const c = dot(r, r) - diameter * diameter, a = dot(d, d), b = dot(r, d);
  if (c < -1e-10) throw Error("PlayerBody movement starts interpenetrating");
  let fraction = 1;
  if (a > 0 && b < 0) {
    const discriminant = b * b - a * Math.max(0, c);
    if (discriminant > 0) {
      // Stable smaller root of a*t²+2*b*t+c=0.
      fraction = Math.min(1, Math.max(0, c) / (-b + Math.sqrt(discriminant)));
    }
  }
  return {
    fraction,
    positions: start.map((p, i) =>
      fraction === 1
        ? [...requested[i]]
        : p.map((v, j) => v + (requested[i][j] - v) * fraction)
    ),
  };
}

export class LabPlayerBody {
  readonly B: PlayerBodyEngine;
  readonly node: TransformNode;
  readonly targetPosition: Vector3;
  readonly targetRotation: Quaternion;
  readonly shape: PhysicsShapeCapsule;
  readonly body: PhysicsBody;
  disposed: boolean;
  constructor(
    B: PlayerBodyEngine,
    scene: Scene,
    id: string,
    position: Vector3,
    rotation: Quaternion,
  ) {
    this.B = B;
    this.node = new B.TransformNode("PLAYER_BODY_" + id, scene);
    this.node.position.copyFrom(position);
    this.node.rotationQuaternion = rotation.clone();
    this.targetPosition = position.clone();
    this.targetRotation = rotation.clone().normalize();
    this.shape = new B.PhysicsShapeCapsule(
      B.Vector3.FromArray(LAB_PLAYER_CAPSULE.a),
      B.Vector3.FromArray(LAB_PLAYER_CAPSULE.b),
      LAB_PLAYER_CAPSULE.radius,
      scene,
    );
    // Example host policy: interact with gameplay world only.
    // The host game decides its real shape and collision/query policy.
    this.shape.filterMembershipMask = LAYERS.GAMEPLAY;
    this.shape.filterCollideMask = LAYERS.GAMEPLAY_WORLD;
    this.body = new B.PhysicsBody(
      this.node,
      B.PhysicsMotionType.ANIMATED,
      false,
      scene,
    );
    this.body.shape = this.shape;
    this.body.setGravityFactor(0);
    this.disposed = false;
  }
  setTransform(position: Vector3, rotation: Quaternion) {
    if (this.disposed) throw Error("PlayerBody disposed");
    if (
      !position?.asArray().every(Number.isFinite) ||
      !rotation?.asArray().every(Number.isFinite) ||
      rotation.lengthSquared() < 1e-8
    ) throw Error("Invalid host transform");
    // Only the mock host calls this. The visual actor never writes back.
    this.targetPosition.copyFrom(position);
    this.targetRotation.copyFrom(rotation).normalize();
    this.node.position.copyFrom(this.targetPosition);
    this.node.rotationQuaternion!.copyFrom(this.targetRotation);
    this.holdTarget();
  }
  holdTarget() {
    if (this.disposed) return;
    // Animated Havok bodies retain velocity from the last target command.
    // Reassert the last host-owned target each step, even with no new input,
    // so a paused/stationary mock PlayerBody cannot drift after a move/reset.
    this.body.setTargetTransform(this.targetPosition, this.targetRotation);
  }
  follow(root: TransformNode) {
    root.position.copyFrom(this.node.position);
    root.rotationQuaternion!.copyFrom(this.node.rotationQuaternion!);
    root.computeWorldMatrix(true);
  }
  snapshot() {
    return {
      position: this.node.position.clone(),
      rotation: this.node.rotationQuaternion!.clone(),
    };
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.body.dispose();
    this.shape.dispose();
    this.node.dispose();
  }
}
