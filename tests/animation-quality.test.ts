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

import {
  TRACKING_PROFILE_DEFAULT,
  TRACKING_PROFILE_SOFT_ARMS,
  trackingRegion,
  validateTrackingProfile,
} from "../src/actor/visual-physics-profile.ts";
Deno.test("RAG-15 tracking profiles are bounded, immutable, and route only dynamic regions", () => {
  const values = {torso:1, arms:.65, legs:1};
  const profile = validateTrackingProfile(values);
  values.arms = 1.5;
  assert.equal(profile.arms,.65);
  assert.ok(Object.isFrozen(profile));
  assert.deepEqual(validateTrackingProfile(TRACKING_PROFILE_DEFAULT), {torso:1,arms:1,legs:1});
  assert.equal(trackingRegion("Spine2"),"torso");
  assert.equal(trackingRegion("LeftForeArm"),"arms");
  assert.equal(trackingRegion("RightHand"),"arms");
  assert.equal(trackingRegion("LeftUpLeg"),"legs");
  assert.equal(trackingRegion("RightLeg"),"legs");
  assert.equal(trackingRegion("Head"),null);
  assert.equal(trackingRegion("Hips"),null);
  for(const candidate of [null, {}, {torso:1,arms:NaN,legs:1}, {torso:1,arms:.49,legs:1}, {torso:1,arms:1,legs:1.51}, {torso:1,arms:1,legs:1,head:1}, {torso:1,get arms(){throw Error("getter executed")},legs:1}]){
    let rejected=false;
    try{validateTrackingProfile(candidate as typeof TRACKING_PROFILE_DEFAULT);}catch(error){rejected=true;assert.ok(!(error instanceof Error && error.message==="getter executed"));}
    assert.ok(rejected, "Invalid profile accepted");
  }
});
Deno.test("RAG-15 soft arms preserve source, root, lengths and bounded endpoints on the same native sequence", async () => {
  const prior = JSON.parse(await Deno.readTextFile(new URL("./fixtures/animation-quality-baseline-v1.json",import.meta.url))) as Awaited<ReturnType<typeof measureAnimationQuality>>;
  const result = await measureAnimationQuality(TRACKING_PROFILE_SOFT_ARMS);
  assert.equal(result.sourceSequenceSha256,prior.sourceSequenceSha256);
  assert.equal(result.sourceMutations,0);
  assert.equal(result.rootMutations,0);
  assert.equal(result.invalidOutputs,0);
  assert.ok(result.maxLocalLengthDeltaM<.00001);
  assert.ok(result.maxBoneLengthDeltaM<.0001);
  for (let i=0;i<result.phases.length;i++){
    const a=result.phases[i], b=prior.phases[i];
    for(const key of LIMB_NAMES) {
      assert.ok(a.endpoints[key].visibleM.max<=b.endpoints[key].visibleM.max*1.25+.03, a.id+" "+key+" visible error "+a.endpoints[key].visibleM.max);
    }
  }
  assert.ok(result.phases.some((a,i)=>Math.abs(a.endpoints.RightHand.rawM.mean-prior.phases[i].endpoints.RightHand.rawM.mean)>.001),"Profiles should differ in physical response");
  console.log("Soft arms",JSON.stringify(result.phases.map(p=>({phase:p.id,rightHand:p.endpoints.RightHand,foot:p.endpoints.RightFoot}))));
});

Deno.test("RAG-16 bounded cosmetic transitions recover on fixed ticks independently of presentation cadence", async () => {
  const prior=JSON.parse(await Deno.readTextFile(new URL("./fixtures/animation-quality-baseline-v1.json",import.meta.url))) as Awaited<ReturnType<typeof measureAnimationQuality>>;
  const smooth=await measureAnimationQuality(undefined,true,1);
  const sparse=await measureAnimationQuality(undefined,true,4);
  const standard=await measureAnimationQuality();
  assert.deepEqual(smooth,sparse);
  assert.equal(smooth.sourceSequenceSha256,prior.sourceSequenceSha256);
  assert.equal(smooth.totalTicks,780);
  assert.equal(smooth.sourceMutations,0);
  assert.equal(smooth.rootMutations,0);
  assert.equal(smooth.invalidOutputs,0);
  assert.ok(smooth.maxLocalLengthDeltaM<.00001);
  assert.ok(smooth.maxBoneLengthDeltaM<.0001);
  for(let i=0;i<smooth.phases.length;i++){
    const a=smooth.phases[i],b=prior.phases[i];
    assert.ok(a.firstSixVisibleEndpointStepM.max<=standard.phases[i].firstSixVisibleEndpointStepM.max+.000001,a.id+" transition peak");
    assert.ok(a.jointPositionM.mean<=b.jointPositionM.mean*1.25+.015,a.id+" mean position");
    assert.ok(a.jointPositionM.max<=b.jointPositionM.max*1.25+.03,a.id+" peak position");
    for(const k of LIMB_NAMES)assert.ok(a.endpoints[k].visibleM.max<=b.endpoints[k].visibleM.max*1.25+.03,a.id+" "+k);
  }
  assert.ok(smooth.phases.at(-1)!.recovery!.late30MeanJointErrorM.mean<=prior.phases.at(-1)!.recovery!.late30MeanJointErrorM.mean*1.25+.01);
  console.log("Smoothed recovery",JSON.stringify(smooth.phases.at(-1)!.recovery));
});
