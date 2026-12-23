import { useMemo, useState, type CSSProperties } from 'react';
import { useStore } from 'zustand';

import { GENRES } from '../domain/models';
import { loadWorkCatalog } from '../domain/workCatalog';
import { GENRE_STAR_HUES } from '../scene/starVisualModel';
import type { ArchiveStoreApi } from '../store/archiveStore';
import { EmptyState } from './EmptyState';
import { GenreBadge } from './WorkMetadata';

export interface WatchlistPanelProps {
  store: ArchiveStoreApi;
}

/**
 * Works the user wants to see, each drifting in the sky as a hazy nebula.
 * Promoting one hands its details to the add-work form, where finishing the
 * log condenses the nebula into a real star.
 */
export function WatchlistPanel({ store }: WatchlistPanelProps) {
  const watchlist = useStore(store, (state) => state.persisted.watchlist);
  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const entries = useMemo(
    () => [...watchlist].sort((left, right) => right.addedAt.localeCompare(left.addedAt)),
    [watchlist],
  );

  const addEntry = () => {
    const result = store.getState().commands.addToWatchlist({ title, genre });
    if (!result.ok) {
      setError(result.error.message);
      setNotice(null);
      return;
    }
    setTitle('');
    setGenre('');
    setError(null);
    setNotice('성운이 떠올랐어요. 보고 나면 별로 만들어 주세요.');
  };

  const promote = (entryId: string) => {
    const { commands } = store.getState();
    commands.beginWatchlistPromotion(entryId);
    // Filled in and waiting; being told so while looking at another panel
    // left the last step to be found.
    commands.requestPanelOpen('add');
    setNotice(null);
    setError(null);
  };

  /** A well-known title already has a genre; asking for it is one step too many. */
  const guessGenre = () => {
    if (genre !== '' || title.trim() === '') return;
    void loadWorkCatalog().then((catalog) => {
      const known = catalog.identify(title);
      if (known !== null) setGenre((current) => (current === '' ? known.genre : current));
    }).catch(() => undefined);
  };

  return (
    <section aria-labelledby="watchlist-heading" className="watchlist-panel">
      <div className="fallen-heading">
        <h3 id="watchlist-heading">보고 싶은 작품</h3>
        <p>아직 만나지 못한 이야기는 흐릿한 성운으로 하늘에 떠 있어요.</p>
      </div>

      <form
        className="watchlist-form"
        onSubmit={(event) => {
          event.preventDefault();
          addEntry();
        }}
      >
        <div className="form-field">
          <label className="visually-hidden" htmlFor="watchlist-title">보고 싶은 작품 제목</label>
          <input
            id="watchlist-title"
            maxLength={200}
            onBlur={guessGenre}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="보고 싶은 작품 제목"
            value={title}
          />
        </div>
        <div className="form-field">
          <label className="visually-hidden" htmlFor="watchlist-genre">예상 장르</label>
          <select
            id="watchlist-genre"
            onChange={(event) => setGenre(event.target.value)}
            value={genre}
          >
            <option value="">장르 선택</option>
            {GENRES.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </div>
        <button className="primary-action" type="submit">성운으로 담기</button>
      </form>
      {error !== null && <p className="field-error" role="alert">{error}</p>}
      {notice !== null && <p className="watchlist-notice" role="status">{notice}</p>}

      <h4 className="visually-hidden">담아 둔 작품 ({entries.length})</h4>
      {entries.length === 0 ? (
        <EmptyState
          hint="보고 싶은 작품을 담아 두면 흐릿한 성운으로 밤하늘에 떠올라요."
          title="아직 담아 둔 작품이 없어요."
          variant="watchlist"
        />
      ) : (
        <ul className="watchlist-list">
          {entries.map((entry, index) => (
            <li
              className="stagger-in"
              key={entry.id}
              style={{
                '--stagger-i': Math.min(index, 12),
                '--hue': GENRE_STAR_HUES[entry.genre],
              } as CSSProperties}
            >
              <span aria-hidden="true" className="watchlist-cloud" />
              <span className="watchlist-entry-text">
                <span className="work-title">{entry.title}</span>
                <GenreBadge genre={entry.genre} />
              </span>
              <div className="watchlist-entry-actions">
                <button
                  className="secondary-action"
                  onClick={() => promote(entry.id)}
                  type="button"
                >
                  봤어요, 별로 만들기
                </button>
                <button
                  className="quiet-danger"
                  onClick={() => store.getState().commands.removeFromWatchlist(entry.id)}
                  type="button"
                >
                  제거
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
