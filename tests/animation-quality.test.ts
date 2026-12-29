const assert = {
  ok(value: unknown, detail = "Expected true") {
    if (!value) throw Error(detail);
  },
  equal(actual: unknown, expected: unknown) {
    if (actual !== expected) throw Error(`Expected ${expected}, got ${actual}`);
  },
  deepEqual(actual: unknown, expected: unknown) {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw Error("Structure differs");
    }
  },
};
import { measureAnimationQuality } from "../tools/animation-quality.ts";
import { ACTOR_JOINT_NAMES, LIMB_NAMES } from "../src/actor/rig-profile.ts";

// Frozen baseline is evidence, not a visual quality score. Thresholds catch
// gross deterioration but allow legitimate future improvement or a reviewed
// re-baseline. They do not require artificially stiff visual tracking.
Deno.test("RAG-14 fixed native animation and recovery fixture preserves source and remains bounded", async () => {
  const baseline = JSON.parse(
    await Deno.readTextFile(
      new URL("./fixtures/animation-quality-baseline-v1.json", import.meta.url),
    ),
  ) as Awaited<ReturnType<typeof measureAnimationQuality>>;
  const result = await measureAnimationQuality();
  assert.equal(result.fixtureSha256, baseline.fixtureSha256);
  assert.equal(result.sceneSha256, baseline.sceneSha256);
  assert.equal(result.totalTicks, 780);
  assert.equal(result.sourceMutations, 0);
  assert.equal(result.rootMutations, 0);
  assert.equal(result.invalidOutputs, 0);
  assert.ok(result.maxLocalLengthDeltaM < .00001);
  assert.ok(result.maxBoneLengthDeltaM < .0001);
  assert.deepEqual(
    result.phases.map((p) => [p.id, p.clip, p.ticks]),
    baseline.phases.map((p) => [p.id, p.clip, p.ticks]),
  );
  assert.equal(Object.keys(result.joints).length, 33);
  const bounded = (
    actual: number,
    prior: number,
    slack: number,
    label: string,
  ) =>
    assert.ok(
      Number.isFinite(actual) && actual <= prior * 1.25 + slack,
      `${label}: ${actual} exceeds bounded baseline ${prior}`,
    );
  for (let i = 0; i < result.phases.length; i++) {
    const a = result.phases[i], b = baseline.phases[i];
    assert.equal(a.jointPositionM.samples, a.ticks * ACTOR_JOINT_NAMES.length);
    bounded(
      a.jointPositionM.mean,
      b.jointPositionM.mean,
      .015,
      a.id + " mean joint error",
    );
    bounded(
      a.jointPositionM.max,
      b.jointPositionM.max,
      .03,
      a.id + " peak joint error",
    );
    bounded(
      a.jointAngleDeg.mean,
      b.jointAngleDeg.mean,
      3,
      a.id + " mean angular error",
    );
    for (const key of LIMB_NAMES) {
      const ea = a.endpoints[key], eb = b.endpoints[key];
      assert.equal(ea.rawM.samples, a.ticks);
      bounded(ea.rawM.max, eb.rawM.max, .04, a.id + " " + key + " native");
      bounded(
        ea.visibleM.max,
        eb.visibleM.max,
        .03,
        a.id + " " + key + " visible",
      );
    }
  }
  for (const name of ACTOR_JOINT_NAMES) {
    const a = result.joints[name], b = baseline.joints[name];
    assert.equal(a.positionM.samples, 780);
    assert.equal(a.angleDeg.samples, 780);
    bounded(a.positionM.max, b.positionM.max, .03, name + " position error");
    bounded(a.angleDeg.mean, b.angleDeg.mean, 5, name + " angular error");
  }
  const last = result.phases.at(-1)!.recovery!,
    expected = baseline.phases.at(-1)!.recovery!;
  assert.equal(last.nudgeTick, 30);
  assert.equal(last.early30MeanJointErrorM.samples, 30);
  assert.equal(last.late30MeanJointErrorM.samples, 30);
  bounded(
    last.late30MeanJointErrorM.mean,
    expected.late30MeanJointErrorM.mean,
    .01,
    "held recovery tail",
  );
  console.log(
    "Animation quality fixture",
    JSON.stringify({
      ticks: result.totalTicks,
      source: result.sourceSequenceSha256,
      sourceMutations: result.sourceMutations,
      rootMutations: result.rootMutations,
      maxBoneLengthDeltaM: result.maxBoneLengthDeltaM,
      recovery: last,
    }),
  );
});
