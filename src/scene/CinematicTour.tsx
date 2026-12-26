import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, type MutableRefObject, type RefObject } from 'react';
import { Vector3 } from 'three';

import type { CameraControlsLike } from './CameraRig';
import type { CameraPose } from './cameraMath';
import { CHRONICLE_SECONDS, chronicleCameraAt } from './chronicleModel';

export interface CinematicTourProps {
  /** Clock origin of the running tour, or null when no tour is active. */
  startedAtMs: number | null;
  homePose: CameraPose;
  /** Seconds into the tour, shared with the stars that light up during it. */
  clock: MutableRefObject<number>;
  controlsRef?: RefObject<CameraControlsLike | null>;
  onFinished?: () => void;
}

const target = new Vector3();

/**
 * Takes the camera for the length of the chronicle and flies the scripted
 * path. The trackball is parked while it runs, so a stray drag cannot fight
 * the flight and end up baked into a recording.
 *
 * Adds no geometry and no passes — it only writes the camera each frame — so
 * it needs no quality gating; it looks the same on every tier the scene
 * already renders at.
 */
export function CinematicTour({
  startedAtMs,
  homePose,
  clock,
  controlsRef,
  onFinished,
}: CinematicTourProps) {
  const camera = useThree((state) => state.camera);
  const active = startedAtMs !== null;

  useEffect(() => {
    const controls = controlsRef?.current;
    if (!active || controls === undefined || controls === null) return undefined;
    const enabled = controls as CameraControlsLike & { enabled?: boolean };
    const previous = enabled.enabled;
    enabled.enabled = false;
    return () => {
      enabled.enabled = previous ?? true;
    };
  }, [active, controlsRef]);

  useFrame(() => {
    if (startedAtMs === null) return;
    const seconds = Math.max(0, (performance.now() - startedAtMs) / 1_000);
    clock.current = seconds;
    const pose = chronicleCameraAt(seconds, homePose);
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    target.set(pose.target.x, pose.target.y, pose.target.z);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);

    const controls = controlsRef?.current;
    if (controls !== undefined && controls !== null) controls.target.copy(target);

    if (seconds >= CHRONICLE_SECONDS) onFinished?.();
  });

  return null;
}
