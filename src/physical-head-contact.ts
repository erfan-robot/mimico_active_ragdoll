import type * as Babylon from "babylonjs";
import type {
  Mesh,
  PhysicsBody,
  PhysicsShapeSphere,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from "babylonjs";
import { HEAD_CLEARANCE_PROFILE } from "./actor/head-clearance-profile.mjs";

// A lab-only collision layer: neither the gameplay bodies nor the existing
// visual limb/head followers can collide with these two dynamic spheres.
export const HEAD_CONTACT_LAYER = 32;
export const HEAD_CONTACT_RADIUS = HEAD_CLEARANCE_PROFILE.radius;
type Engine = Pick<
  typeof Babylon,
  | "Vector3"
  | "Quaternion"
  | "TransformNode"
  | "PhysicsBody"
  | "PhysicsShapeSphere"
  | "PhysicsMotionType"
  | "PhysicsPrestepType"
  | "MeshBuilder"
  | "StandardMaterial"
  | "Color3"
>;
type Centers = readonly [Vector3, Vector3];
interface Proxy {
  node: TransformNode;
  body: PhysicsBody;
  shape: PhysicsShapeSphere;
  mesh: Mesh;
  material: StandardMaterial;
}
const clamp = (x: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, x));
const finite = (v: Vector3) => v.asArray().every(Number.isFinite);
const MASS = 2.6;

/** Actual mutually colliding spheres, softly pulled toward animation centers.
 * Their displacement during native contact drives an existing bounded visual
 * neck/torso response; the actual visual skeleton never detaches or moves the host.
 * Owns and disposes resources, leaves all original actor shapes unchanged. */
