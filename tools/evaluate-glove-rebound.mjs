// Isolated native comparison: no default/profile/source changes or web export.
import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import { createDuet } from "../src/duet-rig.mjs";
const data = await Deno.readTextFile("assets/character-lab.babylon"),
  wasm = await Deno.readFile(
    "node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",
  );
const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
async function run(restitution, compliance) {
  const engine = new B.NullEngine(), scene = new B.Scene(engine);
  scene.useRightHandedSystem = true;
  await B.SceneLoader.AppendAsync("", "data:" + data, scene, null, ".babylon");
  scene.enablePhysics(
    new B.Vector3(0, -9.81, 0),
    new B.HavokPlugin(true, await Havok({ wasmBinary: wasm })),
  );
  const pe = scene.getPhysicsEngine(),
    duet = createDuet(B, scene, { persistentGloves: true, compactHead: true });
  duet.enable({ observers: false });
  duet.setPreset("gloveClash");
  duet.setContact(true);
  duet.setCompliance(compliance);
  for (const a of duet.actors) {
    for (const item of a.ragdoll.handItems.values()) {
      item.shape.material = { friction: .42, restitution };
      assert.ok(Math.abs(item.shape.material.restitution - restitution) < 1e-6);
    }
  }
  let peakPhysicalOverlap = 0,
    peakDisplayOverlap = 0,
    peakSourceOverlap = 0,
    maxDeflection = 0,
    settledDisplay = 0,
    settledPhysical = 0,
    releaseMotion = 0,
    last = null;
  for (let t = 0; t < 300; t++) {
    const p = t < 120
      ? t / 120
      : t < 160
      ? 1
      : t < 220
      ? 1 - (t - 160) / 60
      : 0;
    duet.pose(p);
    const before = duet.actors.map(
      (x) => [x.root.position.asArray(), x.rig.capture()],
    );
    duet.beforeStep();
    pe._step(1 / 60);
    duet.afterStep();
    assert.deepEqual(
      duet.actors.map((x) => [x.root.position.asArray(), x.rig.capture()]),
      before,
    );
    const d = duet.gloveStatus();
    const [a, b] = duet.actors.map((x) =>
      d.slots.find((s) => s.actorId === x.name && s.hand === x.hand)
    );
    const physical = dist(a.physicalCenter, b.physicalCenter),
      visible = dist(a.displayedCenter, b.displayedCenter),
      source = dist(a.sourceCenter, b.sourceCenter),
      rad = a.radius + b.radius;
    peakPhysicalOverlap = Math.max(peakPhysicalOverlap, rad - physical);
    peakDisplayOverlap = Math.max(peakDisplayOverlap, rad - visible);
    peakSourceOverlap = Math.max(peakSourceOverlap, rad - source);
    maxDeflection = Math.max(
      maxDeflection,
      dist(a.sourceCenter, a.physicalCenter),
      dist(b.sourceCenter, b.physicalCenter),
    );
    if (t >= 260) {
      settledDisplay += visible / 40;
      settledPhysical += physical / 40;
    }
    if (t >= 160 && t < 220 && last) {
      releaseMotion = Math.max(
        releaseMotion,
        dist(last[0], a.displayedCenter),
        dist(last[1], b.displayedCenter),
      );
    }
    last = [a.displayedCenter, b.displayedCenter];
  }
  const s = duet.gloveStatus();
  const result = {
    restitution,
    compliance,
    clashes: s.clashes,
    bodyContacts: s.bodyContacts,
    peakImpulse: s.peakImpulse,
    peakPhysicalOverlap,
    peakDisplayOverlap,
    peakSourceOverlap,
    maxDeflection,
    settledDisplay,
    settledPhysical,
    releaseMotion,
  };
  duet.dispose();
  engine.dispose();
  return result;
}
for (
  const [r, c] of [[.08, .85], [.35, .85], [.65, .85], [.08, .5], [.08, 1], [
    .08,
    .85,
  ]]
) console.log("GLOVE_RESULT", JSON.stringify(await run(r, c)));
