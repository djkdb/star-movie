import type { Star } from './models';

function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

/**
 * The local calendar date exactly one month before today, clamping the day to
 * the shorter month's end (3/31 -> 2/28), formatted as YYYY-MM-DD.
 */
export function monthAgoLocalDate(today: Date): string {
  const year = today.getFullYear();
  const month = today.getMonth();
  const day = today.getDate();
  const lastDayOfPreviousMonth = new Date(year, month, 0).getDate();
  const clampedDay = Math.min(day, lastDayOfPreviousMonth);
  const anchor = new Date(year, month - 1, clampedDay);
  return `${anchor.getFullYear()}-${pad2(anchor.getMonth() + 1)}-${pad2(anchor.getDate())}`;
}

/** Today's local calendar date as YYYY-MM-DD (never UTC-shifted). */
export function todayLocalDate(today: Date): string {
  return `${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`;
}

/** Works watched exactly one month ago today, for a gentle memory note. */
export function selectMonthAgoMemories(
  stars: readonly Star[],
  today: Date,
): Star[] {
  const anchor = monthAgoLocalDate(today);
  return stars.filter((star) => star.watchedDate === anchor);
}

export interface ArchiveMemory {
  star: Star;
  /** What makes it today's, in words: `2년 전 오늘`, `작년 이맘때`. */
  occasion: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** How far from the same date still counts as "around this time of year". */
const SAME_SEASON_DAYS = 5;

/** The same choice all day, a different one tomorrow. */
function dailyPick<T>(items: readonly T[], today: Date): T | undefined {
  if (items.length === 0) return undefined;
  const day = Math.floor(
    Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / DAY_MS,
  );
  return items[(day * 7919) % items.length];
}

/**
 * One record the archive takes out on its own each day.
 *
 * A date that lines up is the best reason to be handed something, so an
 * anniversary wins, then the same week of an earlier year. Failing both it is
 * simply today's pick, preferring nights that something was written about.
 */
export function selectMemoryOfTheDay(
  stars: readonly Star[],
  today: Date,
): ArchiveMemory | null {
  const thisYear = today.getFullYear();
  const past = stars.flatMap((star) => {
    const [year, month, day] = star.watchedDate.split('-').map(Number) as [number, number, number];
    const years = thisYear - year;
    if (years < 1) return [];
    const daysApart = Math.round(
      (new Date(thisYear, month - 1, day).getTime()
        - new Date(thisYear, today.getMonth(), today.getDate()).getTime()) / DAY_MS,
    );
    return [{ star, years, daysApart }];
  });

  const anniversary = dailyPick(past.filter(({ daysApart }) => daysApart === 0), today);
  if (anniversary !== undefined) {
    return { star: anniversary.star, occasion: `${anniversary.years}년 전 오늘` };
  }
  const season = dailyPick(
    past.filter(({ daysApart }) => Math.abs(daysApart) <= SAME_SEASON_DAYS),
    today,
  );
  if (season !== undefined) {
    return {
      star: season.star,
      occasion: season.years === 1 ? '작년 이맘때' : `${season.years}년 전 이맘때`,
    };
  }

  const written = stars.filter((star) => star.review.trim().length > 0);
  const star = dailyPick(written.length > 0 ? written : stars, today);
  return star === undefined ? null : { star, occasion: '오늘 꺼내 본 기록' };
}
