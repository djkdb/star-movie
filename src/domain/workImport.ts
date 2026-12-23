import { looseText } from './hangulMatch';
import { GENRES, type Genre, type Rating } from './models';
import type { WorkCatalog } from './workCatalog';

/** The most works one list may bring; past this it is a database, not a list. */
export const IMPORT_LIMIT = 1000;

/** One film read out of somebody's list, before anything is filled in for it. */
export interface ImportRow {
  title: string;
  year?: number;
  rating?: Rating;
  watchedDate?: string;
  director?: string;
  genre?: Genre;
  review?: string;
  watchedWith?: string;
  /** Other days the same film appears on, oldest first. */
  rewatchedOn: string[];
}

export interface ImportedList {
  rows: ImportRow[];
  /** Lines that had no title to read. */
  skipped: number;
}

type Column = 'title' | 'year' | 'rating' | 'date' | 'director' | 'genre' | 'review' | 'with';

/**
 * What the columns are called in the lists people actually have: Letterboxd's
 * exports, IMDb's, and spreadsheets kept by hand in Korean. Earlier names win,
 * so a diary's `Watched Date` beats the `Date` the entry was typed on.
 */
const COLUMN_NAMES: Readonly<Record<Column, readonly string[]>> = {
  title: ['제목', '작품', '작품명', '영화', '영화명', '영화제목', 'title', 'name', 'movie', 'film'],
  year: ['year', '연도', '개봉연도', '제작연도'],
  rating: ['yourrating', 'rating', '별점', '평점', '점수', '내별점'],
  date: [
    'watcheddate', '감상일', '본날', '관람일', '시청일', '본날짜', '날짜', 'datewatched', 'daterated', 'date',
  ],
  director: ['director', 'directors', '감독', '연출'],
  genre: ['genre', 'genres', '장르'],
  review: ['review', '감상평', '감상', '한줄평', '메모', '후기', '코멘트', 'comment', 'notes'],
  with: ['함께본사람', '함께', '같이본사람', '동행', 'with'],
};

const GENRE_WORDS: readonly (readonly [RegExp, Genre])[] = [
  [/애니|animation|anime/i, '애니'],
  [/sf|sci|공상/i, 'SF'],
  [/로맨|멜로|romance/i, '로맨스'],
  [/스릴|공포|호러|미스터리|범죄|thriller|horror|mystery|crime/i, '스릴러'],
  [/코미|comedy/i, '코미디'],
  [/액션|모험|action|adventure/i, '액션'],
  [/드라마|drama/i, '드라마'],
];

