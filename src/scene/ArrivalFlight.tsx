import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import { PerspectiveCamera } from 'three';

import { SPACE_CAMERA_FOV } from './backgroundModel';
import type { CameraControlsLike } from './CameraRig';
import type { CameraPose } from './cameraMath';
import { OPENING_SECONDS, sampleArrivalFlight } from './arrivalFlightModel';

/** Input that cuts the arrival short — the viewer wants to fly it themselves. */
const SKIP_EVENTS = ['pointerdown', 'wheel', 'keydown', 'touchstart'] as const;

/**
 * Largest slice of the flight any single frame may advance. Scene start-up
 * hands the first frames deltas of a second or more, which would otherwise
 * teleport the camera through most of the arrival before it is ever painted.
 * Clamping spends the flight in rendered frames instead of wall-clock time.
 */
const MAX_FRAME_STEP_SECONDS = 1 / 30;
/**
 * Once start-up is over a slow device keeps up with the clock instead: held to
 * the same slice for good, fifteen frames a second made the opening twice as
 * long for exactly the people with the least patience for it.
 */
const START_UP_FRAMES = 12;
const MAX_LATER_STEP_SECONDS = 1 / 10;

export interface ArrivalFlightProps {
  homePose: CameraPose;
  controlsRef: RefObject<CameraControlsLike | null>;
  /** Seconds into the opening, shared with the stars that light up during it. */
  clock: MutableRefObject<number>;
  /** False under reduced motion: the home framing is simply there on arrival. */
  enabled?: boolean;
  onCompleted?: () => void;
}

/**
 * Plays the opening once, on mount: the camera out of the hole to the home
 * framing, and the clock the stars catch light by.
 *
 * The pose is written the same way CameraRig writes one — set the camera,
 * set the controls target, then `controls.update()` — so the trackball
 * recomputes its eye vector from the pose we just applied instead of
 * fighting it. Any input skips straight to the end, which also means the
 * trackball never receives a drag while the flight is still driving.
 */
export function ArrivalFlight({
  homePose,
  controlsRef,
  clock,
  enabled = true,
  onCompleted,
}: ArrivalFlightProps) {
  const camera = useThree((state) => state.camera);
  const landedRef = useRef(false);
  const finishedRef = useRef(false);
  const skippedRef = useRef(false);
  const framesRef = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    const skip = () => {
      skippedRef.current = true;
    };
    for (const event of SKIP_EVENTS) {
      window.addEventListener(event, skip, { passive: true });
    }
    return () => {
      for (const event of SKIP_EVENTS) window.removeEventListener(event, skip);
    };
  }, [enabled]);

  useFrame((_, deltaSeconds) => {
    if (!enabled || finishedRef.current) return;

    framesRef.current += 1;
    clock.current += Math.min(
      deltaSeconds,
      framesRef.current <= START_UP_FRAMES ? MAX_FRAME_STEP_SECONDS : MAX_LATER_STEP_SECONDS,
    );
    if (!landedRef.current) {
      const sample = sampleArrivalFlight(clock.current, homePose);
      const landed = sample.completed || skippedRef.current;
      const pose = landed ? homePose : sample.pose;
      const fov = landed ? SPACE_CAMERA_FOV : sample.fov;

      camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      if (camera instanceof PerspectiveCamera && camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }

      const controls = controlsRef.current;
      if (controls === null) {
        camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
      } else {
        controls.target.set(pose.target.x, pose.target.y, pose.target.z);
        controls.update();
      }
      landedRef.current = landed;
    }

    if (skippedRef.current || clock.current >= OPENING_SECONDS) {
      finishedRef.current = true;
      onCompleted?.();
    }
  });

  return null;
}
