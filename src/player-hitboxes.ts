import type { Node, TransformNode } from "babylonjs";
import type {SphereShape} from "./actor/visual-physics-profile.mjs";
import { clamp, worldPosition } from "./actor/rig-math.mjs";
import {
  VISUAL_HIT_REGIONS,
  type VisualHitRegion,
  type WorldVector,
} from "./actor/visual-hit-cue.mjs";

export interface PlayerHitboxSegment {
  readonly id: string;
  readonly region: VisualHitRegion;
  readonly from: string;
  readonly to: string;
  readonly radius: number;
}
interface PlayerHitboxBase {
  readonly actorId:string;readonly id:string;readonly region:VisualHitRegion;
  readonly layer:typeof PLAYER_HIT_QUERY;
  readonly a:WorldVector;readonly b:WorldVector;readonly radius:number;
}
export type PlayerHitboxShape=PlayerHitboxBase & (
  {readonly kind:"capsule"} | {readonly kind:"sphere";readonly center:WorldVector}
);
export interface PlayerHitboxHit {
  readonly actorId: string;
  readonly segmentId: string;
  readonly region: VisualHitRegion;
  readonly pointWorld: WorldVector;
  readonly axisDistance: number;
}
export interface PlayerHitboxBinding {
  readonly actorId: string;
  readonly root: TransformNode;
  readonly joints: ReadonlyMap<string, TransformNode>;
  readonly headSphere?:SphereShape;
}
export interface PlayerHitboxQuery {
  readonly actorId: string;
  readonly layer: number;
  readonly center: readonly number[];
  readonly radius: number;
}
export interface PlayerHitboxRig {
  readonly actorId: string;
  setActive(value: boolean): void;
  snapshot(): Readonly<
    { actorId: string; active: boolean; shapes: readonly PlayerHitboxShape[] }
  >;
  querySphere(query: PlayerHitboxQuery): readonly PlayerHitboxHit[];
  dispose(): void;
}

// A LOGICAL query-only channel. Never assign this bit to a Havok shape.
// The mock host owns the profile; it is not derived from visual colliders.
export const PLAYER_HIT_QUERY = 32;
const segment = (
  id: string,
  region: VisualHitRegion,
  from: string,
  to: string,
  radius: number,
): PlayerHitboxSegment => Object.freeze({ id, region, from, to, radius });
export const PLAYER_HITBOX_PROFILE = Object.freeze([
  segment("head", "head", "Head", "HeadTop_End", .28),
  segment("pelvis", "torso", "Hips", "Spine", .14),
  segment("abdomen", "torso", "Spine", "Spine1", .14),
  segment("chest", "torso", "Spine1", "Spine2", .15),
  segment("upperChest", "torso", "Spine2", "Neck", .15),
  ...["Left", "Right"].flatMap((side) => {
    const prefix = side.toLowerCase(),
      arm: VisualHitRegion = side === "Left" ? "leftArm" : "rightArm",
      leg: VisualHitRegion = side === "Left" ? "leftLeg" : "rightLeg";
    return [
      segment(prefix + "UpperArm", arm, side + "Arm", side + "ForeArm", .065),
      segment(prefix + "Forearm", arm, side + "ForeArm", side + "Hand", .055),
      segment(prefix + "Hand", arm, side + "Hand", side + "HandIndex1", .075),
      segment(prefix + "Thigh", leg, side + "UpLeg", side + "Leg", .09),
      segment(prefix + "Shin", leg, side + "Leg", side + "Foot", .075),
      segment(prefix + "Foot", leg, side + "Foot", side + "ToeBase", .08),
    ];
  }),
]);
const validId = (id: unknown): id is string =>
  typeof id === "string" && id.trim() === id && id.length > 0 &&
  id.length <= 128;
const finite3 = (v: unknown): v is WorldVector =>
  Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const finitePoint = (v: unknown): v is WorldVector =>
  finite3(v) && v.every((x) => Math.abs(x) <= 10000);
const sub = (a: readonly number[], b: readonly number[]) =>
    a.map((v, i) => v - b[i]),
  dot = (a: readonly number[], b: readonly number[]) =>
    a.reduce((s, v, i) => s + v * b[i], 0);