/** Splits delimited text the way spreadsheets write it, quotes included. */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at]!;
    if (quoted) {
      if (char === '"' && text[at + 1] === '"') {
        cell += '"';
        at += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') cell += char;
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((cells) => cells.some((value) => value.trim() !== ''));
}

function clean(value: string | undefined): string {
  return (value ?? '').trim().normalize('NFC');
}

/** `2024-03-11`, `2024. 3. 11.`, `24.3.11`, `2024년 3월 11일`, `20240311`. */
export function readDate(value: string): string | null {
  const text = clean(value);
  const match = /(?:^|\D)(\d{4}|\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})(?!\d)/.exec(text)
    ?? /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (match === null) return null;
  const year = match[1]!.length === 2 ? 2000 + Number(match[1]) : Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1900 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function toRating(score: number): Rating | undefined {
  if (!Number.isFinite(score) || score <= 0) return undefined;
  return Math.min(5, Math.max(1, Math.round(score))) as Rating;
}

function readScore(value: string): number | null {
  const text = clean(value);
  const full = (text.match(/[★⭐]/gu) ?? []).length;
  if (full > 0) return full + (/[½⯨]/u.test(text) ? 0.5 : 0);
  const match = /^(\d+(?:\.\d+)?)\s*(?:점|\/\s*(\d+))?$/.exec(text);
  if (match === null) return null;
  const score = Number(match[1]);
  return match[2] === undefined ? score : (score / Number(match[2])) * 5;
}

function readGenre(value: string): Genre | undefined {
  const text = clean(value);
  if ((GENRES as readonly string[]).includes(text)) return text as Genre;
  return GENRE_WORDS.find(([pattern]) => pattern.test(text))?.[1];
}

function readHeader(cells: readonly string[]): Partial<Record<Column, number>> | null {
  const names = cells.map((cell) => looseText(cell.replace(/^\uFEFF/, '')));
  const columns: Partial<Record<Column, number>> = {};
  for (const column of Object.keys(COLUMN_NAMES) as Column[]) {
    for (const name of COLUMN_NAMES[column]) {
      const at = names.indexOf(name);
      if (at !== -1) {
        columns[column] = at;
        break;
      }
    }
  }
  return columns.title === undefined ? null : columns;
}

function fromTable(
  rows: readonly (readonly string[])[],
  columns: Partial<Record<Column, number>>,
): (ImportRow | null)[] {
  const cell = (row: readonly string[], column: Column) => (
    columns[column] === undefined ? '' : clean(row[columns[column]!])
  );
  const scores = rows.map((row) => readScore(cell(row, 'rating')));
  // Nothing in a list says "out of ten"; a score above five does.
  const scale = scores.some((score) => score !== null && score > 5) ? 0.5 : 1;
  return rows.map((row, index) => {
    const title = cell(row, 'title');
    if (title === '') return null;
    const score = scores[index] ?? null;
    const rating = score === null ? undefined : toRating(score * scale);
    const watchedDate = readDate(cell(row, 'date'));
    const genre = readGenre(cell(row, 'genre'));
    const year = Number(cell(row, 'year'));
    const director = cell(row, 'director');
    const review = cell(row, 'review');
    const watchedWith = cell(row, 'with');
    return {
      title,
      rewatchedOn: [],
      ...(year > 1880 ? { year } : {}),
      ...(rating === undefined ? {} : { rating }),
      ...(watchedDate === null ? {} : { watchedDate }),
      ...(genre === undefined ? {} : { genre }),
      ...(director === '' ? {} : { director }),
      ...(review === '' ? {} : { review }),
      ...(watchedWith === '' ? {} : { watchedWith }),
    };
  });
}

/** A line somebody typed: a title, with perhaps a date and a score beside it. */
function fromLine(line: string): ImportRow | null {
  let text = clean(line).replace(/^(?:[-*•·]|\d{1,3}[.)])\s+/, '');
  let watchedDate: string | null = null;
  const dated = /\(?((?:\d{4}|\d{2})\s*[-./년]\s*\d{1,2}\s*[-./월]\s*\d{1,2}\s*[일.]?)\)?/.exec(text);
  if (dated !== null) {
    watchedDate = readDate(dated[1]!);
    if (watchedDate !== null) text = text.replace(dated[0], ' ');
  }
  let rating: Rating | undefined;
  const starred = /[★⭐☆½]+/u.exec(text);
  const scored = /(?:^|[\s,|/\t(])([0-5](?:\.\d)?)\s*(?:점|\/\s*5)\)?|[\s,|\t]+([0-5](?:\.5|\.0)?)\s*[,|\t]*\s*$/.exec(text);
  if (starred !== null) {
    rating = toRating(readScore(starred[0]) ?? 0);
    text = text.replace(starred[0], ' ');
  } else if (scored !== null && scored.index > 0) {
    const written = scored[1] ?? scored[2]!;
    // `대부 2` ends in a number that is part of its name; `대부 2, 5` does not.
    const isScore = scored[1] !== undefined || /[,|\t.]/.test(scored[0]);
    if (isScore) {
      rating = toRating(Number(written));
      text = text.replace(scored[0], ' ');
    }
  }
  const title = clean(text.replace(/[\s,|\t/·-]+$/u, '').replace(/^[\s,|\t/·-]+/u, '').replace(/\s{2,}/g, ' '));
  if (title === '') return null;
  return {
    title,
    rewatchedOn: [],
    ...(rating === undefined ? {} : { rating }),
    ...(watchedDate === null ? {} : { watchedDate }),
  };
}

/** The same film twice is one star watched twice. */
function foldRepeats(rows: readonly ImportRow[]): ImportRow[] {
  const byTitle = new Map<string, ImportRow>();
  for (const row of rows) {
    const key = `${looseText(row.title)}::${row.year ?? ''}`;
    const first = byTitle.get(key);
    if (first === undefined) {
      byTitle.set(key, { ...row, rewatchedOn: [...row.rewatchedOn] });
      continue;
    }
    const days = [first.watchedDate, row.watchedDate, ...first.rewatchedOn]
      .filter((day): day is string => day !== undefined);
    const [earliest, ...later] = [...new Set(days)].sort();
    if (earliest !== undefined) first.watchedDate = earliest;
    first.rewatchedOn = later;
    first.rating ??= row.rating;
    first.review ??= row.review;
  }
  return [...byTitle.values()];
}

/**
 * Reads a list of films out of whatever somebody has: a Letterboxd or IMDb
 * export, a spreadsheet saved as CSV, or lines copied from a notes app.
 */
export function parseImportText(text: string): ImportedList {
  const body = text.replace(/^\uFEFF/, '');
  const firstLine = body.split('\n').find((line) => line.trim() !== '') ?? '';
  const delimiter = firstLine.includes('\t') ? '\t' : firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';
  const columns = readHeader(parseDelimited(firstLine, delimiter)[0] ?? []);

  const read = columns !== null && (firstLine.includes(delimiter) || body.includes('\n'))
    ? fromTable(parseDelimited(body, delimiter).slice(1), columns)
    : body.split('\n').filter((line) => line.trim() !== '').map(fromLine);
  const rows = read.filter((row): row is ImportRow => row !== null);
  return { rows: foldRepeats(rows).slice(0, IMPORT_LIMIT), skipped: read.length - rows.length };
}

/** Fills in what a well-known film is already known by. */
export function enrichRow(row: ImportRow, catalog: WorkCatalog): ImportRow {
  const known = catalog.identify(row.title, row.year);
  if (known === null) return row;
  return {
    ...row,
    title: known.title,
    genre: row.genre ?? known.genre,
    director: row.director ?? known.director,
  };
}
