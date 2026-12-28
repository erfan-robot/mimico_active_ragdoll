import type { TransformNode } from "babylonjs";
import {
  createPlayerHitboxRig,
  PLAYER_HIT_QUERY,
  type PlayerHitboxBinding,
} from "../src/player-hitboxes.ts";
import {
  createHostHitWindows,
  type HostHitWindowOptions,
  LAB_HIT_WINDOWS,
} from "../src/host-hit-windows.ts";
import { createVisualHitRouter } from "../src/actor/visual-hit-cue.ts";
declare const root: TransformNode;
declare const joints: ReadonlyMap<string, TransformNode>;
const binding: PlayerHitboxBinding = { actorId: "A", root, joints };
const rig = createPlayerHitboxRig(binding);
const router = createVisualHitRouter(["A", "B"]);
const config: HostHitWindowOptions = {
  actorIds: ["A", "B"],
  windows: LAB_HIT_WINDOWS,
  activate: (_id, active) => rig.setActive(active),
  query: (source, _target, q) => rig.querySphere({ ...q, actorId: source }),
  submit: router.submit,
  lastAcceptedId: (id) => router.status(id)?.lastAcceptedId,
};
const windows = createHostHitWindows(config);
const hit = windows.step(
  20,
  () => ({
    center: [0, 0, 0],
    radius: .1,
    directionWorld: [1, 0, 0],
    intensity: .65,
  }),
);
if (hit) {
  const cueId: number = hit.cue.id;
  void cueId;
}
rig.querySphere({
  actorId: "B",
  center: [0, 0, 0],
  radius: .1,
  layer: PLAYER_HIT_QUERY,
});
// @ts-expect-error a numeric layer is required.
rig.querySphere({ actorId: "B", center: [0, 0, 0], radius: .1, layer: "hit" });
// @ts-expect-error the public binding requires an explicit root.
createPlayerHitboxRig({ actorId: "B", joints });
// @ts-expect-error the frozen hit-window snapshot cannot be mutated.
windows.status().accepted.push(hit!);
