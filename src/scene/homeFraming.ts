import type { Vec3 } from '../domain/models';
import { SPACE_CAMERA_HOME_POSE } from './backgroundModel';
import type { CameraPose } from './cameraMath';

/** Middle of the volume every star is scattered through. */
export const STAR_FIELD_HEART: Vec3 = Object.freeze({ x: 0, y: 2, z: -6 });

/**
 * Home on an upright phone. The stars are spread wide and the hole hangs up
 * and to the left, so the desktop framing cut the hole at the screen's edge,
 * pushed half the stars out of sight and left the lower half of the screen
 * empty. Standing on the line that runs from the hole through the stars puts
 * one above the other, and standing further back lets both fit.
 */
const UPRIGHT_HOME_POSE: CameraPose = Object.freeze({
  position: Object.freeze({ x: 25.5, y: 0, z: 109 }),
  target: Object.freeze({ x: 0, y: 11, z: -6 }),
});

const UPRIGHT_ASPECT = 0.62;
const WIDE_ASPECT = 1.05;

function mix(from: Vec3, to: Vec3, amount: number): Vec3 {
  return {
    x: from.x + (to.x - from.x) * amount,
    y: from.y + (to.y - from.y) * amount,
    z: from.z + (to.z - from.z) * amount,
  };
}

/** The default view for a screen of this width over height. */
export function homePoseFor(aspect: number): CameraPose {
  const safe = Number.isFinite(aspect) && aspect > 0 ? aspect : WIDE_ASPECT;
  const wide = Math.min(1, Math.max(0, (safe - UPRIGHT_ASPECT) / (WIDE_ASPECT - UPRIGHT_ASPECT)));
  return {
    position: mix(UPRIGHT_HOME_POSE.position, SPACE_CAMERA_HOME_POSE.position, wide),
    target: mix(UPRIGHT_HOME_POSE.target, SPACE_CAMERA_HOME_POSE.target, wide),
  };
}
