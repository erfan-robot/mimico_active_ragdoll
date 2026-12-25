// Compile-time contract checks; no runtime engine required.
import type {
  VisualHitCueInput,
  VisualHitRegion,
  VisualHitSubmission,
  WorldVector,
} from "../src/actor/visual-hit-cue.mjs";
import { createVisualHitRouter, validateVisualHitCue } from "../src/actor/visual-hit-cue.mjs";

const direction: WorldVector = [1, 0, 0];
const region: VisualHitRegion = "leftArm";
const cue: VisualHitCueInput = { id: 1, region, directionWorld: direction, intensity: .5 };
const result = validateVisualHitCue(cue);
if (result.ok) {
  const valid: VisualHitRegion = result.cue.region;
  void valid;
  // @ts-expect-error validated cue is readonly
  result.cue.intensity = 0;
}
const routed: VisualHitSubmission = createVisualHitRouter(["A", "B"]).submit("B", cue);
if (routed.ok) {
  const target: string = routed.actorId;
  void target;
}
// @ts-expect-error invalid region is rejected by the public input type
const wrong: VisualHitCueInput = { ...cue, region: "not-a-region" };
// @ts-expect-error directions contain exactly three coordinates
const wrongVector: WorldVector = [1, 2];
void wrong;
void wrongVector;
