// Lab composition only: host-owned floor/root and two instances of the reusable API.
import type * as Babylon from "babylonjs";
import {
  type ActorBinding,
  createVisualActor,
  LAYERS,
  type RotationCatalog,
  type VisualActor,
} from "../actor/index.mjs";
import { observeReplayPeerContacts } from "./replay-contacts.mjs";
import { createTimelinePlayer, type TimelineHost } from "./timeline-player.mjs";
import type { TimelineActorId } from "./interaction-timeline.mjs";

import { type ReplayTimeline, sampleImportedPose } from "./replay-import.mjs";

export function createReplayScene(
  B: typeof Babylon,
  scene: Babylon.Scene,
  bindings: Readonly<Record<TimelineActorId, ActorBinding>>,
  catalog: RotationCatalog,
) {
  const pe = scene.getPhysicsEngine();
  if (!pe || pe.getPluginVersion() !== 2) {
    throw Error("Replay requires Havok V2");
  }
  if (scene.physicsEnabled) {
    throw Error("Disable implicit scene physics for the Replay Lab clock");
  }
  const node = new B.TransformNode("Replay visual floor", scene);
  node.position.y = -.075;
  const shape = new B.PhysicsShapeBox(
    B.Vector3.Zero(),
    B.Quaternion.Identity(),
    new B.Vector3(24, .15, 24),
    scene,
  );
  shape.filterMembershipMask = LAYERS.VISUAL_WORLD;
  shape.filterCollideMask = LAYERS.VISUAL | LAYERS.VISUAL_PARTNER;
  const floor = new B.PhysicsBody(
    node,
    B.PhysicsMotionType.STATIC,
    false,
    scene,
  );
  floor.shape = shape;
  let first: VisualActor | undefined;
  let second: VisualActor;
  try {
    first = createVisualActor(B, {
      scene,
      visualMembership: LAYERS.VISUAL,
      peerMask: LAYERS.VISUAL_PARTNER,
      combatCatalog: catalog,
    }, bindings.A);
    second = createVisualActor(B, {
      scene,
      visualMembership: LAYERS.VISUAL_PARTNER,
      peerMask: LAYERS.VISUAL,
      combatCatalog: catalog,
    }, bindings.B);
  } catch (error) {
    first?.dispose();
    floor.dispose();
    shape.dispose();
    node.dispose();
    throw error;
  }
  const A = first, Peer = second;
  const actors = Object.freeze({ A, B: Peer });
  let disposed = false, steps = 0, generation = 0;
  let contacts: ReturnType<typeof observeReplayPeerContacts> | undefined;
  const host: TimelineHost = {
    actors,
    setRoot(id, root) {
      const n = bindings[id].root;
      n.position.set(root[0], root[1], root[2]);
      n.rotationQuaternion = B.Quaternion.FromEulerAngles(0, root[3], 0);
      n.computeWorldMatrix(true);
    },
    samplePose(track, tick) {
      return sampleImportedPose(B, track, tick);
    },
    resetPhysics(prepare) {
      contacts?.dispose();
      contacts = undefined;
      A.disable();
      Peer.disable();
      prepare();
      A.enable();
      Peer.enable();
      contacts = observeReplayPeerContacts(
        (pe as Babylon.PhysicsEngineV2).getBodies(),
      );
      steps = 0;
    },
    stepPhysics(dt) {
      // Host advances exactly once, between both actors' before/after calls.
      (pe as Babylon.PhysicsEngineV2)._step(dt);
      steps++;
    },
  };
  return Object.freeze({
    load(fixture: ReplayTimeline) {
      if (disposed) throw Error("Replay scene disposed");
      const version = ++generation;
      const player = createTimelinePlayer(fixture, host);
      const live = () => {
        if (disposed || version !== generation) {
          throw Error("Replay selection expired");
        }
      };
      return Object.freeze({
        step: () => {
          live();
          return player.step();
        },
        seek: (tick: number) => {
          live();
          player.seek(tick);
        },
        restart: () => {
          live();
          player.restart();
        },
        status: () => {
          live();
          return player.status();
        },
      });
    },
    actors,
    steps: () => steps,
    contactStatus: () => contacts?.status() ?? null,
    dispose() {
      if (disposed) return;
      disposed = true;
      contacts?.dispose();
      A.dispose();
      Peer.dispose();
      floor.dispose();
      shape.dispose();
      node.dispose();
    },
  });
}
