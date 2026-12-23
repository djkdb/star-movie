import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useStore } from 'zustand';

import { isKnownDirector } from '../domain/director';
import type { Star } from '../domain/models';
import { posterUrl } from '../services/tmdbClient';
import { GENRE_STAR_HUES } from '../scene/starVisualModel';
import {
  ARCHIVE_INDEX_LABELS,
  ARCHIVE_INDEXES,
  groupArchive,
  matchesSearch,
  type ArchiveIndex,
} from '../store/archiveIndex';
import type { ArchiveStoreApi } from '../store/archiveStore';
import {
  EMPTY_SKY_MESSAGE,
  NO_SEARCH_MATCH_MESSAGE,
} from '../store/selectors';
import { EmptyState } from './EmptyState';
import { GenreFilter } from './GenreFilter';
import { SearchIcon } from './icons';
import { GenreBadge, RatingDisplay } from './WorkMetadata';

export interface ListViewProps {
  store: ArchiveStoreApi;
}

/**
 * How many rows show before the list asks. An archive of forty-odd works
 * rendered every row at once, which made the panel six screens tall.
 */
const PAGE_SIZE = 12;

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

function dayParts(watchedDate: string): { day: number; weekday: string } {
  const [year, month, day] = watchedDate.split('-').map(Number) as [number, number, number];
  return { day, weekday: WEEKDAYS[new Date(year, month - 1, day).getDay()]! };
}

function shortDate(watchedDate: string): string {
  return `${watchedDate.slice(0, 4)}. ${Number(watchedDate.slice(5, 7))}. ${Number(watchedDate.slice(8, 10))}.`;
}

interface RowProps {
  work: Star;
  index: ArchiveIndex;
  order: number;
  onOpen(): void;
}

function WorkRow({ work, index, order, onOpen }: RowProps) {
  const { day, weekday } = dayParts(work.watchedDate);
  const poster = posterUrl(work.posterPath, 'w92');
  const byDate = index === 'date';
  // Under a heading that already says who or what, saying it again is noise.
  const notes = [
    index === 'director' || !isKnownDirector(work.director) ? null : work.director,
    byDate ? null : shortDate(work.watchedDate),
    byDate && work.watchedWith !== undefined ? work.watchedWith : null,
  ].filter((note): note is string => note !== null);
  return (
    <li
      className="stagger-in work-row"
      style={{
        '--stagger-i': Math.min(order, 12),
        '--hue': GENRE_STAR_HUES[work.genre],
        '--rating': work.rating,
      } as CSSProperties}
    >
      <button onClick={onOpen} type="button">
        {byDate && (
          <time className="work-row-day" dateTime={work.watchedDate}>
            <b>{day}</b>
            <span>{weekday}</span>
          </time>
        )}
        {/* On the line of days, each night is its star: genre for the colour,
            rating for the size. */}
        <span aria-hidden="true" className="work-row-star"><i /></span>
        <span className="work-row-text">
          <span className="work-title">{work.title}</span>
          <span className="work-row-notes">
            <GenreBadge genre={work.genre} />
            {notes.map((note) => <span key={note}>{note}</span>)}
          </span>
        </span>
        {poster !== null && (
          <img alt="" className="work-row-poster" loading="lazy" src={poster} />
        )}
        <RatingDisplay rating={work.rating} />
      </button>
    </li>
  );
}

