import type { Genre, Star, Vec3 } from '../domain/models';
import { SKY_BLACKHOLE_CENTER } from './blackholeModel';
import type { CameraPose } from './cameraMath';
import { STAR_FIELD_HEART } from './homeFraming';

/**
 * The chronicle: an archive played back from its first film to its latest,
 * each one catching light in the order it was watched.
 *
 * One timeline and one flight serve all three places it is seen — in brief as
 * the app opens, at full length from the overview, and in the exported clip —
 * so what somebody films is what the app really does.
 */

export interface ChronicleWork {
  id: string;
  title: string;
  genre: Genre;
  watchedDate: string;
  /** Seconds into the show at which this star ignites. */
  at: number;
}

export interface Chronicle {
  works: readonly ChronicleWork[];
  /** When the first and the last star catch light. */
  from: number;
  to: number;
  atById: ReadonlyMap<string, number>;
}

/** Whole length of a full playback, and of the exported clip. */
export const CHRONICLE_SECONDS = 15;
export const CHRONICLE_FIRST_LIGHT = 4.4;
export const CHRONICLE_LAST_LIGHT = 11.2;
/** The opening is the same thing told in one breath. */
export const OPENING_FIRST_LIGHT = 1.9;
export const OPENING_LAST_LIGHT = 3.7;

/** Starts slowly enough to read a title, and ends in a rush. */
const QUICKENING = 1.65;

export function buildChronicle(
  stars: readonly Pick<Star, 'id' | 'title' | 'genre' | 'watchedDate' | 'createdAt'>[],
  from: number,
  to: number,
): Chronicle {
  const ordered = [...stars].sort((left, right) =>
    left.watchedDate.localeCompare(right.watchedDate)
    || left.createdAt.localeCompare(right.createdAt));
  const works = ordered.map(({ id, title, genre, watchedDate }, index) => {
    const share = ordered.length === 1 ? 0.5 : index / (ordered.length - 1);
    return {
      id, title, genre, watchedDate, at: from + (to - from) * (1 - (1 - share) ** QUICKENING),
    };
  });
  return { works, from, to, atById: new Map(works.map(({ id, at }) => [id, at])) };
}

export interface ChronicleMoment {
  /** How many stars have caught light. */
  count: number;
  /** The latest of them, or null before the first. */
  work: ChronicleWork | null;
}

export function chronicleMoment(chronicle: Chronicle, seconds: number): ChronicleMoment {
  let low = 0;
  let high = chronicle.works.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (chronicle.works[middle]!.at <= seconds) low = middle + 1;
    else high = middle;
  }
  return { count: low, work: chronicle.works[low - 1] ?? null };
}

interface TrackKey {
  at: number;
  pose: CameraPose;
}

/**
 * Smooth through every key without ever overshooting one. The flight begins
 * hundreds of units away and ends dozens from the stars; an ordinary spline
 * carries that speed past its mark and visibly swings back.
 */
function sampleTrack(keys: readonly TrackKey[], seconds: number): CameraPose {
  const last = keys.length - 1;
  if (!(seconds > keys[0]!.at)) return keys[0]!.pose;
  if (seconds >= keys[last]!.at) return keys[last]!.pose;
  const index = keys.findIndex(({ at }, i) => i < last && seconds < keys[i + 1]!.at && seconds >= at);
  const span = keys[index + 1]!.at - keys[index]!.at;
  const t = (seconds - keys[index]!.at) / span;

  const axis = (read: (pose: CameraPose) => number): number => {
    const value = (i: number) => read(keys[i]!.pose);
    const slope = (i: number) => (value(i + 1) - value(i)) / (keys[i + 1]!.at - keys[i]!.at);
    const tangent = (i: number): number => {
      if (i === 0 || i === last) return 0;
      const before = slope(i - 1);
      const after = slope(i);
      return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
    };
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * value(index)
      + (t3 - 2 * t2 + t) * span * tangent(index)
      + (3 * t2 - 2 * t3) * value(index + 1)
      + (t3 - t2) * span * tangent(index + 1);
  };
  const vector = (read: (pose: CameraPose) => Vec3): Vec3 => ({
    x: axis((pose) => read(pose).x),
    y: axis((pose) => read(pose).y),
    z: axis((pose) => read(pose).z),
  });
  return { position: vector(({ position }) => position), target: vector(({ target }) => target) };
}

/**
 * Face to face with the hole, on the line that leads back to home. `reach` is
 * the distance from its centre; the hole sits a little above the middle so
 * there is room for words under it.
 */
export function beforeTheHole(home: CameraPose, reach: number): CameraPose {
  const hole = SKY_BLACKHOLE_CENTER;
  const away = {
    x: home.position.x - hole.x,
    y: home.position.y - hole.y,
    z: home.position.z - hole.z,
  };
  const length = Math.hypot(away.x, away.y, away.z);
  return {
    position: {
      x: hole.x + (away.x / length) * reach,
      y: hole.y + (away.y / length) * reach,
      z: hole.z + (away.z / length) * reach,
    },
    target: { x: hole.x, y: hole.y - reach * 0.1, z: hole.z },
  };
}

/** A place round the stars, given relative to where home stands. */
function aroundTheStars(
  home: CameraPose,
  turn: number,
  elevation: number,
  reachShare: number,
): CameraPose {
  const heart = STAR_FIELD_HEART;
  const dx = home.position.x - heart.x;
  const dz = home.position.z - heart.z;
  const azimuth = Math.atan2(dx, dz) + turn;
  const reach = Math.hypot(dx, home.position.y - heart.y, dz) * reachShare;
  return {
    position: {
      x: heart.x + Math.sin(azimuth) * Math.cos(elevation) * reach,
      y: heart.y + Math.sin(elevation) * reach,
      z: heart.z + Math.cos(azimuth) * Math.cos(elevation) * reach,
    },
    target: { x: heart.x, y: heart.y + 9, z: heart.z },
  };
}

/** Where the camera is, `seconds` into a full playback. */
export function chronicleCameraAt(seconds: number, home: CameraPose): CameraPose {
  const away = 1.1;
  return sampleTrack([
    { at: 0, pose: beforeTheHole(home, 395) },
    { at: 2.5, pose: beforeTheHole(home, 450) },
    { at: 5.2, pose: aroundTheStars(home, 0.2, 0.05, 0.66) },
    { at: 8.8, pose: aroundTheStars(home, -0.12, -0.03, 0.8) },
    { at: 12, pose: home },
    {
      at: CHRONICLE_SECONDS,
      pose: {
        position: {
          x: home.target.x + (home.position.x - home.target.x) * away,
          y: home.target.y + (home.position.y - home.target.y) * away,
          z: home.target.z + (home.position.z - home.target.z) * away,
        },
        target: home.target,
      },
    },
  ], Number.isFinite(seconds) ? seconds : 0);
}
