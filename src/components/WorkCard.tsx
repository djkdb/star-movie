import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { useStore } from 'zustand';

import { isKnownDirector } from '../domain/director';
import { quotedTitle } from '../domain/korean';
import { RATING_GLOW_COLORS } from '../domain/ratingGlow';
import { formatSkyCoordinates } from '../domain/skyCoordinates';
import { formatWatchedDate, formatWatchedDistance } from '../domain/watchedDateText';
import { GENRE_STAR_HUES } from '../scene/starVisualModel';
import { posterUrl } from '../services/tmdbClient';
import { selectNeighbours } from '../store/archiveIndex';
import type { ArchiveStoreApi } from '../store/archiveStore';
import { ConfirmDialog } from './ConfirmDialog';
import {
  calculateCardViewportLayout,
  type CardAnchor,
} from './cardViewportLayout';
import { ShareSheet } from './ShareSheet';
import { useModalFocusTrap } from './useModalFocusTrap';
import { GenreBadge, RatingDisplay } from './WorkMetadata';
import {
  HARD_DELETE_DESCRIPTION,
  NO_REVIEW_TEXT,
  SOFT_DELETE_DESCRIPTION,
} from './copy';
import {
  BlackholeIcon,
  ChevronIcon,
  CloseIcon,
  ConstellationIcon,
  PencilIcon,
  ReplayIcon,
  ShareIcon,
} from './icons';
import { WorkEditForm } from './WorkEditForm';

type DeleteMode = 'hard' | 'soft';

interface PendingDelete {
  mode: DeleteMode;
  affectedConstellationNames: string[];
}

export interface WorkCardProps {
  store: ArchiveStoreApi;
  anchor?: CardAnchor;
}

function clearSelection(store: ArchiveStoreApi, starId: string): void {
  store.setState((state) => ({
    runtime: {
      ...state.runtime,
      selectedStarId:
        state.runtime.selectedStarId === starId ? null : state.runtime.selectedStarId,
    },
  }));
}

