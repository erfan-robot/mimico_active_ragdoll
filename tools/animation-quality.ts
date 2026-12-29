// RAG-14: fixed host-driven native Havok fixture. No simulation policy changes.
import B from "babylonjs";
import type { TransformNode } from "babylonjs";
import Havok from "@babylonjs/havok";
import { bindLabActor } from "../src/lab-actor-binding.mjs";
import type { ActorBinding } from "../src/actor/actor-binding.ts";
import { ActiveVisualRagdoll } from "../src/actor/active-visual-ragdoll.ts";
import {
  ACTOR_JOINT_NAMES,
  JOINT_PARENTS,
  LIMB_NAMES,
} from "../src/actor/rig-profile.ts";
import { createBoxingGloves } from "../src/actor/boxing-gloves.ts";
import { type TrackingProfile } from "../src/actor/visual-physics-profile.ts";
import { pose } from "../src/actor/visual-geometry.ts";

interface Phase {
  id: string;
  clip: string;
  ticks: number;
  sample: "held" | "clip";
  nudgeTick?: number;
}
interface Fixture {
  schemaVersion: 1;
  dtSeconds: number;
  compactHead: boolean;
  roundGloves: boolean;
  phases: Phase[];
}
const fixtureUrl = new URL(
  "../tests/fixtures/animation-quality-v1.json",
  import.meta.url,
);
const assetUrl = new URL("../assets/character-lab.babylon", import.meta.url);
const wasmUrl = new URL(
  "../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",
  import.meta.url,
);
const round = (x: number) => Number(x.toFixed(7));
function metric() {
  let sum = 0, max = 0, count = 0;
  return {
    add(x: number) {
      if (!Number.isFinite(x) || x < 0) {
        throw Error("Non-finite or negative metric");
      }
      sum += x;
      max = Math.max(max, x);
      count++;
    },
    result() {
      return {
        mean: round(sum / Math.max(1, count)),
        max: round(max),
        samples: count,
      };
    },
  };
}
function finiteNode(n: TransformNode) {
  return [
    n.position,
    n.scaling,
    n.rotationQuaternion ?? B.Quaternion.FromEulerVector(n.rotation),
  ].every((x) => x.asArray().every(Number.isFinite));
}
function sha(bytes: Uint8Array<ArrayBuffer>) {
  return crypto.subtle.digest("SHA-256", bytes).then((b) =>
    Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, "0")).join(
      "",
    )
  );
}
const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

