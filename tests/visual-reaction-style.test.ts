const assert: {
  ok(value: unknown, detail?: string): asserts value;
  equal(actual: unknown, expected: unknown, detail?: string): void;
  deepEqual(actual: unknown, expected: unknown): void;
  throws(fn: () => unknown, pattern: RegExp): void;
} = {
  ok(value, detail = "Expected true") {
    if (!value) throw Error(detail);
  },
  equal(actual, expected, detail = "Values differ") {
    if (actual !== expected) {
      throw Error(detail + ": " + actual + " != " + expected);
    }
  },
  deepEqual(actual, expected) {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw Error("Structures differ");
    }
  },
  throws(fn, pattern) {
    try {
      fn();
    } catch (error) {
      if (pattern.test(String(error))) return;
      throw error;
    }
    throw Error("Expected throw");
  },
};
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import { createDuet } from "../src/duet-rig.mjs";
import { worldPosition } from "../src/rig.mjs";
import {
  ExpressiveVisualRagdoll,
  type VisualReactionStyle,
} from "../src/actor/expressive-visual-ragdoll.ts";
import type { ActorBinding } from "../src/actor/actor-binding.ts";

type Actor = ActorBinding & { name: string; ragdoll: ExpressiveVisualRagdoll };
const array = (v: { asArray(): number[] }) => v.asArray();
const distance = (a: number[], b: number[]) =>
  Math.hypot(...a.map((v, i) => v - b[i]));
const angle = (a: number[], b: number[]) =>
  2 * Math.acos(Math.min(1, Math.abs(a.reduce((n, x, i) => n + x * b[i], 0)))) *
  180 / Math.PI;