export function WorkCard({ store, anchor }: WorkCardProps) {
  const selectedStarId = useStore(store, (state) => state.runtime.selectedStarId);
  const star = useStore(store, (state) =>
    state.persisted.stars.find(({ id }) => id === state.runtime.selectedStarId),
  );
  const stars = useStore(store, (state) => state.persisted.stars);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [sharing, setSharing] = useState(false);
  const [posterLightboxOpen, setPosterLightboxOpen] = useState(false);
  const [viewportStyle, setViewportStyle] = useState<CSSProperties>({});
  const closeCard = () => {
    if (star !== undefined) clearSelection(store, star.id);
  };
  // Escape steps back one thing at a time: out of the writing, then the card.
  const stepBack = () => {
    if (editing) setEditing(false);
    else closeCard();
  };
  const focusTrap = useModalFocusTrap<HTMLElement>(star !== undefined, stepBack, closeRef);

  useLayoutEffect(() => {
    if (star === undefined) return;

    const card = focusTrap.containerRef.current;
    if (card === null) return;

    const updateLayout = () => {
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const bounds = card.getBoundingClientRect();
      const layout = calculateCardViewportLayout(
        viewport,
        {
          width: bounds.width,
          height: Math.max(bounds.height, card.scrollHeight),
        },
        anchor ?? { x: viewport.width, y: viewport.height },
      );
      setViewportStyle({
        left: `${layout.left}px`,
        top: `${layout.top}px`,
        right: 'auto',
        bottom: 'auto',
        maxWidth: `${layout.maxWidth}px`,
        maxHeight: `${layout.maxHeight}px`,
        overflowY: layout.overflowY,
      });
    };

    updateLayout();
    window.addEventListener('resize', updateLayout);
    const resizeObserver = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(updateLayout);
    resizeObserver?.observe(card);

    return () => {
      window.removeEventListener('resize', updateLayout);
      resizeObserver?.disconnect();
    };
  }, [anchor?.x, anchor?.y, editing, focusTrap.containerRef, star]);

  useEffect(() => {
    if (star === undefined) return;

    const handlePointerDown = (event: PointerEvent) => {
      // The share sheet stands outside the card but belongs to it.
      if (event.target instanceof Element && event.target.closest('.share-backdrop') !== null) return;
      if (event.target instanceof Node && !focusTrap.containerRef.current?.contains(event.target)) {
        setPendingDelete(null);
        clearSelection(store, star.id);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || pendingDelete !== null || sharing) return;
      event.preventDefault();
      if (posterLightboxOpen) {
        setPosterLightboxOpen(false);
        return;
      }
      // Out of the writing first, so one key never throws a half-written
      // review away together with the card.
      if (editing) {
        setEditing(false);
        return;
      }
      clearSelection(store, star.id);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [editing, focusTrap.containerRef, pendingDelete, posterLightboxOpen, sharing, star, store]);

  useEffect(() => {
    setEditing(false);
    setSharing(false);
  }, [selectedStarId]);

  if (star === undefined || selectedStarId === null) return null;

  const openDeleteConfirmation = (mode: DeleteMode) => {
    setPendingDelete({
      mode,
      affectedConstellationNames:
        store.getState().commands.getAffectedConstellationNames(star.id),
    });
  };

  const confirmDelete = () => {
    if (pendingDelete === null) return;
    const result = pendingDelete.mode === 'hard'
      ? store.getState().commands.hardDelete(star.id)
      : store.getState().commands.softDelete(star.id);
    if (!result.ok) return;
    setPendingDelete(null);
    const { commands } = store.getState();
    if (pendingDelete.mode === 'soft') {
      commands.pushGentleToast(
        '블랙홀로 떠나보냈어요',
        `${quotedTitle(star.title, '은는')} 아카이브의 블랙홀에 남아 있어요.`,
        { label: '되돌리기', type: 'restore', starId: star.id },
      );
    } else {
      commands.pushGentleToast('별을 지웠어요', `${quotedTitle(star.title, '은는')} 이제 하늘에 없어요.`);
    }
  };

  const distance = formatWatchedDistance(star.watchedDate, new Date());
  const { earlier, later } = selectNeighbours(stars, star.id);
  const flyTo = (starId: string) => {
    setEditing(false);
    store.getState().commands.openStar(starId);
  };
  const rewatches = star.rewatchCount ?? 0;
  const written = star.review.trim().length > 0;

  const glowStyle = {
    '--work-glow-color': RATING_GLOW_COLORS[star.rating],
    '--hue': GENRE_STAR_HUES[star.genre],
  } as CSSProperties;

  const poster = posterUrl(star.posterPath, 'w342');

  return (
    <aside
      aria-labelledby="work-card-title"
      className="work-card"
      onKeyDown={(event) => {
        if (pendingDelete === null && !sharing) focusTrap.onKeyDown(event);
      }}
      ref={focusTrap.containerRef}
      style={{ ...glowStyle, ...viewportStyle }}
      tabIndex={-1}
    >
      <button
        aria-label="작품 카드 닫기"
        className="card-close-button is-icon"
        onClick={closeCard}
        ref={closeRef}
        type="button"
      >
        <CloseIcon size={18} />
      </button>
      {/* How long ago you watched it is the thing you actually feel on opening
          an old star; beside it, where in the sky it has been since. */}
      <p className="work-card-when">
        <span>{distance ?? '내 하늘의 별'}</span>
        <span aria-label="하늘에서의 자리" className="work-card-coordinates">
          {formatSkyCoordinates(star.position)}
        </span>
      </p>
      <div className={poster !== null ? 'work-card-heading has-poster' : 'work-card-heading'}>
        {poster !== null && (
          <button
            aria-label={`${star.title} 포스터 크게 보기`}
            className="work-card-poster-button"
            onClick={() => setPosterLightboxOpen(true)}
            type="button"
          >
            <img
              alt={`${star.title} 포스터`}
              className="work-card-poster"
              loading="lazy"
              src={poster}
            />
          </button>
        )}
        <div className="work-card-heading-text">
          <h2 id="work-card-title">{star.title}</h2>
          <div className="work-card-summary">
            <GenreBadge genre={star.genre} />
            <RatingDisplay rating={star.rating} />
          </div>
        </div>
      </div>

      {editing ? (
        <WorkEditForm key={star.id} onDone={() => setEditing(false)} star={star} store={store} />
      ) : (
        <>
          {/* What was written that night is what the card is for, so it is set
              as the largest thing on it rather than as the last table row. */}
          {written ? (
            <blockquote className="work-card-words">{star.review}</blockquote>
          ) : (
            <p className="work-card-words is-unwritten">
              {NO_REVIEW_TEXT}
              <button onClick={() => setEditing(true)} type="button">지금 적기</button>
            </p>
          )}
          <dl className="work-card-details">
            {isKnownDirector(star.director) && (
              <div>
                <dt>감독</dt>
                <dd>{star.director}</dd>
              </div>
            )}
            <div>
              <dt>본 날</dt>
              <dd>
                <time dateTime={star.watchedDate}>{formatWatchedDate(star.watchedDate)}</time>
              </dd>
            </div>
            {star.watchedWith !== undefined && (
              <div>
                <dt>함께 본 사람</dt>
                <dd>{star.watchedWith}</dd>
              </div>
            )}
            {star.emotion !== undefined && (
              <div>
                <dt>그날의 감정</dt>
                <dd>{star.emotion}</dd>
              </div>
            )}
            {rewatches > 0 && (
              <div>
                <dt>다시 보기</dt>
                <dd>
                  {star.rewatchedOn === undefined
                    ? `${rewatches}번`
                    : `${rewatches}번 · 마지막은 ${formatWatchedDate(star.rewatchedOn.at(-1)!)}`}
                </dd>
              </div>
            )}
          </dl>
          <div className="work-card-actions">
            <button
              onClick={() => store.getState().commands.startConstellationDraft(star.id)}
              type="button"
            >
              <ConstellationIcon size={20} />
              <span>별자리에 묶기</span>
            </button>
            <button
              onClick={() => store.getState().commands.markRewatched(star.id)}
              type="button"
            >
              <ReplayIcon size={20} />
              <span>다시 봤어요</span>
            </button>
            <button onClick={() => setEditing(true)} type="button">
              <PencilIcon size={20} />
              <span>기록 고치기</span>
            </button>
            <button onClick={() => setSharing(true)} type="button">
              <ShareIcon size={20} />
              <span>카드로 공유</span>
            </button>
          </div>
          {(earlier !== null || later !== null) && (
            <nav aria-label="앞뒤로 본 작품" className="work-card-neighbours">
              {earlier === null ? <span /> : (
                <button
                  aria-label={`그 전에 본 작품, ${earlier.title}`}
                  onClick={() => flyTo(earlier.id)}
                  type="button"
                >
                  <ChevronIcon direction="left" size={16} />
                  <span><small>그 전에</small><b>{earlier.title}</b></span>
                </button>
              )}
              {later === null ? <span /> : (
                <button
                  aria-label={`그다음에 본 작품, ${later.title}`}
                  className="is-later"
                  onClick={() => flyTo(later.id)}
                  type="button"
                >
                  <span><small>그다음에</small><b>{later.title}</b></span>
                  <ChevronIcon direction="right" size={16} />
                </button>
              )}
            </nav>
          )}
          <div className="work-card-parting">
            <button onClick={() => openDeleteConfirmation('soft')} type="button">
              <BlackholeIcon size={16} />
              블랙홀로 이동
            </button>
            <button className="is-danger" onClick={() => openDeleteConfirmation('hard')} type="button">
              작품 영구 삭제
            </button>
          </div>
        </>
      )}

      {posterLightboxOpen && poster !== null && (
        <div
          className="poster-lightbox"
          onClick={() => setPosterLightboxOpen(false)}
          role="presentation"
        >
          <img
            alt={`${star.title} 포스터 원본`}
            src={posterUrl(star.posterPath, 'w780') ?? poster}
          />
          <button
            aria-label="포스터 닫기"
            className="card-close-button poster-lightbox-close"
            onClick={() => setPosterLightboxOpen(false)}
            type="button"
          >
            닫기
          </button>
        </div>
      )}

      {sharing && <ShareSheet onClose={() => setSharing(false)} star={star} />}

      {pendingDelete !== null && (
        <ConfirmDialog
          affectedConstellationNames={pendingDelete.affectedConstellationNames}
          confirmLabel={pendingDelete.mode === 'hard' ? '영구 삭제 실행' : '블랙홀 이동 실행'}
          description={pendingDelete.mode === 'hard'
            ? HARD_DELETE_DESCRIPTION
            : SOFT_DELETE_DESCRIPTION}
          onCancel={() => setPendingDelete(null)}
          onConfirm={confirmDelete}
          title={pendingDelete.mode === 'hard' ? '영구 삭제 확인' : '블랙홀 이동 확인'}
        />
      )}
    </aside>
  );
}
