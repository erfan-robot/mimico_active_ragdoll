/** Presentation-only virtual camera: sample a group target, then damp the output.
 * Inspired by the owner-provided Player Camera Lab's virtual rigs and damping.
 * No simulation state, input authority, or external runtime dependency. */
export interface CameraPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
export interface FightCameraPose {
  readonly target: CameraPoint;
  readonly radius: number;
}
export const FIGHT_CAMERA_ALPHA = Math.PI / 2;
export const FIGHT_CAMERA_BETA = 1.44;

function finitePoint(point: CameraPoint): boolean {
  return [point.x, point.y, point.z].every(Number.isFinite);
}

/** A conservative envelope for both standing actor bodies, including arm reach.
 * Babylon's default fovMode is vertical-fixed. Account for narrow viewports. */
export function sampleFightCamera(
  a: CameraPoint,
  b: CameraPoint,
  aspect: number,
  verticalFov: number,
): FightCameraPose {
  if (
    !finitePoint(a) || !finitePoint(b) || !Number.isFinite(aspect) ||
    aspect <= 0 ||
    !Number.isFinite(verticalFov) || verticalFov <= 0 || verticalFov >= Math.PI
  ) {
    throw new Error("Invalid fight camera input");
  }
  const halfSpan = Math.hypot(a.x - b.x, a.z - b.z) / 2;
  // The current Mimico mesh reaches about 2.56 m at the head; leave
  // vertical and depth margin for its exaggerated head and reaction poses.
  const halfHeight = Math.abs(a.y - b.y) / 2 + 1.48;
  const verticalTan = Math.tan(verticalFov / 2);
  return {
    target: {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2 + 1.28,
      z: (a.z + b.z) / 2,
    },
    radius: Math.max(
      2.65,
      (halfSpan + .65) / (verticalTan * aspect),
      halfHeight / verticalTan,
    ) + .28,
  };
}

/** Frame-rate independent damping, mirroring Player Camera Lab's camera system.
 * Expand immediately to avoid cropping when the group spreads, then ease back in. */
export function dampFightCamera(
  current: FightCameraPose,
  goal: FightCameraPose,
  dtSeconds: number,
  dampingSeconds = .18,
): FightCameraPose {
  if (
    !finitePoint(current.target) || !finitePoint(goal.target) ||
    ![current.radius, goal.radius, dtSeconds, dampingSeconds].every(
      Number.isFinite,
    ) ||
    current.radius <= 0 || goal.radius <= 0 || dtSeconds < 0 ||
    dampingSeconds < 0
  ) {
    throw new Error("Invalid fight camera damping input");
  }
  const weight = dampingSeconds === 0
    ? 1
    : 1 - Math.exp(-dtSeconds / dampingSeconds);
  const lerp = (a: number, b: number) => a + (b - a) * weight;
  return {
    target: {
      x: lerp(current.target.x, goal.target.x),
      y: lerp(current.target.y, goal.target.y),
      z: lerp(current.target.z, goal.target.z),
    },
    radius: Math.max(goal.radius, lerp(current.radius, goal.radius)),
  };
}