const validLength = (n: number) => Number.isFinite(n) && n > 1e-6;
const freezeVec = (p: readonly number[]): WorldVector =>
  Object.freeze([p[0], p[1], p[2]] as const);
function validTransform(node: unknown): node is TransformNode {
  const n = node as TransformNode | null | undefined;
  const q = n?.rotationQuaternion;
  return !!n && !n.isDisposed?.() && finite3(n.position?.asArray()) &&
    finite3(n.scaling?.asArray()) &&
    n.scaling.asArray().every((v) => Math.abs(v) > 1e-8) &&
    (q
      ? q.asArray().every(Number.isFinite) &&
        Number.isFinite(q.lengthSquared()) && q.lengthSquared() > 1e-8
      : finite3(n.rotation?.asArray()));
}
function below(n: TransformNode, root: TransformNode) {
  const visited = new Set<Node>();
  for (let p: Node | null = n; p && !visited.has(p); p = p.parent) {
    if (!validTransform(p)) return false;
    if (p === root) return true;
    visited.add(p);
  }
  return false;
}
function capsulePoint(center: WorldVector, shape: PlayerHitboxShape) {
  const d = sub(shape.b, shape.a), q = sub(center, shape.a);
  const t = shape.kind==="sphere"?0:clamp(dot(q, d) / dot(d, d), 0, 1);
  const axis = shape.a.map((v, i) => v + d[i] * t);
  const delta = sub(center, axis), distance = Math.hypot(...delta);
  // A point in BOTH shapes: center if inside target; nearest target
  // surface otherwise (only returned when the query sphere overlaps it).
  const point = distance <= shape.radius
    ? center
    : axis.map((v, i) => v + delta[i] * shape.radius / distance);
  return { point, distance };
}

