import { useMemo, type ReactNode } from 'react';
import { useStore } from 'zustand';

import type { ArchiveStoreApi } from '../store/archiveStore';
import { selectHudViewModel } from '../store/selectors';
import { formatCount, useCountUp } from './useCountUp';

export interface HUDProps {
  store: ArchiveStoreApi;
  /** What belongs between the headline figures and the goals ahead. */
  children?: ReactNode;
}

export function HUD({ store, children }: HUDProps) {
  const persisted = useStore(store, (state) => state.persisted);
  const runtime = useStore(store, (state) => state.runtime);
  const viewModel = useMemo(
    () => selectHudViewModel({ persisted, runtime }),
    [persisted, runtime],
  );
  const workCountRef = useCountUp<HTMLElement>(viewModel.activeWorkCount);

  return (
    <section className="hud" aria-labelledby="hud-heading">
      <h2 className="panel-title" id="hud-heading">돌아보기</h2>
      <dl className="hud-statistics">
        <div>
          <dt>별이 된 작품</dt>
          <dd ref={workCountRef}>{formatCount(viewModel.activeWorkCount)}</dd>
        </div>
        <div>
          <dt>평균 별점</dt>
          <dd>{viewModel.averageRatingLabel}</dd>
        </div>
        <div>
          <dt>가장 많이 본 장르</dt>
          <dd className="badge-list">
            {viewModel.topGenres.length === 0
              ? '없음'
              : viewModel.topGenres.map((genre) => (
                  <span key={genre}>{genre}</span>
                ))}
          </dd>
        </div>
      </dl>

      {children}

      <div className="milestone-summary" aria-label="마일스톤 진행률">
        {Object.values(viewModel.milestones).map((milestone) => (
          <div key={milestone.target}>
            <span>{`${milestone.target}편${milestone.unlocked ? ' 해금' : '까지'}`}</span>
            <progress
              aria-label={`${milestone.target}편 마일스톤`}
              max={milestone.target}
              value={milestone.current}
            />
            <span>{milestone.current}/{milestone.target}</span>
          </div>
        ))}
      </div>

      <button
        className="panel-action"
        type="button"
        aria-haspopup="dialog"
        onClick={() => store.getState().commands.setAchievementPanelOpen(true)}
      >
        업적 {viewModel.achievementSummary.unlockedCount}/{viewModel.achievementSummary.totalCount}
      </button>
    </section>
  );
}
