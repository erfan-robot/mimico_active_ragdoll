import type * as Babylon from "babylonjs";
import type { Quaternion, Scene, TransformNode, Vector3 } from "babylonjs";
import {
  type GroundedPair,
  LabPlayerBody,
  resolvePlayerBodyMovementPair,
} from "../src/lab-player-body.ts";
import { createColliderDebug, type DebugActor } from "../src/collider-debug.ts";
import type { PlayerHitboxRig } from "../src/player-hitboxes.ts";
import type { HostHitEvent } from "../src/host-hit-windows.ts";
declare const B: typeof Babylon,
  scene: Scene,
  position: Vector3,
  rotation: Quaternion,
  root: TransformNode;
declare const actors: readonly DebugActor[],
  hits: readonly ReturnType<PlayerHitboxRig["snapshot"]>[],
  events: readonly HostHitEvent[];
const body = new LabPlayerBody(B, scene, "A", position, rotation);
body.setTransform(position, rotation);
body.follow(root);
const pair: GroundedPair = [[0, 0, 0], [1, 0, 0]];
const fraction: number = resolvePlayerBodyMovementPair(pair, pair).fraction;
void fraction;
const overlay = createColliderDebug(B, scene);
overlay.sync(actors, [body], hits);
overlay.syncHitContacts(events);
overlay.setVisibility({ playerBody: true, activeActors: ["A"] });
// @ts-expect-error a grounded pair must contain two positions
resolvePlayerBodyMovementPair([[0, 0, 0]], pair);
// @ts-expect-error visibility switches are boolean
overlay.setVisibility({ ragdoll: "enabled" });
// @ts-expect-error DebugActor is a read-only structural source, not a string.
overlay.sync(["A"], [body]);
