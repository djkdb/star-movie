import { useMemo, useState, type CSSProperties } from 'react';
import { useStore } from 'zustand';

import { isKnownDirector } from '../domain/director';
import { formatStoredDay } from '../domain/watchedDateText';
import { GENRE_STAR_HUES } from '../scene/starVisualModel';
import type { ArchiveStoreApi } from '../store/archiveStore';
import { EMPTY_BLACKHOLE_MESSAGE } from '../store/selectors';
import { ConfirmDialog } from './ConfirmDialog';
import { NO_REVIEW_TEXT } from './copy';
import { EmptyState } from './EmptyState';

interface PendingArchiveDelete {
  starId: string;
  title: string;
  affectedConstellationNames: string[];
}

export interface BlackholeArchiveProps {
  store: ArchiveStoreApi;
  headingId?: string;
}

export function BlackholeArchive({
  store,
  headingId = 'blackhole-archive-heading',
}: BlackholeArchiveProps) {
  const archivedWorks = useStore(
    store,
    (state) => state.persisted.blackholeArchive,
  );
  const [pendingDelete, setPendingDelete] = useState<PendingArchiveDelete | null>(null);

  // Whatever fell in last is nearest the top, where you will look for it.
  const works = useMemo(
    () => [...archivedWorks].sort((left, right) => right.discardedAt.localeCompare(left.discardedAt)),
    [archivedWorks],
  );

  const openPermanentDelete = (starId: string, title: string) => {
    setPendingDelete({
      starId,
      title,
      affectedConstellationNames:
        store.getState().commands.getAffectedConstellationNames(starId),
    });
  };

  const confirmPermanentDelete = () => {
    if (pendingDelete === null) return;
    const result = store.getState().commands.hardDelete(pendingDelete.starId);
    if (result.ok) setPendingDelete(null);
  };

  return (
    <section aria-labelledby={headingId} className="archive-panel fallen-works">
      <div className="fallen-heading">
        <h3 id={headingId}>놓아준 작품들</h3>
        <span className="visually-hidden">보관 작품 {archivedWorks.length}개</span>
        {works.length > 0 && <p>사라지지 않고 블랙홀 둘레를 돌고 있어요.</p>}
      </div>

      {works.length === 0 ? (
        <EmptyState
          hint="마음에 남지 않은 작품은 여기로 보낼 수 있어요. 언제든 다시 꺼낼 수 있고요."
          role="status"
          title={EMPTY_BLACKHOLE_MESSAGE}
          variant="blackhole"
        />
      ) : (
        <ul className="fallen-list">
          {works.map((work, index) => (
            <li
              className="stagger-in"
              key={work.id}
              style={{
                '--stagger-i': Math.min(index, 12),
                '--hue': GENRE_STAR_HUES[work.genre],
              } as CSSProperties}
            >
              <span aria-hidden="true" className="fallen-ember" />
              <div className="fallen-text">
                <h4>{work.title}</h4>
                <p className={work.review.length === 0 ? 'is-unwritten' : undefined}>
                  {work.review.length === 0 ? NO_REVIEW_TEXT : work.review}
                </p>
                <p className="fallen-notes">
                  {isKnownDirector(work.director) && <span>{work.director}</span>}
                  <time dateTime={work.discardedAt}>{formatStoredDay(work.discardedAt)}</time>
                </p>
              </div>
              <div className="fallen-actions">
                <button
                  aria-label={`${work.title} 복원`}
                  className="secondary-action"
                  onClick={() => store.getState().commands.restoreArchived(work.id)}
                  type="button"
                >
                  다시 하늘로
                </button>
                <button
                  aria-label={`${work.title} 영구 삭제`}
                  className="quiet-danger"
                  onClick={() => openPermanentDelete(work.id, work.title)}
                  type="button"
                >
                  지우기
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {pendingDelete !== null && (
        <ConfirmDialog
          affectedConstellationNames={pendingDelete.affectedConstellationNames}
          confirmLabel="영구 삭제 실행"
          description={`${pendingDelete.title} 작품을 블랙홀에서도 영구히 지웁니다. 되돌릴 수 없어요.`}
          onCancel={() => setPendingDelete(null)}
          onConfirm={confirmPermanentDelete}
          title="보관 작품 영구 삭제 확인"
        />
      )}
    </section>
  );
}
