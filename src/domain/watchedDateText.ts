/**
 * A watched date, said the way a person would say it.
 *
 * The star card showed `2025-03-22`. That is a database column, not a memory —
 * nobody remembers a night as a hyphenated triple. Two readings are offered
 * instead: the full date with its weekday, because a Saturday night reads
 * differently from a Tuesday one, and how long ago it was, because that is the
 * part that actually lands when you open an old star.
 */

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Parses YYYY-MM-DD as a local calendar date, or null if it is not one. */
function parseLocalDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (match === null) return null;
  const [year, month, day] = [match[1], match[2], match[3]].map(Number) as [number, number, number];
  const date = new Date(year, month - 1, day);
  // Rejects 2025-02-30, which Date would roll forward to March.
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

/** Whole calendar days between two dates, ignoring the time of day entirely. */
function calendarDaysBetween(from: Date, to: Date): number {
  const fromMidnight = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const toMidnight = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((toMidnight.getTime() - fromMidnight.getTime()) / DAY_MS);
}

/** Whole months from `from` to `to`, counting a month only once its day arrives. */
function monthsBetween(from: Date, to: Date): number {
  const months = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  return to.getDate() < from.getDate() ? months - 1 : months;
}

/** `2025년 3월 22일 토요일`, or the raw value back if it is not a date we can read. */
export function formatWatchedDate(iso: string): string {
  const date = parseLocalDate(iso);
  if (date === null) return iso;
  const weekday = WEEKDAYS[date.getDay()];
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일 ${weekday}요일`;
}

/**
 * How long ago that was, in the coarsest unit that still says something:
 * 오늘, 어제, 닷새 전, 3주 전, 9개월 전, 2년 전. Null when the date cannot be
 * read, so the caller shows nothing rather than a wrong number.
 *
 * Dates in the future are real — a festival ticket logged ahead of time — and
 * read forward rather than as a negative count.
 */
export function formatWatchedDistance(iso: string, today: Date): string | null {
  const date = parseLocalDate(iso);
  if (date === null) return null;

  const days = calendarDaysBetween(date, today);
  if (days === 0) return '오늘';
  if (days === 1) return '어제';
  if (days === 2) return '그저께';
  if (days === -1) return '내일';
  if (days < 0) return `${-days}일 뒤`;

  if (days < 7) return `${days}일 전`;

  // Weeks hold until a whole month has actually gone by. Switching on day
  // count alone would call a 29-day gap "1개월 전" in a month that has not
  // come round yet.
  const months = monthsBetween(date, today);
  if (months < 1) return `${Math.floor(days / 7)}주 전`;
  if (months < 12) return `${months}개월 전`;

  const years = Math.floor(months / 12);
  const remainingMonths = months % 12;
  return remainingMonths === 0 ? `${years}년 전` : `${years}년 ${remainingMonths}개월 전`;
}

/**
 * A stored timestamp said as a day: `2025년 2월 1일`.
 *
 * The black hole list printed `discardedAt` straight out of the document —
 * `2025-02-01T00:00:00.000Z`, timezone suffix and all — in the one place a
 * visitor goes to look at what they let go of. Read in local time, because
 * the day someone remembers is the day they were living in.
 */
export function formatStoredDay(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`;
}
