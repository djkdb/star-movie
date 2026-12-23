import { describe, expect, it } from 'vitest';

import type { Star } from '../domain/models';
import { groupArchive, selectNeighbours, selectWatchedYears, UNRECORDED_KEY } from './archiveIndex';

function star(id: string, watchedDate: string, overrides: Partial<Star> = {}): Star {
  return {
    id,
    title: id,
    normalizedTitle: id,
    genre: 'SF',
    rating: 3,
    review: '',
    watchedDate,
    director: '봉준호',
    normalizedDirector: '봉준호',
    position: { x: 0, y: 0, z: 0 },
    createdAt: `${watchedDate}T12:00:00.000Z`,
    ...overrides,
  };
}

const works = [
  star('a', '2024-12-30', { watchedWith: '동생', emotion: '여운' }),
  star('b', '2025-03-02', { rating: 5, director: '박찬욱', normalizedDirector: '박찬욱' }),
  star('c', '2025-03-28', { watchedWith: '동생', rating: 5 }),
  star('d', '2025-01-09', { emotion: '여운' }),
];
const shape = (groups: ReturnType<typeof groupArchive>) =>
  groups.map(({ key, works: shelved }) => [key, shelved.map(({ id }) => id)]);

describe('archive indexes', () => {
  it('shelves by month, newest night first, keeping years apart', () => {
    expect(shape(groupArchive(works, 'date'))).toEqual([
      ['2025-03', ['c', 'b']],
      ['2025-01', ['d']],
      ['2024-12', ['a']],
    ]);
  });

  it('puts the best rated first and skips ratings never given', () => {
    expect(shape(groupArchive(works, 'rating'))).toEqual([['5', ['c', 'b']], ['3', ['d', 'a']]]);
  });

  it('leads with the names met most often', () => {
    expect(shape(groupArchive(works, 'director'))).toEqual([
      ['봉준호', ['c', 'd', 'a']],
      ['박찬욱', ['b']],
    ]);
  });

  it('gathers nights with nothing recorded at the end rather than dropping them', () => {
    expect(shape(groupArchive(works, 'companion'))).toEqual([
      ['동생', ['c', 'a']],
      [UNRECORDED_KEY, ['b', 'd']],
    ]);
    for (const index of ['date', 'rating', 'director', 'companion', 'emotion'] as const) {
      const ids = groupArchive(works, index).flatMap(({ works: shelved }) => shelved.map(({ id }) => id));
      expect(ids.sort()).toEqual(['a', 'b', 'c', 'd']);
    }
  });

  it('lays out twelve months for every year with something in it', () => {
    const years = selectWatchedYears(works);
    expect(years.map(({ year, total }) => [year, total])).toEqual([[2025, 3], [2024, 1]]);
    expect(years[0]!.months).toHaveLength(12);
    expect(years[0]!.months[2]!.works.map(({ id }) => id)).toEqual(['b', 'c']);
  });

  it('walks to the nights before and after, and stops at both ends', () => {
    expect(selectNeighbours(works, 'd')).toMatchObject({ earlier: { id: 'a' }, later: { id: 'b' } });
    expect(selectNeighbours(works, 'a').earlier).toBeNull();
    expect(selectNeighbours(works, 'c').later).toBeNull();
    expect(selectNeighbours(works, 'gone')).toEqual({ earlier: null, later: null });
  });
});
