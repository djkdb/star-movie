import { describe, expect, it } from 'vitest';

import {
  formatStoredDay,
  formatWatchedDate,
  formatWatchedDistance,
} from './watchedDateText';

const TODAY = new Date(2026, 11, 1); // 2026-12-01, a Tuesday.

describe('formatWatchedDate', () => {
  it('says the date with its weekday', () => {
    expect(formatWatchedDate('2025-03-22')).toBe('2025년 3월 22일 토요일');
    expect(formatWatchedDate('2026-12-01')).toBe('2026년 12월 1일 화요일');
  });

  it('hands back anything it cannot read, rather than inventing a date', () => {
    expect(formatWatchedDate('2025-02-30')).toBe('2025-02-30');
    expect(formatWatchedDate('어제')).toBe('어제');
    expect(formatWatchedDate('')).toBe('');
  });
});

describe('formatWatchedDistance', () => {
  it('names the recent days instead of counting them', () => {
    expect(formatWatchedDistance('2026-12-01', TODAY)).toBe('오늘');
    expect(formatWatchedDistance('2026-11-30', TODAY)).toBe('어제');
    expect(formatWatchedDistance('2026-11-29', TODAY)).toBe('그저께');
  });

  it('steps up to the coarsest unit that still says something', () => {
    expect(formatWatchedDistance('2026-11-26', TODAY)).toBe('5일 전');
    expect(formatWatchedDistance('2026-11-20', TODAY)).toBe('1주 전');
    expect(formatWatchedDistance('2026-11-05', TODAY)).toBe('3주 전');
    expect(formatWatchedDistance('2026-10-20', TODAY)).toBe('1개월 전');
    expect(formatWatchedDistance('2026-03-22', TODAY)).toBe('8개월 전');
  });

  it('counts a month only once its day comes round', () => {
    // 11-02 has not yet been a full month on 12-01, so it is still weeks.
    expect(formatWatchedDistance('2026-11-02', TODAY)).toBe('4주 전');
    expect(formatWatchedDistance('2026-11-01', TODAY)).toBe('1개월 전');
  });

  it('adds the leftover months to a year so a date does not sit at "1년 전" for ages', () => {
    expect(formatWatchedDistance('2025-12-01', TODAY)).toBe('1년 전');
    expect(formatWatchedDistance('2025-03-22', TODAY)).toBe('1년 8개월 전');
    expect(formatWatchedDistance('2020-01-01', TODAY)).toBe('6년 11개월 전');
  });

  it('reads a date in the future forward rather than as a negative count', () => {
    expect(formatWatchedDistance('2026-12-02', TODAY)).toBe('내일');
    expect(formatWatchedDistance('2026-12-20', TODAY)).toBe('19일 뒤');
  });

  it('says nothing at all when the date cannot be read', () => {
    expect(formatWatchedDistance('2025-02-30', TODAY)).toBeNull();
    expect(formatWatchedDistance('', TODAY)).toBeNull();
  });
});

describe('formatStoredDay', () => {
  it('says a stored timestamp as the day it was', () => {
    expect(formatStoredDay(new Date(2025, 1, 1, 9).toISOString())).toBe('2025년 2월 1일');
  });

  it('hands back anything that is not a timestamp', () => {
    expect(formatStoredDay('언젠가')).toBe('언젠가');
  });
});
