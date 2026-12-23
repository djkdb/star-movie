import { isKnownDirector } from '../domain/director';
import { hangulIndexOf, looseText } from '../domain/hangulMatch';
import type { Star } from '../domain/models';

/** The ways the archive can be put in order: by when, how good, by whom, with whom, how it felt. */
export const ARCHIVE_INDEXES = ['date', 'rating', 'director', 'companion', 'emotion'] as const;
export type ArchiveIndex = (typeof ARCHIVE_INDEXES)[number];

export const ARCHIVE_INDEX_LABELS: Readonly<Record<ArchiveIndex, string>> = {
  date: '날짜',
  rating: '별점',
  director: '감독',
  companion: '함께',
  emotion: '감정',
};

export interface ArchiveGroup {
  /** Stable within one index: `2025-03`, `5`, a normalized name. */
  key: string;
  title: string;
  works: Star[];
}

/** Under every index but the first two, works with nothing recorded gather here. */
export const UNRECORDED_KEY = 'unrecorded';

const byText = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

/** Most recent night first; the same night keeps the order it was recorded in. */
export function compareByWatchedDate(left: Readonly<Star>, right: Readonly<Star>): number {
  return byText(right.watchedDate, left.watchedDate)
    || byText(right.createdAt, left.createdAt)
    || byText(left.id, right.id);
}

function monthTitle(month: string): string {
  return `${Number(month.slice(5, 7))}월`;
}

function gather(
  works: readonly Star[],
  read: (star: Star) => { key: string; title: string } | null,
  unrecordedTitle: string,
): ArchiveGroup[] {
  const groups = new Map<string, ArchiveGroup>();
  const unrecorded: ArchiveGroup = { key: UNRECORDED_KEY, title: unrecordedTitle, works: [] };
  for (const work of works) {
    const at = read(work);
    if (at === null) {
      unrecorded.works.push(work);
      continue;
    }
    const group = groups.get(at.key);
    if (group === undefined) groups.set(at.key, { ...at, works: [work] });
    else group.works.push(work);
  }
  // The names met most often come first; that is the interesting end.
  const sorted = [...groups.values()].sort((left, right) =>
    right.works.length - left.works.length || byText(left.title, right.title));
  return unrecorded.works.length === 0 ? sorted : [...sorted, unrecorded];
}

/** Shelves the works under one index. Every work appears exactly once. */
export function groupArchive(stars: readonly Star[], index: ArchiveIndex): ArchiveGroup[] {
  const works = [...stars].sort(compareByWatchedDate);
  switch (index) {
    case 'date': {
      const groups: ArchiveGroup[] = [];
      for (const work of works) {
        const month = work.watchedDate.slice(0, 7);
        const last = groups.at(-1);
        if (last?.key === month) last.works.push(work);
        else groups.push({ key: month, title: monthTitle(month), works: [work] });
      }
      return groups;
    }
    case 'rating':
      return ([5, 4, 3, 2, 1] as const).flatMap((rating) => {
        const rated = works.filter((work) => work.rating === rating);
        return rated.length === 0 ? [] : [{ key: String(rating), title: `별 ${rating}개`, works: rated }];
      });
    case 'director':
      return gather(
        works,
        (work) => (isKnownDirector(work.director)
          ? { key: work.normalizedDirector, title: work.director }
          : null),
        '감독을 적지 않은 작품',
      );
    case 'companion':
      return gather(
        works,
        (work) => (work.watchedWith === undefined
          ? null
          : { key: work.watchedWith.toLocaleLowerCase('und'), title: work.watchedWith }),
        '적어 두지 않은 밤',
      );
    case 'emotion':
      return gather(
        works,
        (work) => (work.emotion === undefined ? null : { key: work.emotion, title: work.emotion }),
        '적어 두지 않은 밤',
      );
  }
}

export interface WatchedMonth {
  /** `2025-03` */
  key: string;
  month: number;
  works: Star[];
}

export interface WatchedYear {
  year: number;
  total: number;
  months: WatchedMonth[];
}

/** Twelve months for every year something was watched in, newest year first. */
export function selectWatchedYears(stars: readonly Star[]): WatchedYear[] {
  const years = new Map<string, Star[]>();
  for (const star of stars) {
    const year = star.watchedDate.slice(0, 4);
    years.set(year, [...(years.get(year) ?? []), star]);
  }
  return [...years.entries()]
    .sort(([left], [right]) => byText(right, left))
    .map(([year, works]) => ({
      year: Number(year),
      total: works.length,
      months: Array.from({ length: 12 }, (_, index) => {
        const key = `${year}-${String(index + 1).padStart(2, '0')}`;
        return {
          key,
          month: index + 1,
          works: works.filter((work) => work.watchedDate.startsWith(key)),
        };
      }),
    }));
}

/** The works on either side of one, walking the archive in the order it was lived. */
export function selectNeighbours(
  stars: readonly Star[],
  starId: string,
): { earlier: Star | null; later: Star | null } {
  const works = [...stars].sort(compareByWatchedDate);
  const at = works.findIndex(({ id }) => id === starId);
  if (at === -1) return { earlier: null, later: null };
  return { earlier: works[at + 1] ?? null, later: works[at - 1] ?? null };
}

/**
 * Anything written on a record is a way back to it: the title, who made it,
 * who it was watched with, or a phrase from that night. Read loosely, so
 * spacing never matters and `ㄱㅅㅊ` is enough for 기생충.
 */
export function matchesSearch(star: Readonly<Star>, query: string): boolean {
  const loose = looseText(query);
  if (loose.length === 0) return true;
  const named = [star.title, isKnownDirector(star.director) ? star.director : '', star.watchedWith ?? ''];
  return named.some((text) => hangulIndexOf(looseText(text), loose) !== -1)
    || looseText(star.review).includes(loose);
}
