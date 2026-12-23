import { useMemo, type CSSProperties } from 'react';
import { useStore } from 'zustand';

import { selectMemoryOfTheDay } from '../domain/memoryLane';
import type { Genre, Star } from '../domain/models';
import { formatWatchedDate } from '../domain/watchedDateText';
import { GENRE_STAR_HUES } from '../scene/starVisualModel';
import {
  groupArchive,
  selectWatchedYears,
  UNRECORDED_KEY,
  type ArchiveIndex,
} from '../store/archiveIndex';
import type { ArchiveStoreApi } from '../store/archiveStore';

interface LookBackProps {
  store: ArchiveStoreApi;
}

/** One record handed back each day, on an anniversary whenever there is one. */
export function MemoryOfTheDay({ store }: LookBackProps) {
  const stars = useStore(store, (state) => state.persisted.stars);
  const memory = useMemo(() => selectMemoryOfTheDay(stars, new Date()), [stars]);
  if (memory === null) return null;
  const { star, occasion } = memory;
  const words = star.review.trim();
  return (
    <button
      className="memory-card"
      onClick={() => store.getState().commands.requestCameraFocus({ type: 'star', starId: star.id })}
      style={{ '--hue': GENRE_STAR_HUES[star.genre] } as CSSProperties}
      type="button"
    >
      <span className="memory-occasion">{occasion}</span>
      {words.length > 0 && <q className="memory-words">{words}</q>}
      <span className="memory-source">
        <b>{star.title}</b>
        <span>
          {formatWatchedDate(star.watchedDate)}
          {star.watchedWith !== undefined && ` · ${star.watchedWith}`}
        </span>
      </span>
    </button>
  );
}

function leadingGenre(works: readonly Star[]): Genre {
  const counts = new Map<Genre, number>();
  for (const { genre } of works) counts.set(genre, (counts.get(genre) ?? 0) + 1);
  return [...counts.entries()].sort((left, right) => right[1] - left[1])[0]![0];
}

/** Twelve months a row, a year each: when you were watching, and what. */
export function WatchCalendar({ store }: LookBackProps) {
  const stars = useStore(store, (state) => state.persisted.stars);
  const years = useMemo(() => selectWatchedYears(stars), [stars]);
  if (years.length === 0) return null;
  const busiest = Math.max(...years.flatMap(({ months }) => months.map(({ works }) => works.length)));

  return (
    <section aria-labelledby="watch-calendar-heading" className="watch-calendar">
      <div className="section-heading">
        <h3 id="watch-calendar-heading">밤의 달력</h3>
        <span>많이 본 달일수록 크게</span>
      </div>
      <div className="watch-calendar-grid">
        <div aria-hidden="true" className="watch-calendar-row is-header">
          <span />
          {Array.from({ length: 12 }, (_, index) => <span key={index}>{index + 1}</span>)}
        </div>
        {years.map(({ year, total, months }) => (
          <div aria-label={`${year}년 ${total}편`} className="watch-calendar-row" key={year} role="group">
            <span className="watch-calendar-year">{year}</span>
            {months.map(({ key, month, works }) => (works.length === 0 ? (
              <span aria-hidden="true" className="watch-month is-empty" key={key} />
            ) : (
              <button
                aria-label={`${year}년 ${month}월 ${works.length}편 보기`}
                className="watch-month"
                key={key}
                onClick={() => store.getState().commands.showArchive(
                  { shelf: 'stars', index: 'date', jumpTo: key },
                  { open: true },
                )}
                style={{
                  '--hue': GENRE_STAR_HUES[leadingGenre(works)],
                  '--size': 0.34 + 0.66 * Math.sqrt(works.length / busiest),
                } as CSSProperties}
                type="button"
              />
            )))}
          </div>
        ))}
      </div>
    </section>
  );
}

const COMPANIONS: readonly { index: ArchiveIndex; title: string }[] = [
  { index: 'director', title: '자주 만난 감독' },
  { index: 'companion', title: '함께한 사람' },
  { index: 'emotion', title: '남은 감정' },
];
const NAMES_SHOWN = 3;

/** Who and what keeps turning up. Each list opens the archive in that order. */
export function RecurringNames({ store }: LookBackProps) {
  const stars = useStore(store, (state) => state.persisted.stars);
  const lists = useMemo(
    () => COMPANIONS.flatMap(({ index, title }) => {
      const names = groupArchive(stars, index)
        .filter(({ key }) => key !== UNRECORDED_KEY)
        .slice(0, NAMES_SHOWN);
      return names.length === 0 ? [] : [{ index, title, names }];
    }),
    [stars],
  );
  if (lists.length === 0) return null;
  return (
    <section aria-label="자주 만난 이름" className="recurring-names">
      {lists.map(({ index, title, names }) => (
        <div key={index}>
          <h3>{title}</h3>
          <ol>
            {names.map(({ key, title: name, works }) => (
              <li key={key}>
                <button
                  onClick={() => store.getState().commands.showArchive(
                    { shelf: 'stars', index, jumpTo: key },
                    { open: true },
                  )}
                  type="button"
                >
                  <span>{name}</span>
                  <em>{works.length}편</em>
                </button>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </section>
  );
}