export async function measureAnimationQuality(profile?: TrackingProfile, smooth=false, renderCadence=1) {
  const input = await Deno.readFile(fixtureUrl),
    fixture = JSON.parse(new TextDecoder().decode(input)) as Fixture;
  if (
    fixture.schemaVersion !== 1 || fixture.dtSeconds !== 1 / 60 ||
    !fixture.compactHead || !fixture.roundGloves
  ) throw Error("Unexpected frozen fixture version/profile");
  const sceneBytes = await Deno.readFile(assetUrl);
  const engine = new B.NullEngine(), scene = new B.Scene(engine);
  scene.useRightHandedSystem = true;
  let rag: ActiveVisualRagdoll | undefined,
    gloves: ReturnType<typeof createBoxingGloves> | undefined;
  try {
    await B.SceneLoader.AppendAsync(
      "",
      "data:" + new TextDecoder().decode(sceneBytes),
      scene,
      null,
      ".babylon",
    );
    const hk = await Havok({
      wasmBinary: (await Deno.readFile(wasmUrl)).buffer,
    });
    if (
      !scene.enablePhysics(
        new B.Vector3(0, -9.81, 0),
        new B.HavokPlugin(true, hk),
      )
    ) throw Error("Native Havok unavailable");
    const a = bindLabActor(B, scene, "QualityFixture") as ActorBinding,
      rig = a.rig;
    rig.resetOffsets();
    rig.evaluate("Bind pose", 0);
    const root = Array.from(a.root.computeWorldMatrix(true).asArray());
    rag = new ActiveVisualRagdoll(B, scene, rig, {
      skeletons: [...a.skeletons],
      boneKeys: a.boneKeys,
      compactHead: fixture.compactHead,
    });
    if (profile) rag.setTrackingProfile(profile);
    rag.setTransitionSmoothing(smooth);
    gloves = createBoxingGloves(B, scene, "QualityFixture", rag, "#214F9B");
    rag.enable({ observers: false });
    gloves.setBoth(fixture.roundGloves);
    gloves.setView("ragdoll");
    const physics = scene.getPhysicsEngine();
    if (!physics) throw Error("Missing physics engine");
    const targets: string[] = [];
    let totalTicks = 0,
      sourceMutations = 0,
      rootMutations = 0,
      invalidOutputs = 0,
      maxBoneLengthDelta = 0,
      maxLocalLengthDelta = 0;
    const phases = [];
    const previousVisual=new Map<string,TransformNode["position"]>();
    const perJoint = Object.fromEntries(
      ACTOR_JOINT_NAMES.map(
        (k) => [k, { position: metric(), angle: metric() }],
      ),
    ) as Record<
      typeof ACTOR_JOINT_NAMES[number],
      { position: ReturnType<typeof metric>; angle: ReturnType<typeof metric> }
    >;
    for (const phase of fixture.phases) {
      if (
        !Number.isInteger(phase.ticks) || phase.ticks < 1 ||
        phase.ticks > 600 ||
        phase.clip !== "Bind pose" && !rig.clips.has(phase.clip)
      ) throw Error("Invalid frozen phase " + phase.id);
      const duration = phase.sample === "clip" ? rig.duration(phase.clip) : 0;
      if (phase.sample === "clip" && !(duration > 0)) {
        throw Error("Missing clip duration");
      }
      const endpoints = Object.fromEntries(
        LIMB_NAMES.map((k) => [k, { visible: metric(), raw: metric() }]),
      ) as Record<
        typeof LIMB_NAMES[number],
        { visible: ReturnType<typeof metric>; raw: ReturnType<typeof metric> }
      >;
      const jointPosition = metric(),
        jointAngle = metric(),
        worldBoneDelta = metric(),
        recoveryEarly = metric(),
        recoveryLate = metric(),
        firstSixVisibleEndpointStep = metric();
      // A continuous sequence preserves dynamics across clip changes. Recovery
      // uses the same held target, with an explicit one-time cosmetic nudge.
      for (let tick = 0; tick < phase.ticks; tick++) {
        rig.evaluate(
          phase.clip,
          duration * tick / Math.max(1, phase.ticks - 1),
        );
        const before = rig.capture();
        targets.push(JSON.stringify(before));
        if (tick === phase.nudgeTick) rag.nudge();
        rag.beforeStep(fixture.dtSeconds);
        physics._step(fixture.dtSeconds);
        rag.afterStep();
        // Presentation samples never advance the smoothing state.
        gloves.sync();
        if(smooth&&totalTicks%renderCadence===0)rag.syncHead();
        totalTicks++;
        if (!equal(rig.capture(), before)) sourceMutations++;
        if (
          !equal(Array.from(a.root.computeWorldMatrix(true).asArray()), root)
        ) rootMutations++;
        const sourcePoses = new Map(
          ACTOR_JOINT_NAMES.map((k) => [k, pose(B, rig.nodes.get(k)!)]),
        );
        const visualPoses = new Map(
          ACTOR_JOINT_NAMES.map((k) => [k, pose(B, rag!.visual.get(k)!)]),
        );
        let errors = 0;
        for (const k of ACTOR_JOINT_NAMES) {
          const src = rig.nodes.get(k)!,
            vis = rag.visual.get(k)!,
            sp = sourcePoses.get(k)!,
            vp = visualPoses.get(k)!;
          if (
            !finiteNode(src) || !finiteNode(vis) ||
            ![sp.p, sp.q, vp.p, vp.q].every((x) =>
              x.asArray().every(Number.isFinite)
            )
          ) invalidOutputs++;
          const distance = B.Vector3.Distance(sp.p, vp.p),
            angle = 2 *
              Math.acos(Math.min(1, Math.abs(B.Quaternion.Dot(sp.q, vp.q)))) *
              180 / Math.PI;
          jointPosition.add(distance);
          jointAngle.add(angle);
          perJoint[k].position.add(distance);
          perJoint[k].angle.add(angle);
          errors += distance;
          const parent = JOINT_PARENTS[k];
          if (parent) {
            const ds = B.Vector3.Distance(sp.p, sourcePoses.get(parent)!.p),
              dv = B.Vector3.Distance(vp.p, visualPoses.get(parent)!.p),
              delta = Math.abs(ds - dv);
            worldBoneDelta.add(delta);
            maxBoneLengthDelta = Math.max(maxBoneLengthDelta, delta);
            maxLocalLengthDelta = Math.max(
              maxLocalLengthDelta,
              Math.abs(src.position.length() - vis.position.length()),
            );
          }
        }
        for (const item of rag.items) {
          if (!finiteNode(item.node)) invalidOutputs++;
        }
        for (const k of LIMB_NAMES) {
          const target = sourcePoses.get(k)!.p;
          const visible=visualPoses.get(k)!.p, previous=previousVisual.get(k);
          if(tick<6&&previous)firstSixVisibleEndpointStep.add(B.Vector3.Distance(previous,visible));
          previousVisual.set(k,visible.clone());
          endpoints[k].visible.add(
            B.Vector3.Distance(target, visualPoses.get(k)!.p),
          );
          endpoints[k].raw.add(B.Vector3.Distance(target, rag.rawEndpoint(k)));
        }
        if (phase.nudgeTick !== undefined) {
          const mean = errors / ACTOR_JOINT_NAMES.length;
          if (tick >= phase.nudgeTick && tick < phase.nudgeTick + 30) {
            recoveryEarly.add(mean);
          }
          if (tick >= phase.ticks - 30) recoveryLate.add(mean);
        }
      }
      phases.push({
        id: phase.id,
        clip: phase.clip,
        ticks: phase.ticks,
        jointPositionM: jointPosition.result(),
        jointAngleDeg: jointAngle.result(),
        worldBoneDeltaM: worldBoneDelta.result(),
        firstSixVisibleEndpointStepM: firstSixVisibleEndpointStep.result(),
        endpoints: Object.fromEntries(
          LIMB_NAMES.map(
            (k) => [k, {
              visibleM: endpoints[k].visible.result(),
              rawM: endpoints[k].raw.result(),
            }],
          ),
        ),
        ...(phase.nudgeTick === undefined ? {} : {
          recovery: {
            nudgeTick: phase.nudgeTick,
            early30MeanJointErrorM: recoveryEarly.result(),
            late30MeanJointErrorM: recoveryLate.result(),
          },
        }),
      });
    }
    return {
      schemaVersion: 1,
      fixtureSha256: await sha(input),
      sceneSha256: await sha(sceneBytes),
      sourceSequenceSha256: await sha(
        new TextEncoder().encode(targets.join("\n")),
      ),
      totalTicks,
      sourceMutations,
      rootMutations,
      invalidOutputs,
      maxBoneLengthDeltaM: round(maxBoneLengthDelta),
      maxLocalLengthDeltaM: round(maxLocalLengthDelta),
      phases,
      joints: Object.fromEntries(
        ACTOR_JOINT_NAMES.map(
          (k) => [k, {
            positionM: perJoint[k].position.result(),
            angleDeg: perJoint[k].angle.result(),
          }],
        ),
      ),
    };
  } finally {
    gloves?.dispose();
    rag?.dispose();
    engine.dispose();
  }
}
if (import.meta.main) {
  console.log(JSON.stringify(await measureAnimationQuality(), null, 2));
}
