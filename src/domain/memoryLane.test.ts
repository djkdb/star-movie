import { describe, expect, it } from 'vitest';

import { monthAgoLocalDate, selectMemoryOfTheDay, selectMonthAgoMemories } from './memoryLane';
import type { Star } from './models';

function star(watchedDate: string): Star {
  return {
    id: `star-${watchedDate}`,
    title: 'T',
    normalizedTitle: 't',
    genre: 'SF',
    rating: 4,
    review: '',
    watchedDate,
    director: 'D',
    normalizedDirector: 'd',
    position: { x: 0, y: 0, z: 0 },
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('memory lane', () => {
  it('finds the local date one month back, clamping to shorter months', () => {
    expect(monthAgoLocalDate(new Date(2026, 6, 21))).toBe('2026-06-21');
    expect(monthAgoLocalDate(new Date(2026, 2, 31))).toBe('2026-02-28');
    expect(monthAgoLocalDate(new Date(2026, 0, 15))).toBe('2025-12-15');
  });

  it('selects only works watched exactly one month ago', () => {
    const matches = selectMonthAgoMemories(
      [star('2026-06-21'), star('2026-06-20'), star('2025-06-21')],
      new Date(2026, 6, 21),
    );
    expect(matches.map(({ watchedDate }) => watchedDate)).toEqual(['2026-06-21']);
  });

  it('hands back an anniversary before anything else', () => {
    const memory = selectMemoryOfTheDay(
      [star('2024-06-18'), star('2023-06-21'), star('2026-06-21')],
      new Date(2026, 5, 21),
    );
    expect(memory).toMatchObject({ occasion: '3년 전 오늘', star: { watchedDate: '2023-06-21' } });
  });

  it('settles for the same time of an earlier year', () => {
    const memory = selectMemoryOfTheDay([star('2025-06-18'), star('2025-01-02')], new Date(2026, 5, 21));
    expect(memory).toMatchObject({ occasion: '작년 이맘때', star: { watchedDate: '2025-06-18' } });
  });

  it('otherwise picks one for the day, and keeps to it until tomorrow', () => {
    const written = { ...star('2026-02-02'), review: '남긴 말' };
    const stars = [star('2026-01-02'), written, star('2026-03-02')];
    const morning = selectMemoryOfTheDay(stars, new Date(2026, 5, 21, 8));
    const night = selectMemoryOfTheDay(stars, new Date(2026, 5, 21, 23));
    expect(morning).toEqual({ star: written, occasion: '오늘 꺼내 본 기록' });
    expect(night).toEqual(morning);
    expect(selectMemoryOfTheDay([], new Date(2026, 5, 21))).toBeNull();
  });
});
