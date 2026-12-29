// Calibrated visual-only head clearance constants (RAG-53 fit estimate).
export const HEAD_CLEARANCE_PROFILE = Object.freeze({
  radius: .64,
  margin: .012,
  fullDeficit: .55,
  maxTorsoDegrees: 35,
  maxHeadDegrees: 45,
  attackSeconds: .12,
  releaseSeconds: .23,
});

import type {SphereShape} from "./visual-physics-profile.mjs";
// The skin shrinks around the head joint, so the calibrated local sphere
// center and measured fit radius must scale about that same pivot.
export const COMPACT_HEAD_SCALE=.8;
export const COMPACT_HEAD_RADIUS=HEAD_CLEARANCE_PROFILE.radius*COMPACT_HEAD_SCALE;
export function compactHeadShape(bare:SphereShape):SphereShape{
  return Object.freeze({kind:"sphere",center:Object.freeze([bare.center[0]*COMPACT_HEAD_SCALE,bare.center[1]*COMPACT_HEAD_SCALE,bare.center[2]*COMPACT_HEAD_SCALE] as const),radius:COMPACT_HEAD_RADIUS});
}
