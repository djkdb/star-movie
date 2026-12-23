import { useEffect, useRef, type KeyboardEvent } from 'react';
import { useStore } from 'zustand';

import type { ArchiveShelf } from '../domain/models';
import type { ArchiveStoreApi } from '../store/archiveStore';
import { selectActiveConstellations } from '../store/selectors';
import { BlackholeArchive } from './BlackholeArchive';
import { ConstellationControls } from './ConstellationControls';
import { ConstellationShelf } from './ConstellationShelf';
import { ListView } from './ListView';
import { WatchlistPanel } from './WatchlistPanel';

const SHELVES: readonly { id: ArchiveShelf; label: string }[] = [
  { id: 'stars', label: '별' },
  { id: 'constellations', label: '별자리' },
  { id: 'watchlist', label: '보고 싶어요' },
  { id: 'blackhole', label: '블랙홀' },
];

export interface ArchivePanelProps {
  store: ArchiveStoreApi;
}

/**
 * The archive, on four shelves. They used to be stacked in one scroll, where
 * the second one started below two screens of the first.
 */
export function ArchivePanel({ store }: ArchivePanelProps) {
  const shelf = useStore(store, (state) => state.runtime.archiveView.shelf);
  const persisted = useStore(store, (state) => state.persisted);
  const drafting = useStore(store, (state) => state.runtime.constellationDraft.active);
  const tabRefs = useRef(new Map<ArchiveShelf, HTMLButtonElement>());

  // Joining stars belongs to that shelf, wherever it was started from.
  useEffect(() => {
    if (drafting) store.getState().commands.showArchive({ shelf: 'constellations' });
  }, [drafting, store]);

  const counts: Record<ArchiveShelf, number> = {
    stars: persisted.stars.length,
    constellations: selectActiveConstellations(persisted.constellations, persisted.stars).length,
    watchlist: persisted.watchlist.length,
    blackhole: persisted.blackholeArchive.length,
  };
  const show = (next: ArchiveShelf) => store.getState().commands.showArchive({ shelf: next });
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const at = SHELVES.findIndex(({ id }) => id === shelf);
    const to = {
      ArrowLeft: at - 1,
      ArrowRight: at + 1,
      Home: 0,
      End: SHELVES.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = SHELVES[(to + SHELVES.length) % SHELVES.length]!.id;
    show(next);
    tabRefs.current.get(next)?.focus();
  };

  return (
    <div className="archive-panel-shelves">
      <h2 className="panel-title">아카이브</h2>
      <div aria-label="아카이브 선반" className="shelf-tabs" onKeyDown={handleKeyDown} role="tablist">
        {SHELVES.map(({ id, label }) => (
          <button
            aria-controls={`shelf-${id}`}
            aria-selected={shelf === id}
            className="shelf-tab"
            id={`shelf-tab-${id}`}
            key={id}
            onClick={() => show(id)}
            ref={(element) => {
              if (element === null) tabRefs.current.delete(id);
              else tabRefs.current.set(id, element);
            }}
            role="tab"
            tabIndex={shelf === id ? 0 : -1}
            type="button"
          >
            {label}
            <span className="shelf-count">{counts[id]}</span>
          </button>
        ))}
      </div>
      {SHELVES.map(({ id }) => (
        <div
          aria-labelledby={`shelf-tab-${id}`}
          className="shelf"
          hidden={shelf !== id}
          id={`shelf-${id}`}
          key={id}
          role="tabpanel"
        >
          {id === 'stars' && <ListView store={store} />}
          {id === 'constellations' && (
            <>
              <ConstellationControls store={store} />
              {!drafting && <ConstellationShelf store={store} />}
            </>
          )}
          {id === 'watchlist' && <WatchlistPanel store={store} />}
          {id === 'blackhole' && <BlackholeArchive headingId="shelf-blackhole-heading" store={store} />}
        </div>
      ))}
    </div>
  );
}