export function createPhysicalHeadContact(
  B: Engine,
  scene: Scene,
  centers: Centers,
  radius=HEAD_CONTACT_RADIUS,
) {
  if (!Number.isFinite(radius)||radius<=0||radius>1||!centers.every(finite)) throw Error("Invalid head centers");
  const proxies: Proxy[] = [];
  let contact = true, debug = false, resetPending = false, disposed = false;
  let events = 0, recent = 0, stepEvents = 0, peakImpulse = 0, demand = 0;
  const drop = (p: Proxy) => {
    p.body.dispose();
    p.shape.dispose();
    p.mesh.dispose();
    p.material.dispose();
    p.node.dispose();
  };
  let pending: Partial<Proxy> = {};
  try {
    for (let i = 0; i < 2; i++) {
      const node = pending.node = new B.TransformNode(
        `Head contact sphere ${i}`,
        scene,
      );
      node.position.copyFrom(centers[i]);
      node.rotationQuaternion = B.Quaternion.Identity();
      node.computeWorldMatrix(true);
      const body = pending.body = new B.PhysicsBody(
        node,
        B.PhysicsMotionType.DYNAMIC,
        false,
        scene,
      );
      const shape = pending.shape = new B.PhysicsShapeSphere(
        B.Vector3.Zero(),
        radius,
        scene,
      );
      shape.filterMembershipMask = HEAD_CONTACT_LAYER;
      shape.filterCollideMask = HEAD_CONTACT_LAYER;
      shape.material = { friction: 0, restitution: .12 };
      body.shape = shape;
      body.setMassProperties({ mass: MASS });
      body.setGravityFactor(0);
      body.setLinearDamping(.35);
      body.setAngularDamping(1);
      const mesh = pending.mesh = B.MeshBuilder.CreateSphere(
        `Head contact wire ${i}`,
        {
          diameter: radius * 2,
          segments: 12,
        },
        scene,
      );
      const material = pending.material = new B.StandardMaterial(
        `Head contact debug ${i}`,
        scene,
      );
      material.emissiveColor = new B.Color3(1, .65, .15);
      material.wireframe = true;
      material.alpha = .65;
      mesh.material = material;
      mesh.parent = node;
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.renderingGroupId = 3;
      mesh.setEnabled(false);
      proxies.push({ node, body, shape, mesh, material });
      pending = {};
    }
  } catch (error) {
    pending.body?.dispose();
    pending.shape?.dispose();
    pending.mesh?.dispose();
    pending.material?.dispose();
    pending.node?.dispose();
    for (const p of proxies) drop(p);
    throw error;
  }
  const [a, b] = proxies;
  a.body.setCollisionCallbackEnabled(true);
  a.body.getCollisionObservable().add((ev) => {
    const other = ev.collider === a.body ? ev.collidedAgainst : ev.collider;
    if (!contact || other !== b.body) return;
    events++;
    stepEvents++;
    recent = 12;
    if (Number.isFinite(ev.impulse)) {
      peakImpulse = Math.max(peakImpulse, Math.abs(ev.impulse || 0));
    }
  });
  function reset(next: Centers) {
    if (disposed || !next.every(finite)) return;
    events =
      recent =
      stepEvents =
      peakImpulse =
      demand =
        0;
    resetPending = true;
    // Do not spawn deeply interpenetrating dynamic bodies when scrubbing or
    // resetting. Only their private proxy centers are separated, never the roots.
    const delta = next[1].subtract(next[0]);
    const midpoint = next[0].add(next[1]).scale(.5);
    const axis = delta.lengthSquared() > 1e-8
      ? delta.normalize()
      : new B.Vector3(1, 0, 0);
    const separated = contact &&
      B.Vector3.Distance(next[0], next[1]) < 2 * radius;
    proxies.forEach((p, i) => {
      p.node.position.copyFrom(
        separated
          ? midpoint.add(axis.scale((i ? 1 : -1) * radius))
          : next[i],
      );
      p.node.rotationQuaternion!.copyFrom(B.Quaternion.Identity());
      p.node.computeWorldMatrix(true);
      p.body.setLinearVelocity(B.Vector3.Zero());
      p.body.setAngularVelocity(B.Vector3.Zero());
      p.body.setPrestepType(B.PhysicsPrestepType.TELEPORT);
    });
  }
  function beforeStep(targets: Centers, dt = 1 / 60) {
    if (disposed || !targets.every(finite)) return;
    stepEvents = 0;
    recent = Math.max(0, recent - 1);
    if (!contact) {
      // Collision-disabled debug spheres remain in the current head positions.
      // No response is generated while they are disabled.
      reset(targets);
      return;
    }
    if (resetPending) return;
    for (const [i, p] of proxies.entries()) {
      const velocity = p.body.getLinearVelocity(),
        error = targets[i].subtract(p.node.position);
      if (!finite(velocity) || !finite(error) || error.lengthSquared() > 9) {
        reset(targets);
        return;
      }
      // Soft velocity servo with a bounded impulse per fixed step. Native
      // collision response is not overwritten by teleports during normal play.
      let goal = error.scale(10);
      if (goal.length() > 4) goal = goal.normalize().scale(4);
      let dv = goal.subtract(velocity).scale(1 - Math.exp(-14 * dt));
      if (dv.length() > .8) dv = dv.normalize().scale(.8);
      p.body.applyImpulse(dv.scale(MASS), p.node.position);
    }
  }
  function afterStep(targets: Centers) {
    if (disposed) return;
    if (resetPending) {
      for (const p of proxies) {
        p.body.setPrestepType(B.PhysicsPrestepType.DISABLED);
      }
      resetPending = false;
    }
    if (
      !contact || !targets.every(finite) ||
      !proxies.every((p) => finite(p.node.position))
    ) {
      demand = 0;
      return;
    }
    // Only native contact callbacks can activate a response. Ordinary
    // tracking lag by itself cannot produce a collision reaction.
    const displacement = (a.node.position.subtract(targets[0]).length() +
      b.node.position.subtract(targets[1]).length()) * .5;
    demand = recent > 0 ? clamp(displacement / .25, 0, 1) : 0;
  }
  function setContact(on: boolean, targets: Centers) {
    if (disposed || on === contact) return;
    contact = on;
    for (const p of proxies) {
      p.shape.filterCollideMask = on ? HEAD_CONTACT_LAYER : 0;
    }
    reset(targets);
  }
  function setDebug(on: boolean) {
    if (disposed || on === debug) return;
    debug = on;
    for (const p of proxies) p.mesh.setEnabled(on);
  }
  function status() {
    const distance = B.Vector3.Distance(a.node.position, b.node.position);
    return Object.freeze({
      events,
      stepEvents,
      peakImpulse,
      demand,
      distance,
      overlap: Math.max(0, 2 * radius - distance),
      radius: radius,
    });
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const p of proxies) drop(p);
  }
  reset(centers);
  return {
    reset,
    beforeStep,
    afterStep,
    setContact,
    setDebug,
    status,
    centers:()=>proxies.map(p=>p.node.position.clone()),
    dispose,
  };
}
