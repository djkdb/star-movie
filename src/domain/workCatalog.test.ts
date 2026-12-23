import { describe, expect, it } from 'vitest';

import { hangulIndexOf, looseText } from './hangulMatch';
import { GENRES } from './models';
import { parseWorkCatalog } from './workCatalog';
import { WORK_CATALOG_TEXT } from './workCatalogData';

const catalog = parseWorkCatalog(WORK_CATALOG_TEXT);
const titles = (query: string) => catalog.search(query, 6).map(({ title }) => title);

describe('hangulIndexOf', () => {
  it('finds a title by its initials and mid-syllable', () => {
    expect(hangulIndexOf('기생충', 'ㄱㅅㅊ')).toBe(0);
    expect(hangulIndexOf('기생충', '기새')).toBe(0);
    expect(hangulIndexOf('기생충', '생ㅊ')).toBe(1);
    expect(hangulIndexOf('기생충', '기상')).toBe(-1);
    expect(hangulIndexOf('기생충', '')).toBe(-1);
  });

  it('ignores spacing, marks and case', () => {
    expect(looseText('폭싹 속았수다!')).toBe('폭싹속았수다');
    expect(looseText('WALL·E')).toBe('walle');
  });
});

describe('the built-in catalogue', () => {
  it('has five well-formed columns on every line', () => {
    const lines = WORK_CATALOG_TEXT.trim().split('\n');
    expect(lines.length).toBeGreaterThan(500);
    for (const line of lines) {
      const [title, names, director, year, genre, ...rest] = line.split('|');
      expect(rest, line).toEqual([]);
      expect([title, names, director].every((cell) => cell !== undefined && cell.trim() === cell && cell !== ''), line).toBe(true);
      expect(Number(year), line).toBeGreaterThan(1900);
      expect(GENRES as readonly string[], line).toContain(genre);
    }
    expect(new Set(lines.map((line) => line.split('|').filter((_, at) => at === 0 || at === 3).join())).size)
      .toBe(lines.length);
  });

  it('puts the title that starts with what was typed first', () => {
    expect(titles('기생')[0]).toBe('기생충');
    expect(titles('ㅎㅇㅈ')[0]).toBe('헤어질 결심');
    expect(titles('interst')[0]).toBe('인터스텔라');
    expect(titles('시')[0]).toBe('시');
    expect(titles('없는 영화')).toEqual([]);
  });

  it('keeps a name with a slash whole', () => {
    expect(catalog.identify('Face/Off')?.title).toBe('페이스 오프');
  });
});
