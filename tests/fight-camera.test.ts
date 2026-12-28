import { dampFightCamera, sampleFightCamera } from "../src/lab/fight-camera.ts";
import assert from "node:assert/strict";
const a = Object.freeze({ x: -1, y: 0, z: .2 });
const b = Object.freeze({ x: 1, y: 0, z: -.2 });
Deno.test("fight camera centers both roots, respects viewport, and leaves inputs alone", () => {
  const wide = sampleFightCamera(a, b, 2, .8);
  const narrow = sampleFightCamera(a, b, .6, .8);
  assert.deepEqual(wide.target, { x: 0, y: 1.28, z: 0 });
  assert.ok(wide.radius < 4.5);
  assert.ok(narrow.radius > wide.radius);
  assert.deepEqual(sampleFightCamera(b, a, 2, .8), wide);
  assert.deepEqual(a, { x: -1, y: 0, z: .2 });
});
Deno.test("fight camera zooms out promptly and zooms back smoothly", () => {
  const near = sampleFightCamera(a, b, 2, .8);
  const far = sampleFightCamera(a, { x: 8, y: 0, z: 0 }, 2, .8);
  const expanded = dampFightCamera(near, far, .016);
  assert.equal(expanded.radius, far.radius);
  assert.ok(
    expanded.target.x > near.target.x && expanded.target.x < far.target.x,
  );
  const contracting = dampFightCamera(expanded, near, .016);
  assert.ok(
    contracting.radius > near.radius && contracting.radius < expanded.radius,
  );
  assert.deepEqual(dampFightCamera(expanded, near, .016, 0), near);
});
Deno.test("camera damping is frame-rate independent for a fixed goal", () => {
  const start = sampleFightCamera(a, { x: 8, y: 0, z: 0 }, 2, .8);
  const goal = sampleFightCamera(a, b, 2, .8);
  const one = dampFightCamera(start, goal, .1);
  const two = dampFightCamera(dampFightCamera(start, goal, .05), goal, .05);
  assert.ok(Math.abs(one.radius - two.radius) < 1e-10);
  assert.ok(Math.abs(one.target.x - two.target.x) < 1e-10);
});
Deno.test("invalid camera inputs fail clearly", () => {
  assert.throws(() => sampleFightCamera(a, b, 0, .8));
  assert.throws(() => sampleFightCamera(a, b, 1, NaN));
  assert.throws(() =>
    dampFightCamera(
      sampleFightCamera(a, b, 1, .8),
      sampleFightCamera(a, b, 1, .8),
      -.1,
    )
  );
});
