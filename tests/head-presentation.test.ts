import B from "babylonjs";
import Havok from "@babylonjs/havok";
import { createDuet } from "../src/duet-rig.mjs";
import { loadCombatCatalog } from "../src/combat-clips.mjs";
import {
  EXPANDED_INTERACTION_PREVIEW as E,
  sampleInteractionPreview,
} from "../src/interaction-preview.mjs";
import { ExpressiveVisualRagdoll } from "../src/actor/expressive-visual-ragdoll.ts";
import type { ActorBinding } from "../src/actor/actor-binding.ts";

type Actor = ActorBinding & { name: string; ragdoll: ExpressiveVisualRagdoll };
function ok(value: unknown, label: string): asserts value {
  if (!value) throw Error(label);
}
const eq = (a: unknown, b: unknown, label: string) =>
  ok(JSON.stringify(a) === JSON.stringify(b), label);
const angle = (a: B.Quaternion, b: B.Quaternion) =>
  2 * Math.acos(Math.min(1, Math.abs(B.Quaternion.Dot(a, b)))) * 180 / Math.PI;
const worldQ = (n: B.TransformNode) => {
  const q = B.Quaternion.Identity();
  n.computeWorldMatrix(true).decompose(undefined, q, undefined);
  return q.normalize();
};

Deno.test("opt-in head presentation reduces visible overlap without moving PlayerBody, gloves or native contact trace", async () => {
  const data = await Deno.readTextFile("assets/character-lab.babylon"),
    wasm = (await Deno.readFile(
      "node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",
    )).buffer;
  async function run(on: boolean) {
    const engine = new B.NullEngine(), scene = new B.Scene(engine);
    scene.useRightHandedSystem = true;
    await B.SceneLoader.AppendAsync(
      "",
      "data:" + data,
      scene,
      null,
      ".babylon",
    );
    scene.enablePhysics(
      new B.Vector3(0, -9.81, 0),
      new B.HavokPlugin(true, await Havok({ wasmBinary: wasm })),
    );
    const demo = createDuet(B, scene, {
      compactHead: true,
      persistentGloves: true,
    });
    const actors = demo.actors.map((x) => {
      ok(
        "ragdoll" in x && x.ragdoll instanceof ExpressiveVisualRagdoll,
        "typed rig",
      );
      return x as Actor;
    });
    try {
      const names = actors[0].rig.names,
        catalog = await loadCombatCatalog(
          names,
          async (url) => JSON.parse(await Deno.readTextFile(new URL(url))),
        );
      demo.setCombatClips({
        format: "mimico.combat-rotation-clip/v1",
        joints: names,
        clips: catalog.clips,
      });
      demo.enable({ observers: false });
      demo.setPreset("interaction");
      demo.setPhysicalHeadContact(true);
      if (on) demo.setHeadPresentation(true); // Off run uses the actual unchanged default.
      demo.reset();
      const pe = scene.getPhysicsEngine();
      ok(pe instanceof B.PhysicsEngineV2, "native Havok");
      const bodyCount = pe.getBodies().length, frames = [];
      let peak = 0,
        pair2Peak = 0,
        overlapFrames = 0,
        headAngle = 0,
        physicalPeak = 0,
        maxHostError = 0;
      for (let i = 0; i < E.durationTicks; i++) {
        demo.pose(i / E.durationTicks);
        const frame = sampleInteractionPreview(i, E),
          source = actors.map((x) => x.rig.capture()),
          roots = actors.map((x) => x.root.position.asArray());
        demo.emitInteractionCue(i);
        demo.beforeStep();
        pe._step(1 / 60);
        demo.afterStep();
        eq(actors.map((x) => x.rig.capture()), source, "source pose immutable");
        ok(pe.getBodies().length === bodyCount, "body count unchanged");
        for (const [j, a] of actors.entries()) {
          maxHostError = Math.max(
            maxHostError,
            B.Vector3.Distance(
              a.root.position,
              B.Vector3.FromArray(frame.actors[j].position),
            ),
          );
          ok(
            B.Vector3.Distance(a.root.position, B.Vector3.FromArray(roots[j])) <
              1e-6,
            "root writeback",
          );
          for (const [key, n] of a.rig.nodes) {
            const v = a.ragdoll.visual.get(key)!;
            ok(
              n.position.equals(v.position) && n.scaling.equals(v.scaling),
              "fixed bone length and scale",
            );
            ok(
              v.rotationQuaternion!.asArray().every(Number.isFinite),
              "finite joint",
            );
          }
          headAngle = Math.max(
            headAngle,
            angle(
              worldQ(a.rig.nodes.get("Head")!),
              worldQ(a.ragdoll.visual.get("Head")!),
            ),
          );
        }
        const overlap = demo.headClearanceStatus().nativeOverlap,
          physical = demo.physicalHeadStatus()!,
          gloves = demo.gloveStatus();
        peak = Math.max(peak, overlap);
        physicalPeak = Math.max(physicalPeak, physical.overlap);
        if (frame.phase === "Bewegungspaar 2") {
          pair2Peak = Math.max(pair2Peak, overlap);
        }
        if (overlap > .01) overlapFrames++;
        frames.push({
          roots,
          source,
          physical,
          contacts: demo.visualContactStatus("A"),
          gloves,
          native: actors.flatMap((a) =>
            a.ragdoll.items.map(
              (o) => [
                ...o.node.position.asArray(),
                ...o.node.rotationQuaternion!.asArray(),
              ],
            )
          ),
        });
      }
      ok(
        maxHostError < 1e-6 && physicalPeak < .001,
        "host and native separation",
      );
      ok(headAngle < 60.01, "bounded head rotation");
      ok(
        demo.headClearanceStatus().nativeOverlap < .01,
        "settled head separation",
      );
      if (on) {
        demo.setHeadPresentation(false);
        ok(
          actors.every((a) =>
            angle(
              worldQ(a.rig.nodes.get("Head")!),
              worldQ(a.ragdoll.visual.get("Head")!),
            ) < 45.01
          ),
          "toggle clears additional correction",
        );
      }
      const g = demo.gloveStatus();
      return {
        frames,
        peak,
        pair2Peak,
        overlapFrames,
        headAngle,
        physicalPeak,
        maxHostError,
        bodyContacts: g.bodyContacts,
        clashes: g.clashes,
      };
    } finally {
      demo.dispose();
      scene.dispose();
      engine.dispose();
    }
  }
  const base = await run(false), candidate = await run(true);
  console.log(
    "head presentation evidence",
    JSON.stringify({
      baseline: {
        peak: base.peak,
        pair2Peak: base.pair2Peak,
        overlapFrames: base.overlapFrames,
        headAngle: base.headAngle,
        bodyContacts: base.bodyContacts,
        clashes: base.clashes,
      },
      candidate: {
        peak: candidate.peak,
        pair2Peak: candidate.pair2Peak,
        overlapFrames: candidate.overlapFrames,
        headAngle: candidate.headAngle,
        bodyContacts: candidate.bodyContacts,
        clashes: candidate.clashes,
        physicalPeak: candidate.physicalPeak,
        maxHostError: candidate.maxHostError,
      },
    }),
  );
  // The exact native bodies, physical spheres, impulses, source roots and glove
  // slots remain identical on every replay tick. Do not equate scripted cues
  // with gameplay hits or the fitted head-sphere metric with mesh intersection.
  for (let i = 0; i < base.frames.length; i++) {
    eq(
      base.frames[i],
      candidate.frames[i],
      "native/host/glove trace differs at tick " + i,
    );
  }
  ok(
    base.peak > .15 && candidate.peak < .11 && candidate.peak < base.peak * .6,
    "reduce full replay peak",
  );
  ok(
    base.pair2Peak > .10 && candidate.pair2Peak < .05,
    "second sequence visible improvement",
  );
  ok(
    candidate.overlapFrames < base.overlapFrames * .7,
    "reduce sustained overlap",
  );
});
