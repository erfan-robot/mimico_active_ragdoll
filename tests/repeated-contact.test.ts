const assert = {
  ok(value: unknown, detail = "Expected true") {
    if (!value) throw Error(detail);
  },
  equal(actual: unknown, expected: unknown, detail = "Values differ") {
    if (actual !== expected) {
      throw Error(`${detail}: expected ${expected}, got ${actual}`);
    }
  },
  deepEqual(actual: unknown, expected: unknown, detail = "Structure differs") {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw Error(detail);
    }
  },
};
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import { createDuet } from "../src/duet-rig.mjs";
import { LAYERS } from "../src/active-ragdoll.mjs";
import { worldPosition } from "../src/rig.mjs";
import type { Quaternion, TransformNode } from "babylonjs";
import { ExpressiveVisualRagdoll } from "../src/actor/expressive-visual-ragdoll.ts";
import type { ActorBinding } from "../src/actor/actor-binding.ts";

const orientation = (node: TransformNode) => {
  const q = B.Quaternion.Identity();
  node.computeWorldMatrix(true).decompose(undefined, q, undefined);
  return q.normalize();
};
const angle = (a: Quaternion, b: Quaternion) =>
  2 * Math.acos(Math.min(1, Math.abs(B.Quaternion.Dot(a, b)))) * 180 / Math.PI;
const dt = 1 / 60;
const duration = 420;

