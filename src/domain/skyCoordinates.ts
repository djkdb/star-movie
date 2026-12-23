import type { Vec3 } from './models';

/**
 * Where a work's star sits, written the way an observatory writes it.
 *
 * Every star already has a place that never moves, so it already has an
 * address. Right ascension is the way round the sky in hours, declination the
 * height above or below its equator — read from the middle of the archive,
 * which is where the viewer stands.
 */
export interface SkyCoordinates {
  /** Hours and minutes round the sky, 0h to 23h. */
  hours: number;
  minutes: number;
  /** Whole degrees and arcminutes; `south` carries the sign, so -0° survives. */
  degrees: number;
  arcminutes: number;
  south: boolean;
}

const MINUTES_PER_DAY = 24 * 60;

export function toSkyCoordinates(position: Vec3): SkyCoordinates {
  const distance = Math.hypot(position.x, position.y, position.z);
  const turn = (Math.atan2(position.x, -position.z) / (2 * Math.PI) + 1) % 1;
  const totalMinutes = Math.floor(turn * MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const elevation = distance === 0 ? 0 : (Math.asin(position.y / distance) * 180) / Math.PI;
  const totalArcminutes = Math.floor(Math.abs(elevation) * 60);
  return {
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
    degrees: Math.floor(totalArcminutes / 60),
    arcminutes: totalArcminutes % 60,
    south: elevation < 0,
  };
}

const pad2 = (value: number) => value.toString().padStart(2, '0');

/** `14h 23m  -12° 40'` — ASCII sign and marks, so no font can drop one. */
export function formatSkyCoordinates(position: Vec3): string {
  const at = toSkyCoordinates(position);
  return `${pad2(at.hours)}h ${pad2(at.minutes)}m  ${at.south ? '-' : '+'}${pad2(at.degrees)}° ${pad2(at.arcminutes)}'`;
}