Deno.test("grounded and playful presentation preserve identical native contact trace, host and glove endpoints", async () => {
  const sceneData = await Deno.readTextFile("assets/character-lab.babylon");
  const wasmBinary = (await Deno.readFile(
    "node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",
  )).buffer;
  async function trace(style: VisualReactionStyle, switchDuring = false) {
    const engine = new B.NullEngine(), scene = new B.Scene(engine);
    scene.useRightHandedSystem = true;
    await B.SceneLoader.AppendAsync(
      "",
      "data:" + sceneData,
      scene,
      null,
      ".babylon",
    );
    const hk = await Havok({ wasmBinary });
    scene.enablePhysics(
      new B.Vector3(0, -9.81, 0),
      new B.HavokPlugin(true, hk),
    );
    const demo = createDuet(B, scene);
    const actors = demo.actors.map((a) => {
      assert.ok("ragdoll" in a && a.ragdoll instanceof ExpressiveVisualRagdoll);
      return a as Actor;
    });
    try {
      demo.enable({ observers: false });
      demo.setPreset("gloveClash");
      demo.setContact(true);
      assert.equal(actors[0].ragdoll.getReactionStyle(), "grounded");
      assert.throws(
        () => demo.setReactionStyle("unknown"),
        /Unknown visual reaction style/,
      );
      demo.setReactionStyle(style);
      demo.reset();
      assert.equal(actors[0].ragdoll.getReactionStyle(), style);
      assert.equal(actors[1].ragdoll.getReactionStyle(), style);
      const pe = scene.getPhysicsEngine();
      assert.ok(pe instanceof B.PhysicsEngineV2);
      const bodyCount = pe.getBodies().length, frames = [];
      let peakOverlap = 0,
        peakStep = 0,
        peakRestStep = 0,
        peakRestAngle = 0,
        active = 0;
      const previous = new Map<string, { p: number[]; q: number[] }>();
      for (let tick = 0; tick < 420; tick++) {
        if (switchDuring && (tick === 160 || tick === 190)) {
          demo.setReactionStyle(tick === 160 ? "playful" : "grounded");
        }
        const progress = tick < 120
          ? tick / 120
          : tick < 210
          ? 1
          : tick < 270
          ? 1 - (tick - 210) / 60
          : 0;
        demo.pose(progress, 1.13, 0);
        const source = actors.map((a) => a.rig.capture()),
          roots = actors.map((a) => array(a.root.position));
        demo.beforeStep();
        pe._step(1 / 60);
        demo.afterStep();
        assert.deepEqual(actors.map((a) => a.rig.capture()), source);
        assert.deepEqual(actors.map((a) => array(a.root.position)), roots);
        assert.equal(pe.getBodies().length, bodyCount);
        const joints = actors.flatMap((a) =>
          [...a.rig.nodes].map(([key, ref]) => {
            const v = a.ragdoll.visual.get(key)!;
            const q = B.Quaternion.Identity();
            v.computeWorldMatrix(true).decompose(undefined, q, undefined);
            const p = array(worldPosition(v));
            q.normalize();
            assert.ok(
              v.position.equals(ref.position) && v.scaling.equals(ref.scaling),
              "fixed bone lengths and scaling",
            );
            assert.ok([...p, ...array(q)].every(Number.isFinite));
            const id = a.name + "/" + key, old = previous.get(id);
            if (old) {
              const step = distance(old.p, p);
              peakStep = Math.max(peakStep, step);
              if (tick >= 390) {
                peakRestStep = Math.max(peakRestStep, step);
                peakRestAngle = Math.max(peakRestAngle, angle(old.q, array(q)));
              }
            }
            previous.set(id, { p, q: array(q) });
            return { id, p, q: array(q) };
          })
        );
        const contacts = demo.visualContactStatus("A").contacts.map((e) => ({
          self: e.self.segment,
          peer: e.peer.segment,
          phase: e.contact.phase,
          tick: e.contact.tick,
          impulse: e.contact.impulse,
        }));
        if (contacts.some((x) => x.phase !== "end")) active++;
        if (tick >= 390) assert.equal(contacts.length, 0);
        const slots = demo.gloveStatus().slots;
        const A = slots.find((x) =>
            x.actorId === "A" && x.hand === "LeftHand"
          )!,
          C = slots.find((x) => x.actorId === "B" && x.hand === "RightHand")!;
        peakOverlap = Math.max(
          peakOverlap,
          A.radius + C.radius -
            distance([...A.displayedCenter], [...C.displayedCenter]),
        );
        const native = actors.flatMap((a) =>
          a.ragdoll.items.map(
            (i) => [
              ...array(i.node.position),
              ...array(i.node.rotationQuaternion!),
            ],
          )
        );
        frames.push({ contacts, joints, native, source, roots });
      }
      assert.ok(active > 100);
      assert.ok(peakOverlap < .01, "preserve RAG108 visible glove separation");
      assert.ok(
        peakStep < .1 && peakRestStep < .003 && peakRestAngle < 1,
        "bounded motion and recovery",
      );
      return {
        frames,
        active,
        peakOverlap,
        peakStep,
        peakRestStep,
        peakRestAngle,
      };
    } finally {
      demo.dispose();
      scene.dispose();
      engine.dispose();
    }
  }
  const grounded = await trace("grounded"), playful = await trace("playful");
  const switched = await trace("grounded", true);
  let switchDelta = 0;
  for (let i = 0; i < grounded.frames.length; i++) {
    const a = grounded.frames[i], b = switched.frames[i];
    assert.deepEqual(a.native, b.native);
    assert.deepEqual(a.contacts, b.contacts);
    for (let k = 0; k < a.joints.length; k++) {
      const delta = distance(a.joints[k].p, b.joints[k].p);
      if (i >= 160 && i < 198) switchDelta = Math.max(switchDelta, delta);
      if (i >= 198) {
        assert.ok(delta < .001, "switch returns smoothly to grounded");
      }
    }
  }
  assert.ok(
    switchDelta > .015,
    "mid-contact style switch changes visible pose",
  );
  let peakElbow = 0,
    peakWrist = 0,
    peakOther = 0,
    peakRest = 0,
    peakNative = 0,
    peakImpulse = 0,
    peakTick = 0;
  for (let i = 0; i < grounded.frames.length; i++) {
    const a = grounded.frames[i], b = playful.frames[i];
    assert.deepEqual(a.source, b.source);
    assert.deepEqual(a.roots, b.roots);
    assert.deepEqual(
      a.contacts.map(({ impulse: _, ...e }) => e),
      b.contacts.map(({ impulse: _, ...e }) => e),
    );
    for (let k = 0; k < a.contacts.length; k++) {
      peakImpulse = Math.max(
        peakImpulse,
        Math.abs(a.contacts[k].impulse - b.contacts[k].impulse),
      );
    }
    for (let k = 0; k < a.native.length; k++) {
      peakNative = Math.max(peakNative, distance(a.native[k], b.native[k]));
    }
    for (let k = 0; k < a.joints.length; k++) {
      const delta = distance(a.joints[k].p, b.joints[k].p);
      if (a.joints[k].id.endsWith("ForeArm")) {
        if (delta > peakElbow) {
          peakElbow = delta;
          peakTick = i;
        }
      } else if (a.joints[k].id.endsWith("Hand")) {
        peakWrist = Math.max(peakWrist, delta);
      } else if (
        /\/(?:Hips|Spine\d?|Head|Neck|(?:Left|Right)(?:UpLeg|Leg|Foot))$/.test(
          a.joints[k].id,
        )
      ) peakOther = Math.max(peakOther, delta);
      if (i >= 390) peakRest = Math.max(peakRest, delta);
    }
  }
  console.log(
    "reaction-style evidence",
    JSON.stringify({
      grounded: {
        active: grounded.active,
        peakOverlap: grounded.peakOverlap,
        peakStep: grounded.peakStep,
        peakRestStep: grounded.peakRestStep,
        peakRestAngle: grounded.peakRestAngle,
      },
      playful: {
        active: playful.active,
        peakOverlap: playful.peakOverlap,
        peakStep: playful.peakStep,
        peakRestStep: playful.peakRestStep,
        peakRestAngle: playful.peakRestAngle,
      },
      peakElbow,
      peakWrist,
      peakOther,
      peakRest,
      peakNative,
      peakImpulse,
      peakTick,
      switchDelta,
      switchPeakStep: switched.peakStep,
    }),
  );
  assert.ok(
    peakElbow > .015 && peakElbow < .40,
    "visible but bounded additional elbow motion",
  );
  assert.ok(
    peakNative < 1e-5 && peakImpulse < 1e-5,
    "native body and contact traces unchanged",
  );
  assert.ok(
    peakWrist < .005 && peakOther < 1e-5,
    "wrist, feet, torso and head stay put",
  );
  assert.ok(peakRest < .001, "presentation returns to baseline after release");
});
