import { describe, expect, it } from 'vitest';

import { parseWorkCatalog } from './workCatalog';
import { WORK_CATALOG_TEXT } from './workCatalogData';
import { enrichRow, parseDelimited, parseImportText, readDate } from './workImport';

const catalog = parseWorkCatalog(WORK_CATALOG_TEXT);

describe('reading a list somebody already has', () => {
  it('reads a Letterboxd diary, preferring the day watched over the day logged', () => {
    const { rows, skipped } = parseImportText([
      'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date',
      '2024-03-12,Past Lives,2023,https://boxd.it/a,4.5,,"soft, slow",2024-03-11',
      '2024-04-01,"Good, the Bad and the ""Ugly""",1966,https://boxd.it/b,,,,2024-03-30',
      '',
    ].join('\n'));

    expect(skipped).toBe(0);
    expect(rows).toEqual([
      { title: 'Past Lives', year: 2023, rating: 5, watchedDate: '2024-03-11', rewatchedOn: [] },
      { title: 'Good, the Bad and the "Ugly"', year: 1966, watchedDate: '2024-03-30', rewatchedOn: [] },
    ]);
  });

  it('folds a film logged twice into one star watched again', () => {
    const { rows } = parseImportText([
      'Name,Year,Watched Date',
      'Aftersun,2022,2024-05-02',
      'Aftersun,2022,2023-02-01',
      'Aftersun,2022,2025-01-09',
    ].join('\n'));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      watchedDate: '2023-02-01',
      rewatchedOn: ['2024-05-02', '2025-01-09'],
    });
  });

  it('reads a Korean spreadsheet and brings a ten-point score down to five', () => {
    const { rows } = parseImportText([
      '\uFEFF제목\t감독\t장르\t평점\t관람일\t한줄평\t함께 본 사람',
      '벌새\t김보라\t드라마\t9\t2024. 3. 11.\t오래 남는다\t지은',
      '유전\t아리 에스터\t공포\t6\t24.10.31\t\t',
    ].join('\n'));
    expect(rows).toEqual([
      {
        title: '벌새', director: '김보라', genre: '드라마', rating: 5,
        watchedDate: '2024-03-11', review: '오래 남는다', watchedWith: '지은', rewatchedOn: [],
      },
      {
        title: '유전', director: '아리 에스터', genre: '스릴러', rating: 3,
        watchedDate: '2024-10-31', rewatchedOn: [],
      },
    ]);
  });

  it('reads lines copied out of a notes app', () => {
    const { rows } = parseImportText([
      '1. 기생충 5점 2024-03-11',
      '- 라라랜드 ★★★★☆',
      '이터널 선샤인, 4.5, 2023.2.14',
      '폭싹 속았수다',
      '',
    ].join('\n'));
    expect(rows).toEqual([
      { title: '기생충', rating: 5, watchedDate: '2024-03-11', rewatchedOn: [] },
      { title: '라라랜드', rating: 4, rewatchedOn: [] },
      { title: '이터널 선샤인', rating: 5, watchedDate: '2023-02-14', rewatchedOn: [] },
      { title: '폭싹 속았수다', rewatchedOn: [] },
    ]);
  });

  it('leaves numbers that belong to a title alone', () => {
    const titles = ['대부 2', '1987', '500일의 썸머', '2001 스페이스 오디세이', '블레이드 러너 2049', '7번방의 선물', '토이 스토리 3'];
    const { rows } = parseImportText(titles.join('\n'));
    expect(rows.map(({ title }) => title)).toEqual(titles);
    expect(rows.every(({ rating, watchedDate }) => rating === undefined && watchedDate === undefined)).toBe(true);
  });

  it('refuses dates that are not on a calendar', () => {
    expect(readDate('2024-02-30')).toBeNull();
    expect(readDate('2024년 2월 29일')).toBe('2024-02-29');
    expect(readDate('어제')).toBeNull();
  });

  it('keeps line breaks inside quotes', () => {
    expect(parseDelimited('a,"b\nc",d', ',')).toEqual([['a', 'b\nc', 'd']]);
  });

  it('fills in a well-known film from its English title, telling namesakes apart by year', () => {
    expect(enrichRow({ title: 'Parasite', year: 2019, rewatchedOn: [] }, catalog))
      .toMatchObject({ title: '기생충', director: '봉준호', genre: '드라마' });
    expect(enrichRow({ title: '괴물', year: 2023, rewatchedOn: [] }, catalog).director).toBe('고레에다 히로카즈');
    expect(enrichRow({ title: '괴물', year: 2006, rewatchedOn: [] }, catalog).director).toBe('봉준호');
    // Without a year there is no telling, so nothing is made up.
    expect(enrichRow({ title: '괴물', rewatchedOn: [] }, catalog).director).toBeUndefined();
  });
});
