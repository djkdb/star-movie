import { describe, expect, it } from 'vitest';

import {
  SPACE_CAMERA_FOV,
  SPACE_CAMERA_HOME_POSE,
  SPACE_CAMERA_MAX_DISTANCE,
} from './backgroundModel';
import {
  ARRIVAL_DURATION_SECONDS,
  ARRIVAL_FOV_BOOST,
  ARRIVAL_START_REACH,
  easeArrival,
  sampleArrivalFlight,
} from './arrivalFlightModel';
import { SKY_BLACKHOLE_CENTER } from './blackholeModel';
import { homePoseFor } from './homeFraming';

const distance = (
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe.each([
  ['wide', SPACE_CAMERA_HOME_POSE],
  ['upright', homePoseFor(390 / 844)],
])('opening flight to the %s home', (_, home) => {
  it('opens face to face with the black hole', () => {
    const { pose } = sampleArrivalFlight(0, home);
    expect(distance(pose.position, SKY_BLACKHOLE_CENTER)).toBeCloseTo(ARRIVAL_START_REACH);
    // Looking at it, with a little room left underneath.
    expect(pose.target.x).toBeCloseTo(SKY_BLACKHOLE_CENTER.x);
    expect(pose.target.y).toBeLessThan(SKY_BLACKHOLE_CENTER.y);
  });

  it('only ever backs away from it, and lands exactly on home', () => {
    let previous = 0;
    for (let step = 0; step <= 20; step += 1) {
      const { pose } = sampleArrivalFlight((ARRIVAL_DURATION_SECONDS * step) / 20, home);
      const away = distance(pose.position, SKY_BLACKHOLE_CENTER);
      expect(away).toBeGreaterThan(previous);
      expect(distance(pose.position, pose.target)).toBeLessThanOrEqual(SPACE_CAMERA_MAX_DISTANCE);
      previous = away;
    }
    const landed = sampleArrivalFlight(ARRIVAL_DURATION_SECONDS, home);
    expect(landed).toEqual({
      pose: { position: home.position, target: home.target },
      fov: SPACE_CAMERA_FOV,
      completed: true,
    });
  });
});

describe('the pace of the opening', () => {
  it('leaves gently and settles softly', () => {
    expect(easeArrival(0)).toBe(0);
    expect(easeArrival(1)).toBe(1);
    expect(easeArrival(0.1)).toBeLessThan(0.05);
    expect(easeArrival(0.9)).toBeGreaterThan(0.98);
    // Clamped outside the unit range rather than overshooting.
    expect(easeArrival(-1)).toBe(0);
    expect(easeArrival(4)).toBe(1);
  });

  it('widens the field of view at the start and restores it on arrival', () => {
    expect(sampleArrivalFlight(0, SPACE_CAMERA_HOME_POSE).fov)
      .toBeCloseTo(SPACE_CAMERA_FOV + ARRIVAL_FOV_BOOST);
    expect(sampleArrivalFlight(ARRIVAL_DURATION_SECONDS * 4, SPACE_CAMERA_HOME_POSE).fov)
      .toBe(SPACE_CAMERA_FOV);
  });

  it('rejects impossible times instead of drawing from them', () => {
    expect(() => sampleArrivalFlight(-1, SPACE_CAMERA_HOME_POSE)).toThrow(RangeError);
    expect(() => sampleArrivalFlight(Number.NaN, SPACE_CAMERA_HOME_POSE)).toThrow(RangeError);
    expect(() => sampleArrivalFlight(1, SPACE_CAMERA_HOME_POSE, 0)).toThrow(RangeError);
  });
});