// Borrow ONLY the explicitly supplied source nodes. No physics bodies,
// meshes, observers, collision callbacks, source writes or world steps.
// Each snapshot samples the live authoritative pose; no stale cached geometry.
export function createPlayerHitboxRig(
  binding: PlayerHitboxBinding,
): PlayerHitboxRig;
export function createPlayerHitboxRig(
  { actorId, root, joints, headSphere }: Partial<PlayerHitboxBinding> = {},
): PlayerHitboxRig {
  if (!validId(actorId) || !validTransform(root) || !(joints instanceof Map)) {
    throw Error("Invalid PlayerBody hitbox binding");
  }
  if(headSphere&&(headSphere.kind!=="sphere"||!finite3(headSphere.center)||!Number.isFinite(headSphere.radius)||headSphere.radius<=0||headSphere.radius>1))throw Error("Invalid head hit sphere");
  const fittedHead=headSphere?Object.freeze({center:freezeVec(headSphere.center),radius:headSphere.radius}):null;
  const boundActorId = actorId;
  const required = [
    ...new Set(PLAYER_HITBOX_PROFILE.flatMap((s) => [s.from, s.to])),
  ];
  const mapped = required.map((key) => joints.get(key));
  if (
    new Set(mapped).size !== mapped.length ||
    mapped.some((n) => !n || n === root || n.getScene?.() !== root.getScene?.())
  ) {
    throw Error("Invalid or duplicate PlayerBody source joints");
  }
  const source = new Map<string, TransformNode>(
    required.map((key, i) => [key, mapped[i]!]),
  );
  let sourceRoot: TransformNode | null = root, active = false, disposed = false;
  const lengths = new Map<string, { localLength: number; length: number }>();
  function requireLive() {
    if (disposed) throw Error("PlayerBody hitbox rig disposed");
  }
  function readShapes(calibrate = false): readonly PlayerHitboxShape[] {
    requireLive();
    if (!validTransform(sourceRoot)) {
      throw Error("Invalid PlayerBody source root");
    }
    const liveRoot = sourceRoot;
    return Object.freeze(PLAYER_HITBOX_PROFILE.map((def) => {
      const from = source.get(def.from), to = source.get(def.to);
      if (
        !from || !to || from === to || to.parent !== from ||
        !below(from, liveRoot) || !validTransform(to)
      ) {
        throw Error("Invalid PlayerBody source segment " + def.id);
      }
      if (!Object.hasOwn(VISUAL_HIT_REGIONS, def.region)) {
        throw Error("Unknown PlayerBody hit region " + def.region);
      }
      const localLength = to.position.length(),
        a = worldPosition(from).asArray(),
        b = worldPosition(to).asArray();
      const length = Math.hypot(...sub(b, a));
      if (
        !validLength(localLength) || !finitePoint(a) || !finitePoint(b) ||
        !validLength(length) || length > 3
      ) {
        throw Error("Invalid PlayerBody segment bounds " + def.id);
      }
      if (calibrate) lengths.set(def.id, { localLength, length });
      else {
        const baseline = lengths.get(def.id)!;
        // Current grounded mock-host asset uses rigid local bone lengths,
        // with tolerance only for floating point and modest asset scaling.
        if (
          Math.abs(localLength / baseline.localLength - 1) > .01 ||
          Math.abs(length / baseline.length - 1) > .25
        ) {
          throw Error("PlayerBody segment length changed " + def.id);
        }
      }
      if(def.id==="head"&&fittedHead){
        // Same calibrated local sphere as the compact visible/physical head,
        // sampled on the authoritative source instead of its cosmetic proxy.
        const p=worldPosition(from),q=from.absoluteRotationQuaternion.clone();
        from.computeWorldMatrix(true).decompose(undefined,q,p);
        const local=p.clone().copyFromFloats(...fittedHead.center),offset=p.clone().setAll(0);
        local.rotateByQuaternionToRef(q.normalize(),offset);const center=freezeVec(p.add(offset).asArray());
        if(!finitePoint(center))throw Error("Invalid head hit sphere position");
        return Object.freeze({actorId:boundActorId,id:def.id,region:def.region,kind:"sphere",layer:PLAYER_HIT_QUERY,a:center,b:center,center,radius:fittedHead.radius});
      }
      return Object.freeze({
        actorId: boundActorId,
        id: def.id,
        region: def.region,
        kind: "capsule",
        layer: PLAYER_HIT_QUERY,
        a: freezeVec(a),
        b: freezeVec(b),
        radius: def.radius,
      });
    }));
  }
  readShapes(true);
  function setActive(value: boolean) {
    requireLive();
    if (typeof value !== "boolean") {
      throw Error("Expected explicit hitbox activation boolean");
    }
    // Validate before enabling. Inactive state always returns no candidates.
    if (value) readShapes();
    active = value;
  }
  function snapshot() {
    return Object.freeze({
      actorId: boundActorId,
      active,
      shapes: readShapes(),
    });
  }
  function querySphere(
    { actorId: requester, layer, center, radius }: Partial<PlayerHitboxQuery> =
      {},
  ): readonly PlayerHitboxHit[] {
    requireLive();
    if (!active || requester === boundActorId || layer !== PLAYER_HIT_QUERY) {
      return Object.freeze([]);
    }
    if (
      !validId(requester) || !finitePoint(center) ||
      typeof radius !== "number" || !Number.isFinite(radius) || radius <= 0 ||
      radius > 3
    ) {
      throw Error("Invalid host hit query");
    }
    const hits: PlayerHitboxHit[] = [];
    for (const shape of readShapes()) {
      const { point, distance } = capsulePoint(center, shape);
      if (distance <= shape.radius + radius) {
        hits.push(
          Object.freeze({
            actorId: boundActorId,
            segmentId: shape.id,
            region: shape.region,
            pointWorld: freezeVec(point),
            axisDistance: distance,
          }),
        );
      }
    }
    return Object.freeze(
      hits.sort((a, b) =>
        a.axisDistance - b.axisDistance ||
        (a.segmentId < b.segmentId ? -1 : a.segmentId > b.segmentId ? 1 : 0)
      ),
    );
  }
  function dispose() {
    if (disposed) return;
    active = false;
    disposed = true;
    source.clear();
    lengths.clear();
    sourceRoot = null;
  }
  return Object.freeze({
    actorId: boundActorId,
    setActive,
    snapshot,
    querySphere,
    dispose,
  });
}