Deno.test("sustained and repeated native cosmetic contacts recover without resetting between cycles", async () => {
  const engine = new B.NullEngine(), scene = new B.Scene(engine);
  scene.useRightHandedSystem = true;
  await B.SceneLoader.AppendAsync(
    "",
    "data:" + await Deno.readTextFile("assets/character-lab.babylon"),
    scene,
    null,
    ".babylon",
  );
  const hk = await Havok({
    wasmBinary: (await Deno.readFile(
      "node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",
    )).buffer,
  });
  scene.enablePhysics(new B.Vector3(0, -9.81, 0), new B.HavokPlugin(true, hk));
  const demo = createDuet(B, scene);
  demo.enable({ observers: false });
  const pe = scene.getPhysicsEngine();
  if (!(pe instanceof B.PhysicsEngineV2)) {
    throw Error("Native Havok V2 fixture required");
  }
  // The legacy duet JavaScript builds richer lab bindings than the source-only
  // ActorBinding type. Verify the added fields before using their typed API.
  const actors = demo.actors.map(
    (a): ActorBinding & { name: string; ragdoll: ExpressiveVisualRagdoll } => {
      if (
        !("ragdoll" in a) || !(a.ragdoll instanceof ExpressiveVisualRagdoll) ||
        !("name" in a) || typeof a.name !== "string"
      ) throw Error("Missing typed visual actor");
      return a as ActorBinding & {
        name: string;
        ragdoll: ExpressiveVisualRagdoll;
      };
    },
  );
  const upperStatus = () => {
    const status = actors.map((a) => a.ragdoll.upperBodyContactStatus());
    assert.deepEqual(demo.upperBodyContactStatus(), status);
    return status;
  };
  const host = new B.TransformNode("Independent host control", scene);
  host.position.set(0, 1.13, 0);
  const initialHost = host.position.clone();
  const hostBody = new B.PhysicsBody(
    host,
    B.PhysicsMotionType.DYNAMIC,
    false,
    scene,
  );
  const hostShape = new B.PhysicsShapeSphere(B.Vector3.Zero(), .5, scene);
  hostShape.filterMembershipMask = LAYERS.GAMEPLAY;
  hostShape.filterCollideMask = LAYERS.GAMEPLAY_WORLD;
  hostBody.shape = hostShape;
  hostBody.setGravityFactor(0);
  hostBody.setMassProperties({ mass: 1 });
  const bodyCount = pe.getBodies().length;
  const results = [];
  try {
    for (const preset of ["press", "gloveClash"] as const) {
      demo.setPreset(preset);
      demo.setContact(true);
      demo.setTorsoResponse(1);
      demo.reset();
      // First two cycles deliberately do not reset or toggle any state:
      // prove a genuine second sustained contact can start after release.
      let previousEnabled = true;
      for (const [cycle, enabled] of [true, true, false, true].entries()) {
        if (enabled !== previousEnabled) {
          demo.setContact(enabled);
          assert.deepEqual(demo.visualContactStatus("A"), {
            actorId: "A",
            tick: 0,
            contacts: [],
          });
          assert.ok(
            upperStatus().every((x) => Object.values(x).every((v) => v === 0)),
          );
        }
        previousEnabled = enabled;
        let starts = 0,
          updates = 0,
          ends = 0,
          activeFrames = 0,
          holdFrames = 0,
          peakResponse = 0,
          peakHand = 0,
          peakVisibleStep = 0,
          peakRestStep = 0,
          peakRestAngle = 0,
          peakRestDeviation = 0,
          peakProxyOverlap = 0,
          peakDisplayedOverlap = 0;
        const pairs = new Set<string>(), live = new Map<string, number>();
        const previousPose = new Map<
          string,
          { position: ReturnType<typeof worldPosition>; rotation: Quaternion }
        >();
        for (let frame = 0; frame < duration; frame++) {
          const progress = frame < 120
            ? frame / 120
            : frame < 210
            ? 1
            : frame < 270
            ? 1 - (frame - 210) / 60
            : 0;
          demo.pose(progress, 1.13, preset === "press" ? .25 : 0);
          const source = actors.map((x) => x.rig.capture());
          const roots = actors.map((x) => ({
            position: x.root.position.clone(),
            rotation: x.root.rotationQuaternion!.clone(),
          }));
          demo.beforeStep();
          pe._step(dt);
          demo.afterStep();
          assert.deepEqual(
            actors.map((x) => x.rig.capture()),
            source,
            "cosmetic feedback cannot mutate target poses",
          );
          assert.equal(pe.getBodies().length, bodyCount);
          assert.ok(
            B.Vector3.Distance(host.position, initialHost) < 1e-5,
            "peer contacts cannot move host body",
          );
          for (const [i, a] of actors.entries()) {
            assert.ok(a.root.position.equals(roots[i].position));
            assert.ok(a.root.rotationQuaternion!.equals(roots[i].rotation));
            for (const [key, ref] of a.rig.nodes) {
              const vis = a.ragdoll.visual.get(key)!;
              const p = worldPosition(vis), q = orientation(vis);
              assert.ok(vis.position.equals(ref.position));
              assert.ok(
                p.asArray().every(Number.isFinite) &&
                  q.asArray().every(Number.isFinite),
              );
              assert.ok(Math.abs(q.length() - 1) < 1e-5);
              const id = a.name + "/" + key, old = previousPose.get(id);
              if (old) {
                const step = B.Vector3.Distance(p, old.position);
                peakVisibleStep = Math.max(peakVisibleStep, step);
                if (frame >= 390) {
                  peakRestStep = Math.max(peakRestStep, step);
                  peakRestAngle = Math.max(
                    peakRestAngle,
                    angle(q, old.rotation),
                  );
                }
              }
              if (frame >= 390 && key !== "HeadTop_End") {
                peakRestDeviation = Math.max(
                  peakRestDeviation,
                  B.Vector3.Distance(p, worldPosition(ref)),
                );
              }
              previousPose.set(id, { position: p, rotation: q });
            }
            for (const item of a.ragdoll.items) {
              assert.ok(item.node.position.asArray().every(Number.isFinite));
              assert.ok(
                item.body.getLinearVelocity().asArray().every(Number.isFinite),
              );
              assert.ok(
                item.body.getAngularVelocity().asArray().every(Number.isFinite),
              );
              assert.equal(
                item.shape.filterMembershipMask,
                i ? LAYERS.VISUAL_PARTNER : LAYERS.VISUAL,
              );
              assert.equal(
                item.shape.filterCollideMask,
                LAYERS.VISUAL_WORLD |
                  (enabled ? (i ? LAYERS.VISUAL : LAYERS.VISUAL_PARTNER) : 0),
              );
            }
            const upper = upperStatus()[i];
            assert.ok(
              Object.values(upper).every((v) =>
                Number.isFinite(v) && v >= 0 && v <= 1
              ),
            );
            peakResponse = Math.max(peakResponse, ...Object.values(upper));
            for (const hand of ["LeftHand", "RightHand"] as const) {
              const amount = a.ragdoll.handContact(hand);
              assert.ok(Number.isFinite(amount) && amount >= 0 && amount <= 1);
              peakHand = Math.max(peakHand, amount);
            }
          }
          const a = demo.visualContactStatus("A"),
            b = demo.visualContactStatus("B");
          assert.equal(a.tick, b.tick);
          assert.equal(a.contacts.length, b.contacts.length);
          const seen = new Set<string>();
          let active = 0;
          for (const [j, event] of a.contacts.entries()) {
            const key = event.self.segment + "/" + event.peer.segment;
            assert.equal(event.self.actorId, "A");
            assert.equal(event.peer.actorId, "B");
            assert.deepEqual(b.contacts[j].self, event.peer);
            assert.deepEqual(b.contacts[j].peer, event.self);
            assert.ok(
              !seen.has(key),
              "one lifecycle event per segment pair and tick",
            );
            seen.add(key);
            assert.equal(event.contact.tick, a.tick);
            if (event.contact.phase === "start") {
              assert.ok(!live.has(key));
              assert.equal(event.contact.firstTick, a.tick);
              live.set(key, a.tick);
              starts++;
            } else if (event.contact.phase === "update") {
              assert.equal(live.get(key), event.contact.firstTick);
              updates++;
            } else {
              assert.equal(live.get(key), event.contact.firstTick);
              assert.equal(event.contact.impulse, 0);
              live.delete(key);
              ends++;
              continue;
            }
            active++;
            pairs.add(key);
          }
          assert.equal(active, live.size);
          assert.ok(active <= demo.state.stepContacts);
          if (active) {
            activeFrames++;
            if (frame >= 120 && frame < 210) holdFrames++;
          }
          if (!enabled) assert.equal(a.contacts.length, 0);
          if (preset === "gloveClash") {
            const slots = demo.gloveStatus().slots;
            const left = slots.find((x) =>
              x.actorId === "A" && x.hand === "LeftHand"
            )!;
            const right = slots.find((x) =>
              x.actorId === "B" && x.hand === "RightHand"
            )!;
            const physical = B.Vector3.Distance(
              B.Vector3.FromArray(left.physicalCenter!),
              B.Vector3.FromArray(right.physicalCenter!),
            );
            const displayed = B.Vector3.Distance(
              B.Vector3.FromArray(left.displayedCenter),
              B.Vector3.FromArray(right.displayedCenter),
            );
            peakProxyOverlap = Math.max(
              peakProxyOverlap,
              left.radius + right.radius - physical,
            );
            peakDisplayedOverlap = Math.max(
              peakDisplayedOverlap,
              left.radius + right.radius - displayed,
            );
          }
          if (frame >= 390) {
            assert.equal(
              a.contacts.length,
              0,
              "settled interval cannot retain a contact event",
            );
            assert.equal(
              demo.state.recentContacts.length,
              0,
              "no stuck contact marker",
            );
            assert.ok(
              upperStatus().every((x) =>
                Object.values(x).every((v) => v < .005)
              ),
            );
            for (const actor of actors) {
              for (const hand of ["LeftHand", "RightHand"] as const) {
                assert.ok(actor.ragdoll.handContact(hand) < .005);
              }
            }
          }
        }
        assert.equal(live.size, 0);
        assert.equal(
          starts,
          ends,
          "every contact must release before the next cycle",
        );
        if (enabled) {
          assert.ok(
            starts > 0 && updates > 0 && activeFrames > 20 && holdFrames > 10,
            "sustained native contact must be witnessed",
          );
          assert.ok(peakResponse > .15 && peakHand > .15);
          assert.ok(
            pairs.has(
              preset === "press"
                ? "LeftHand/RightForeArm"
                : "LeftHand/RightHand",
            ),
          );
        } else {assert.equal(
            starts + updates + ends + peakResponse + peakHand,
            0,
          );}
        // Existing visual guard remains the benchmark; measure actual residual
        // motion at constant target rather than asserting zero during contact.
        assert.ok(peakRestDeviation < .25);
        assert.ok(
          peakRestStep < .003 && peakRestAngle < 1,
          "bounded settled pose jitter",
        );
        assert.ok(
          peakVisibleStep < .10,
          "no runaway per-tick visible displacement",
        );
        if (preset === "gloveClash") {
          if (enabled) {
            assert.ok(peakProxyOverlap < .005, "native spheres must separate");
            // RAG108: reduce the RAG20 ~9.7 cm sphere-fit gap to <1 cm.
            // This measures fitted spheres, not arbitrary mesh collision.
            assert.ok(
              peakDisplayedOverlap < .01,
              "displayed glove overlap <1 cm",
            );
          } else {
            assert.ok(
              peakProxyOverlap > .30 && peakDisplayedOverlap > .30,
              "off control must allow the same contact geometry to overlap",
            );
          }
        }
        results.push({
          preset,
          cycle,
          enabled,
          starts,
          updates,
          ends,
          activeFrames,
          holdFrames,
          peakResponse,
          peakHand,
          peakVisibleStep,
          peakRestStep,
          peakRestAngle,
          peakRestDeviation,
          peakProxyOverlap,
          peakDisplayedOverlap,
          pairs: [...pairs].sort(),
        });
      }
      // Disable and reset while a contact is actually active, not only after
      // separation, then prove no stale actor-scoped signal survives.
      for (
        let f = 0;
        f < 240 &&
        !demo.visualContactStatus("A").contacts.some((x) =>
          x.contact.phase !== "end"
        );
        f++
      ) {
        demo.pose(Math.min(1, f / 120), 1.13, preset === "press" ? .25 : 0);
        demo.beforeStep();
        pe._step(dt);
        demo.afterStep();
      }
      assert.ok(
        demo.visualContactStatus("A").contacts.some((x) =>
          x.contact.phase !== "end"
        ),
      );
      demo.setContact(false);
      assert.equal(demo.visualContactStatus("A").contacts.length, 0);
      assert.ok(
        upperStatus().every((x) => Object.values(x).every((v) => v === 0)),
      );
      demo.setContact(true);
      for (
        let f = 0;
        f < 240 &&
        !demo.visualContactStatus("A").contacts.some((x) =>
          x.contact.phase !== "end"
        );
        f++
      ) {
        demo.pose(1, 1.13, preset === "press" ? .25 : 0);
        demo.beforeStep();
        pe._step(dt);
        demo.afterStep();
      }
      assert.ok(
        demo.visualContactStatus("A").contacts.some((x) =>
          x.contact.phase !== "end"
        ),
      );
      demo.reset();
      assert.deepEqual(demo.visualContactStatus("A"), {
        actorId: "A",
        tick: 0,
        contacts: [],
      });
      assert.ok(
        upperStatus().every((x) => Object.values(x).every((v) => v === 0)),
      );
      for (const actor of actors) {
        for (const hand of ["LeftHand", "RightHand"] as const) {
          assert.equal(actor.ragdoll.handContact(hand), 0);
        }
      }
    }
    console.log("RAG20 repeated contact metrics", JSON.stringify(results));
  } finally {
    demo.dispose();
    assert.equal(pe.getBodies().length, 1);
    hostBody.dispose();
    hostShape.dispose();
    host.dispose();
    assert.equal(pe.getBodies().length, 0);
    engine.dispose();
  }
});
