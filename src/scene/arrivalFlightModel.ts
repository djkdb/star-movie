import { SPACE_CAMERA_FOV } from './backgroundModel';
import type { CameraPose } from './cameraMath';
import { beforeTheHole } from './chronicleModel';

/**
 * How the app opens: face to face with the black hole, then backwards out of
 * it, until the stars that are your films come in from either side and light
 * up in the order you watched them.
 *
 * It used to approach from deep space instead — a distant dot growing larger —
 * which spent the only seconds everybody watches on the emptiest part of the
 * sky. Starting on the most striking thing in it and pulling back says both
 * what this place looks like and what it holds.
 */
export const ARRIVAL_DURATION_SECONDS = 3.3;
/** The clock runs on after landing, until the last star has settled. */
export const OPENING_SECONDS = 5.6;
/** Distance from the hole's centre: the disk overflows the frame from here. */
export const ARRIVAL_START_REACH = 430;
/** Extra degrees of field of view at the start, eased back to normal. */
export const ARRIVAL_FOV_BOOST = 9;

export interface ArrivalFlightSample {
  pose: CameraPose;
  fov: number;
  completed: boolean;
}

/** Leaves gently, crosses most of the way in the middle, settles softly. */
export function easeArrival(progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  const gone = p * p;
  return gone / (gone + 0.62 * (1 - p) ** 3);
}

/**
 * Samples the flight at `elapsedSeconds`. Always lands exactly on `homePose`
 * with the normal field of view once the duration is spent, so handing control
 * back to the trackball never snaps.
 */
export function sampleArrivalFlight(
  elapsedSeconds: number,
  homePose: CameraPose,
  durationSeconds = ARRIVAL_DURATION_SECONDS,
): ArrivalFlightSample {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 0) {
    throw new RangeError('elapsedSeconds must be a non-negative finite number');
  }
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new RangeError('durationSeconds must be a positive finite number');
  }

  const progress = Math.min(1, elapsedSeconds / durationSeconds);
  if (progress >= 1) {
    return {
      pose: { position: { ...homePose.position }, target: { ...homePose.target } },
      fov: SPACE_CAMERA_FOV,
      completed: true,
    };
  }

  const eased = easeArrival(progress);
  const start = beforeTheHole(homePose, ARRIVAL_START_REACH);
  const mix = (from: number, to: number) => from + (to - from) * eased;
  return {
    pose: {
      position: {
        x: mix(start.position.x, homePose.position.x),
        y: mix(start.position.y, homePose.position.y),
        z: mix(start.position.z, homePose.position.z),
      },
      target: {
        x: mix(start.target.x, homePose.target.x),
        y: mix(start.target.y, homePose.target.y),
        z: mix(start.target.z, homePose.target.z),
      },
    },
    fov: SPACE_CAMERA_FOV + ARRIVAL_FOV_BOOST * (1 - eased),
    completed: false,
  };
}