export function ListView({ store }: ListViewProps) {
  const stars = useStore(store, (state) => state.persisted.stars);
  const selectedGenres = useStore(store, (state) => state.runtime.selectedGenres);
  const { index, jumpTo } = useStore(store, (state) => state.runtime.archiveView);
  const [searchQuery, setSearchQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const groupRefs = useRef(new Map<string, HTMLElement>());
  const sentinelRef = useRef<HTMLSpanElement>(null);
  const [pinned, setPinned] = useState(false);

  // The tools only need a backing once rows are passing underneath them;
  // drawn all the time it cut a band across the glass.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (sentinel === null || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setPinned(entry !== undefined && !entry.isIntersecting && entry.boundingClientRect.width > 0),
      { root: sentinel.closest('.shell-panel') },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  const works = useMemo(
    () => stars.filter((star) =>
      (selectedGenres.size === 0 || selectedGenres.has(star.genre)) && matchesSearch(star, searchQuery)),
    [searchQuery, selectedGenres, stars],
  );
  const groups = useMemo(() => groupArchive(works, index), [index, works]);

  // A new search is a new list, so it starts from the top again rather than
  // inheriting however far the previous one had been expanded.
  useEffect(() => {
    setLimit(PAGE_SIZE);
  }, [searchQuery, index, selectedGenres]);

  // Asked for one shelf in particular — a month tapped on the calendar, a name
  // on the overview — so open the list that far and bring it to the top.
  useEffect(() => {
    if (jumpTo === null) return;
    let through = 0;
    for (const group of groups) {
      through += group.works.length;
      if (group.key === jumpTo) break;
    }
    setSearchQuery('');
    setLimit((current) => Math.max(current, Math.ceil(through / PAGE_SIZE) * PAGE_SIZE));
    const frame = window.requestAnimationFrame(() => {
      groupRefs.current.get(jumpTo)?.scrollIntoView?.({ block: 'start' });
      store.getState().commands.showArchive({ jumpTo: null });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [groups, jumpTo, store]);

  let left = limit;
  const shownGroups = groups.flatMap((group) => {
    if (left <= 0) return [];
    const shown = group.works.slice(0, left);
    left -= shown.length;
    return [{ ...group, shown }];
  });
  const hiddenCount = Math.max(0, works.length - limit);
  const isFiltering = searchQuery.trim().length > 0 || selectedGenres.size > 0;
  let order = 0;
  let lastYear = '';

  return (
    <section aria-labelledby="active-work-heading" className="list-view" data-index={index}>
      {/* Pinned: scrolling a long list used to carry the search box away with
          it, so the control that makes it usable was only at the top. */}
      <span aria-hidden="true" className="list-sentinel" ref={sentinelRef} />
      <div className="list-tools" data-pinned={pinned}>
        <label className="search-field">
          <SearchIcon size={17} />
          <span className="visually-hidden">검색</span>
          <input
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="제목, 감독, 함께 본 사람"
            type="search"
            value={searchQuery}
          />
        </label>
        <div aria-label="정리 순서" className="index-chips" role="radiogroup">
          {ARCHIVE_INDEXES.map((option) => (
            <label className={option === index ? 'is-selected' : undefined} key={option}>
              <input
                checked={option === index}
                className="visually-hidden"
                name="archive-index"
                onChange={() => store.getState().commands.showArchive({ index: option })}
                type="radio"
                value={option}
              />
              {ARCHIVE_INDEX_LABELS[option]}
            </label>
          ))}
        </div>
      </div>
      <GenreFilter compact store={store} />
      <h3 className="visually-hidden" id="active-work-heading">하늘의 별 ({works.length})</h3>

      {works.length === 0 ? (
        <EmptyState
          hint={isFiltering
            ? '제목이나 감독, 함께 본 사람, 적어 둔 말로 찾을 수 있어요.'
            : '첫 작품을 기록하면 여기에 별이 하나 떠요.'}
          role="status"
          title={isFiltering ? NO_SEARCH_MATCH_MESSAGE : EMPTY_SKY_MESSAGE}
          variant="archive"
        />
      ) : shownGroups.map((group) => {
        const year = index === 'date' ? group.key.slice(0, 4) : '';
        const opensYear = year !== lastYear;
        lastYear = year;
        return (
          <div
            className="work-group"
            key={group.key}
            ref={(element) => {
              if (element === null) groupRefs.current.delete(group.key);
              else groupRefs.current.set(group.key, element);
            }}
          >
            {opensYear && <p className="work-group-year">{year}</p>}
            <h4>
              {group.title}
              <span>{group.works.length}편</span>
            </h4>
            <ul className="work-list">
              {group.shown.map((work) => (
                <WorkRow
                  index={index}
                  key={work.id}
                  onOpen={() => store.getState().commands.openStar(work.id)}
                  order={order++}
                  work={work}
                />
              ))}
            </ul>
          </div>
        );
      })}
      {hiddenCount > 0 && (
        <button
          className="section-more"
          onClick={() => setLimit((current) => current + PAGE_SIZE)}
          type="button"
        >
          {hiddenCount}편 더 보기
        </button>
      )}
    </section>
  );
}
