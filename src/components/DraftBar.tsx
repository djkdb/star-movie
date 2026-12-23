import { useStore } from 'zustand';

import type { ArchiveStoreApi } from '../store/archiveStore';
import { ConstellationIcon } from './icons';

/**
 * Follows you through the sky while a constellation is being joined up. The
 * stars are picked out here, but the only button that ended the picking was
 * inside a panel — so on a phone there was no telling it had started.
 */
export function DraftBar({ store }: { store: ArchiveStoreApi }) {
  const draft = useStore(store, (state) => state.runtime.constellationDraft);
  if (!draft.active || draft.phase !== 'selecting') return null;
  const enough = draft.starIds.length >= 2;
  return (
    <div aria-label="별자리 잇는 중" className="draft-bar" role="group">
      <span className="draft-bar-mark"><ConstellationIcon size={20} /></span>
      <p>
        <b>{draft.starIds.length === 0 ? '첫 별을 눌러 주세요' : `별 ${draft.starIds.length}개를 골랐어요`}</b>
        <span>{draft.error ?? (enough ? '더 누르거나, 이대로 이을 수 있어요' : '이을 별을 순서대로 눌러 주세요')}</span>
      </p>
      <button
        className="quiet-danger"
        onClick={() => store.getState().commands.cancelConstellationDraft()}
        type="button"
      >
        그만두기
      </button>
      <button
        className="primary-action"
        disabled={!enough}
        onClick={() => {
          const { commands } = store.getState();
          // Naming it happens on the shelf it will be kept on.
          if (commands.finishConstellationDraft().ok) {
            commands.showArchive({ shelf: 'constellations' }, { open: true });
          }
        }}
        type="button"
      >
        잇기
      </button>
    </div>
  );
}
