import { useState } from 'react';
import { useStore } from 'zustand';

import { formatStoredDay } from '../domain/watchedDateText';
import type { ArchiveStoreApi } from '../store/archiveStore';
import { ConfirmDialog } from './ConfirmDialog';
import { NO_REVIEW_TEXT } from './copy';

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
    <section aria-labelledby={headingId} className="archive-panel">
      <div className="panel-heading-row">
        <div>
          <p className="eyebrow">BLACKHOLE ARCHIVE</p>
          <h2 id={headingId}>블랙홀 아카이브</h2>
        </div>
        <span className="archive-count" aria-label={`보관 작품 ${archivedWorks.length}개`}>
          {archivedWorks.length}
        </span>
      </div>

      {archivedWorks.length === 0 ? (
        <p className="empty-state" aria-live="polite">블랙홀은 아직 비어 있어요</p>
      ) : (
        <ul className="archive-list">
          {archivedWorks.map((work) => (
            <li className="archive-list-item" key={work.id}>
              <h3>{work.title}</h3>
              <dl>
                <div>
                  <dt>감독</dt>
                  <dd>{work.director}</dd>
                </div>
                <div>
                  <dt>보관일</dt>
                  <dd><time dateTime={work.discardedAt}>{formatStoredDay(work.discardedAt)}</time></dd>
                </div>
                <div>
                  <dt>감상평</dt>
                  <dd>{work.review.length === 0 ? NO_REVIEW_TEXT : work.review}</dd>
                </div>
              </dl>
              <div className="archive-actions">
                <button
                  className="primary-action"
                  onClick={() => store.getState().commands.restoreArchived(work.id)}
                  type="button"
                >
                  {work.title} 복원
                </button>
                <button
                  className="danger-action"
                  onClick={() => openPermanentDelete(work.id, work.title)}
                  type="button"
                >
                  {work.title} 영구 삭제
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
