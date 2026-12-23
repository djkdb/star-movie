import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useStore } from 'zustand';

import { looseText } from '../domain/hangulMatch';
import { todayLocalDate } from '../domain/memoryLane';
import { GENRES, type Genre } from '../domain/models';
import { loadWorkCatalog, type WorkCatalog } from '../domain/workCatalog';
import { enrichRow, parseImportText, type ImportRow } from '../domain/workImport';
import { GENRE_STAR_HUES } from '../scene/starVisualModel';
import type { ArchiveStoreApi, ImportedWork } from '../store/archiveStore';
import { ChevronIcon } from './icons';
import { keepStorage, remindToBackUp } from './safekeeping';

/** A list with no scores still needs some; the middle says the least. */
const UNRATED = 3;
const PREVIEW_ROWS = 60;

const EXAMPLE = `기생충 5점 2024-03-11
라라랜드 ★★★★
폭싹 속았수다`;

export interface BulkImportProps {
  store: ArchiveStoreApi;
  onDone(): void;
}

function plural(rows: readonly ImportRow[], missing: (row: ImportRow) => boolean): number {
  return rows.filter(missing).length;
}

/**
 * Everyone who would love an archive of films already has a list of them
 * somewhere. Retyping three hundred is not a thing people do, so this takes
 * the list as it is — an export file, or lines pasted from a notes app — shows
 * how it was read, and only then puts it in the sky.
 */
