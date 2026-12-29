// Lab composition only: host-owned floor/root and two instances of the reusable API.
import type * as Babylon from "babylonjs";
import {
  type ActorBinding,
  createVisualActor,
  LAYERS,
  type RotationCatalog,
  type VisualActor,
} from "../actor/index.mjs";
import {
  TRACKING_PROFILE_DEFAULT,
  TRACKING_PROFILE_SOFT_ARMS,
} from "../actor/visual-physics-profile.mjs";
import { observeReplayPeerContacts } from "./replay-contacts.mjs";
import { createTimelinePlayer, type TimelineHost } from "./timeline-player.mjs";
import type { TimelineActorId } from "./interaction-timeline.mjs";

import { type ReplayTimeline, sampleImportedPose } from "./replay-import.mjs";

export type ReplayProfile = "grounded" | "playful" | "softArms";
export interface ReplayComparison {
  readonly profile: ReplayProfile;
  readonly peerContact: boolean;
}
const defaultComparison: ReplayComparison = Object.freeze({
  profile: "grounded",
  peerContact: true,
});
function validateComparison(next: ReplayComparison): ReplayComparison {
  if (
    !next || !["grounded", "playful", "softArms"].includes(next.profile) ||
    typeof next.peerContact !== "boolean"
  ) throw Error("Invalid replay comparison");
  return Object.freeze({
    profile: next.profile,
    peerContact: next.peerContact,
  });
}

export function createReplayScene(
  B: typeof Babylon,
  scene: Babylon.Scene,
  bindings: Readonly<Record<TimelineActorId, ActorBinding>>,
  catalog: RotationCatalog,
  options: Readonly<{ gloves?: boolean }> = {},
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
      boxingGloves: { engine: B, color: "#214F9B" },
    }, bindings.A);
    second = createVisualActor(B, {
      scene,
      visualMembership: LAYERS.VISUAL_PARTNER,
      peerMask: LAYERS.VISUAL,
      combatCatalog: catalog,
      boxingGloves: { engine: B, color: "#CF421C" },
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
  let comparison = defaultComparison, glovesEquipped = options.gloves ?? false;
  let peerBodies: readonly Babylon.PhysicsBody[] = [];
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
      for (const actor of [A, Peer]) {
        actor.gloves!.setEquipped(glovesEquipped);
        actor.setReactionStyle(
          comparison.profile === "playful" ? "playful" : "grounded",
        );
        actor.setTrackingProfile(
          comparison.profile === "softArms"
            ? TRACKING_PROFILE_SOFT_ARMS
            : TRACKING_PROFILE_DEFAULT,
        );
      }
      A.enable();
      Peer.enable();
      const bodies = (pe as Babylon.PhysicsEngineV2).getBodies();
      peerBodies = bodies.filter((b) =>
        b.shape?.filterMembershipMask === LAYERS.VISUAL ||
        b.shape?.filterMembershipMask === LAYERS.VISUAL_PARTNER
      );
      // Lab host owns only the two visual membership layers. Keep floor
      // contact, never add gameplay/self-collision or modify a source pose.
      if (!comparison.peerContact) {
        for (const b of peerBodies) {
          b.shape!.filterCollideMask = LAYERS.VISUAL_WORLD;
        }
      }
      contacts = observeReplayPeerContacts(bodies);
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
        compare: (next: ReplayComparison) => {
          live();
          const checked = validateComparison(next);
          if (
            checked.profile === comparison.profile &&
            checked.peerContact === comparison.peerContact
          ) return;
          const tick = player.status().tick;
          comparison = checked;
          player.seek(tick);
        },
        setGloves: (enabled: boolean) => {
          live();
          if (typeof enabled !== "boolean") {
            throw Error("Invalid glove selection");
          }
          if (enabled === glovesEquipped) return;
          glovesEquipped = enabled;
          player.seek(player.status().tick);
        },
        status: () => {
          live();
          return player.status();
        },
      });
    },
    actors,
    steps: () => steps,
    comparison: () => comparison,
    glovesEquipped: () => glovesEquipped,
    diagnosticSnapshot() {
      if (disposed || !contacts) throw Error("Replay diagnostics unavailable");
      return (["A", "B"] as const).map((id) => {
        const binding = bindings[id],
          actor = actors[id],
          d = actor.diagnostics();
        const layer = id === "A" ? LAYERS.VISUAL : LAYERS.VISUAL_PARTNER;
        const wrists = (["LeftHand", "RightHand"] as const).map((key) => {
          const target = binding.joints.get(key)!.computeWorldMatrix(true)
            .getTranslation();
          const rawNode = peerBodies.find((body) =>
            body.shape?.filterMembershipMask === layer &&
            body.transformNode.metadata?.visualPhysics?.joint === key
          )?.transformNode;
          const visibleNode = [...binding.boneKeys].find(([, k]) => k === key)
            ?.[0].getTransformNode();
          if (!rawNode || !visibleNode) {
            throw Error("Missing replay wrist diagnostic " + id + " " + key);
          }
          const raw = rawNode.computeWorldMatrix(true).getTranslation();
          const visible = visibleNode.computeWorldMatrix(true).getTranslation();
          return {
            key,
            target: target.asArray(),
            raw: raw.asArray(),
            visible: visible.asArray(),
            rawError: B.Vector3.Distance(target, raw),
            visibleError: B.Vector3.Distance(target, visible),
          };
        });
        return {
          id,
          wrists,
          reaction: d.reaction,
          error: d.error,
          stepMs: d.stepMs,
        };
      });
    },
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
