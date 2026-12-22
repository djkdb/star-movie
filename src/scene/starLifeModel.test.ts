import { describe, expect, it } from 'vitest';

import { STAR_AGE_SETTLED, STAR_ARRIVAL_SPREAD_SECONDS, StarLifeTracker } from './starLifeModel';
import { STAR_BIRTH_SECONDS } from './starShaders';

const sky = (...ids: string[]) => ids.map((id) => ({ id }));

describe('star life', () => {
  it('treats the first sky it sees as having always been there', () => {
    const life = new StarLifeTracker();
    expect(life.observe(sky('a', 'b'), 10)).toEqual([]);
    expect(life.ageOf('a', 10)).toBe(STAR_AGE_SETTLED);
  });

  it('gives a birth to a first star recorded into an empty sky', () => {
    const life = new StarLifeTracker();
    life.observe([], 0);
    expect(life.observe(sky('a'), 5)).toEqual(['a']);
    expect(life.ageOf('a', 5)).toBe(0);
    expect(life.ageOf('a', 6)).toBe(1);
  });

  it('settles once the birth has played, and does not replay it', () => {
    const life = new StarLifeTracker();
    life.observe([], 0);
    life.observe(sky('a'), 0);
    expect(life.ageOf('a', STAR_BIRTH_SECONDS)).toBe(STAR_AGE_SETTLED);
    life.observe(sky('a'), 20);
    expect(life.ageOf('a', 20)).toBe(STAR_AGE_SETTLED);
  });

  it('lights a restored archive within the spread, however large it is', () => {
    const life = new StarLifeTracker();
    life.observe([], 0);
    const ids = Array.from({ length: 300 }, (_, index) => `s${index}`);
    life.observe(sky(...ids), 0);
    expect(life.ageOf('s0', 0)).toBe(0);
    // Still waiting its turn: not drawn at all rather than drawn early.
    expect(life.ageOf('s299', 0)).toBeNull();
    expect(life.ageOf('s299', STAR_ARRIVAL_SPREAD_SECONDS + 0.001)).toBeGreaterThanOrEqual(0);
  });

  it('is born again if it comes back out of the black hole', () => {
    const life = new StarLifeTracker();
    life.observe(sky('a', 'b'), 0);
    life.observe(sky('b'), 1);
    expect(life.observe(sky('a', 'b'), 2)).toEqual(['a']);
    expect(life.ageOf('a', 2)).toBe(0);
    expect(life.ageOf('b', 2)).toBe(STAR_AGE_SETTLED);
  });
});
