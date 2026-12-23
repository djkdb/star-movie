import { describe, expect, it } from 'vitest';

import { formatSkyCoordinates, toSkyCoordinates } from './skyCoordinates';

describe('sky coordinates', () => {
  it('starts straight ahead of the opening view and goes round to the right', () => {
    expect(toSkyCoordinates({ x: 0, y: 0, z: -10 })).toMatchObject({ hours: 0, minutes: 0 });
    expect(toSkyCoordinates({ x: 10, y: 0, z: 0 })).toMatchObject({ hours: 6, minutes: 0 });
    expect(toSkyCoordinates({ x: 0, y: 0, z: 10 })).toMatchObject({ hours: 12, minutes: 0 });
    expect(toSkyCoordinates({ x: -10, y: 0, z: 0 })).toMatchObject({ hours: 18, minutes: 0 });
  });

  it('keeps the sign of a star less than a degree below the equator', () => {
    expect(formatSkyCoordinates({ x: 0, y: -0.05, z: -10 })).toBe("00h 00m  -00° 17'");
  });

  it('writes the poles and the very centre without falling over', () => {
    expect(formatSkyCoordinates({ x: 0, y: 5, z: 0 })).toContain("+90° 00'");
    expect(formatSkyCoordinates({ x: 0, y: 0, z: 0 })).toContain("+00° 00'");
  });
});