export function BulkImport({ store, onDone }: BulkImportProps) {
  const stars = useStore(store, (state) => state.persisted.stars);
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<WorkCatalog | null>(null);
  const [fallbackGenre, setFallbackGenre] = useState<Genre>('기타');
  const [fallbackDate, setFallbackDate] = useState(() => todayLocalDate(new Date()));
  const [genres, setGenres] = useState<ReadonlyMap<string, Genre>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    let current = true;
    void loadWorkCatalog().then((loaded) => { if (current) setCatalog(loaded); }).catch(() => undefined);
    return () => { current = false; };
  }, []);

  const { fresh, known, skipped } = useMemo(() => {
    if (text.trim() === '') return { fresh: [], known: 0, skipped: 0 };
    const list = parseImportText(text);
    const rows = catalog === null ? list.rows : list.rows.map((row) => enrichRow(row, catalog));
    const here = new Set(stars.map((star) => looseText(star.title)));
    const unseen = rows.filter((row) => !here.has(looseText(row.title)));
    return { fresh: unseen, known: rows.length - unseen.length, skipped: list.skipped };
  }, [catalog, stars, text]);

  const genreOf = (row: ImportRow): Genre => genres.get(row.title) ?? row.genre ?? fallbackGenre;
  const undated = plural(fresh, (row) => row.watchedDate === undefined);
  const unrated = plural(fresh, (row) => row.rating === undefined);
  const unsorted = plural(fresh, (row) => row.genre === undefined);

  const readFile = async (file: File) => {
    setError(null);
    try {
      setText(await file.text());
      setFileName(file.name);
    } catch {
      setError('파일을 읽지 못했어요.');
    }
  };

  const submit = () => {
    const works = fresh.map((row): ImportedWork => ({
      title: row.title.slice(0, 200),
      genre: genreOf(row),
      rating: row.rating ?? UNRATED,
      review: (row.review ?? '').slice(0, 100),
      watchedDate: row.watchedDate ?? fallbackDate,
      director: (row.director ?? '').slice(0, 200),
      ...(row.watchedWith === undefined ? {} : { watchedWith: row.watchedWith.slice(0, 100) }),
      rewatchedOn: row.rewatchedOn,
    }));
    const { commands } = store.getState();
    const result = commands.addWorks(works);
    if (!result.ok) {
      setError('담지 못했어요. 목록을 다시 확인해 주세요.');
      return;
    }
    keepStorage();
    onDone();
    commands.requestPanelClose();
    commands.pushGentleToast(
      `별 ${works.length}개가 떠올랐어요`,
      '그동안 본 이야기들이 한꺼번에 하늘에 자리를 잡았어요.',
      { label: '아카이브에서 보기', type: 'open-panel', panelId: 'list' },
    );
    remindToBackUp(store);
  };

  return (
    <section aria-labelledby="bulk-heading" className="bulk-import">
      <button className="bulk-back" onClick={onDone} type="button">
        <ChevronIcon direction="left" size={14} />
        한 편씩 기록하기
      </button>
      <h2 className="panel-title" id="bulk-heading" ref={headingRef} tabIndex={-1}>한꺼번에 담기</h2>
      <p className="bulk-intro">
        메모장에 적어 둔 목록을 붙여 넣거나, Letterboxd에서 내보낸 파일이나 엑셀을 CSV로 저장한
        파일을 고르세요. 날짜와 별점은 있으면 읽고, 없으면 비워 둬도 돼요.
      </p>

      <div className="form-field">
        <label htmlFor="bulk-text">작품 목록</label>
        <textarea
          id="bulk-text"
          onChange={(event) => {
            setText(event.target.value);
            setFileName(null);
          }}
          placeholder={EXAMPLE}
          rows={fresh.length > 0 ? 3 : 6}
          value={text}
        />
      </div>
      <div className="bulk-source">
        <button className="secondary-action" onClick={() => fileRef.current?.click()} type="button">
          파일 고르기
        </button>
        {fileName !== null && <span>{fileName}</span>}
        <input
          accept=".csv,.tsv,.txt,text/csv,text/plain"
          aria-label="작품 목록 파일"
          className="visually-hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file !== undefined) void readFile(file);
          }}
          ref={fileRef}
          tabIndex={-1}
          type="file"
        />
      </div>
      {error !== null && <p className="field-error" role="alert">{error}</p>}

      {text.trim() !== '' && (
        <div className="bulk-reading">
          <p aria-live="polite" className="bulk-count">
            <b>{fresh.length}편</b>을 읽었어요
            {known > 0 && <span>이미 있는 {known}편은 건너뛰어요</span>}
            {skipped > 0 && <span>제목이 없는 {skipped}줄은 뺐어요</span>}
          </p>

          {(unsorted > 0 || undated > 0) && (
            <div className="bulk-fallbacks">
              {unsorted > 0 && (
                <div className="form-field">
                  <label htmlFor="bulk-genre">장르를 모르는 {unsorted}편</label>
                  <select
                    id="bulk-genre"
                    onChange={(event) => setFallbackGenre(event.target.value as Genre)}
                    value={fallbackGenre}
                  >
                    {GENRES.map((genre) => <option key={genre}>{genre}</option>)}
                  </select>
                </div>
              )}
              {undated > 0 && (
                <div className="form-field">
                  <label htmlFor="bulk-date">본 날이 없는 {undated}편</label>
                  <input
                    id="bulk-date"
                    onChange={(event) => {
                      if (event.target.value !== '') setFallbackDate(event.target.value);
                    }}
                    type="date"
                    value={fallbackDate}
                  />
                </div>
              )}
            </div>
          )}
          {unrated > 0 && (
            <p className="field-note">별점이 없는 {unrated}편은 {UNRATED}점으로 담고, 나중에 고칠 수 있어요.</p>
          )}

          <ul className="bulk-rows">
            {fresh.slice(0, PREVIEW_ROWS).map((row) => (
              <li key={`${row.title}-${row.year ?? ''}`} style={{ '--hue': GENRE_STAR_HUES[genreOf(row)] } as CSSProperties}>
                <i aria-hidden="true" />
                <div>
                  <b>{row.title}</b>
                  <span>
                    {[row.director, row.watchedDate, row.rating === undefined ? null : `${row.rating}점`]
                      .filter((note) => note !== null && note !== undefined)
                      .join(' · ')}
                  </span>
                </div>
                <select
                  aria-label={`${row.title} 장르`}
                  onChange={(event) => setGenres((current) =>
                    new Map(current).set(row.title, event.target.value as Genre))}
                  value={genreOf(row)}
                >
                  {GENRES.map((genre) => <option key={genre}>{genre}</option>)}
                </select>
              </li>
            ))}
          </ul>
          {fresh.length > PREVIEW_ROWS && (
            <p className="field-note">아래로 {fresh.length - PREVIEW_ROWS}편이 더 있어요. 모두 함께 담겨요.</p>
          )}
        </div>
      )}

      <div className="form-submit-bar">
        <button className="primary-action" disabled={fresh.length === 0} onClick={submit} type="button">
          {fresh.length === 0 ? '별로 띄우기' : `${fresh.length}편 별로 띄우기`}
        </button>
      </div>
    </section>
  );
}
