import type { Star } from '../domain/models';
import { STAR_BIRTH_SECONDS } from './starShaders';

/** `aState.z` for a star that was already in the sky: no birth to play. */
export const STAR_AGE_SETTLED = -1;

/**
 * Longest an arriving crowd may take to finish lighting up. Restoring a backup
 * ignites every work, and one at a time in sequence would run for minutes.
 */
export const STAR_ARRIVAL_SPREAD_SECONDS = 2.4;
const STAR_ARRIVAL_STEP_SECONDS = 0.16;

/**
 * Remembers which stars have already been seen, so the ones that appear later
 * can be born rather than simply popping into place.
 *
 * The first look at the archive counts as "already there": opening the app
 * must not ignite a whole history that has been shining all along.
 */
export class StarLifeTracker {
  private known: Set<string> | null = null;
  private readonly bornAt = new Map<string, number>();

  /** Registers the current sky; returns the ids that begin a birth now. */
  observe(stars: readonly Pick<Star, 'id'>[], nowSeconds: number): string[] {
    const ids = stars.map(({ id }) => id);
    if (this.known === null) {
      this.known = new Set(ids);
      return [];
    }

    const arrivals = ids.filter((id) => !this.known!.has(id));
    const step = arrivals.length <= 1
      ? 0
      : Math.min(
          STAR_ARRIVAL_STEP_SECONDS,
          STAR_ARRIVAL_SPREAD_SECONDS / (arrivals.length - 1),
        );
    arrivals.forEach((id, index) => this.bornAt.set(id, nowSeconds + index * step));

    this.known = new Set(ids);
    for (const id of this.bornAt.keys()) {
      if (!this.known.has(id)) this.bornAt.delete(id);
    }
    return arrivals;
  }

  /**
   * Seconds into its birth, `STAR_AGE_SETTLED` once it is simply a star, or
   * null while it is still waiting for its turn and should not be drawn.
   */
  ageOf(id: string, nowSeconds: number): number | null {
    const bornAt = this.bornAt.get(id);
    if (bornAt === undefined) return STAR_AGE_SETTLED;
    const age = nowSeconds - bornAt;
    if (age < 0) return null;
    if (age >= STAR_BIRTH_SECONDS) {
      this.bornAt.delete(id);
      return STAR_AGE_SETTLED;
    }
    return age;
  }
}
