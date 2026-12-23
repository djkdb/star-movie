import { useId, useMemo } from 'react';
import { useStore } from 'zustand';

import { GENRES, type Genre } from '../domain/models';
import type { ArchiveStoreApi } from '../store/archiveStore';
import { GenreDot } from './WorkMetadata';

export interface GenreFilterProps {
  store: ArchiveStoreApi;
  /** One scrolling row without a title, for the top of a list. */
  compact?: boolean;
}

export function GenreFilter({ store, compact = false }: GenreFilterProps) {
  const headingId = useId();
  const selectedGenres = useStore(store, (state) => state.runtime.selectedGenres);
  const stars = useStore(store, (state) => state.persisted.stars);
  const counts = useMemo(() => {
    const tally = new Map<Genre, number>();
    for (const { genre } of stars) tally.set(genre, (tally.get(genre) ?? 0) + 1);
    return tally;
  }, [stars]);

  return (
    <section
      aria-labelledby={headingId}
      className={compact ? 'genre-filter is-compact' : 'genre-filter'}
    >
      <h3 className="visually-hidden" id={headingId}>장르 필터</h3>
      <div className="filter-options" aria-label="장르 선택">
        {GENRES.map((genre) => {
          const selected = selectedGenres.has(genre);
          return (
            <button
              aria-label={genre}
              className={`filter-chip${selected ? ' is-selected' : ''}`}
              key={genre}
              type="button"
              aria-pressed={selected}
              onClick={() => store.getState().commands.toggleSelectedGenre(genre)}
            >
              <GenreDot genre={genre} />
              <span>{genre}</span>
              <span aria-hidden="true" className="filter-count">{counts.get(genre) ?? 0}</span>
            </button>
          );
        })}
      </div>
      {/* The row's own pressed states say as much; a second live region would
          have every change read out twice. */}
      {!compact && (
        <p className="filter-status" aria-live="polite">
          {selectedGenres.size === 0
            ? '모든 장르 표시'
            : `${selectedGenres.size}개 장르 선택됨`}
        </p>
      )}
    </section>
  );
}
