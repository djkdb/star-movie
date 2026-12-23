import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { Star } from '../domain/models';
import { renderStarCard } from '../share/starCard';
import { CloseIcon } from './icons';
import { useModalFocusTrap } from './useModalFocusTrap';

export interface ShareSheetProps {
  star: Star;
  onClose(): void;
}

type Card = { file: File; url: string };

function canShareFile(file: File): boolean {
  return typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
}

/**
 * The card, seen before it is sent anywhere. It used to be drawn out of sight
 * and handed straight to the system: on a desktop a file quietly appeared, in
 * an in-app browser nothing happened at all, and cancelling the share sheet
 * downloaded it anyway.
 */
export function ShareSheet({ star, onClose }: ShareSheetProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const focusTrap = useModalFocusTrap<HTMLDivElement>(true, onClose, closeRef);
  const [card, setCard] = useState<Card | null>(null);
  const [status, setStatus] = useState<'drawing' | 'ready' | 'saved' | 'failed'>('drawing');

  useEffect(() => {
    let current = true;
    let url: string | null = null;
    void renderStarCard(star).catch(() => null).then((blob) => {
      if (!current) return;
      if (blob === null) {
        setStatus('failed');
        return;
      }
      url = URL.createObjectURL(blob);
      setCard({ file: new File([blob], `asteron-${star.watchedDate}.png`, { type: 'image/png' }), url });
      setStatus('ready');
    });
    return () => {
      current = false;
      if (url !== null) URL.revokeObjectURL(url);
    };
  }, [star]);

  const share = async () => {
    if (card === null) return;
    try {
      await navigator.share({ files: [card.file], title: star.title });
      onClose();
    } catch {
      // Changing your mind in the system sheet lands back here, card intact.
    }
  };

  return createPortal(
    <div
      className="dialog-backdrop share-backdrop"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        aria-labelledby="share-title"
        aria-modal="true"
        className="share-sheet"
        onKeyDown={focusTrap.onKeyDown}
        ref={focusTrap.containerRef}
        role="dialog"
        tabIndex={-1}
      >
        <header>
          <h2 id="share-title">이 밤을 건네기</h2>
          <button aria-label="공유 닫기" className="card-close-button is-icon" onClick={onClose} ref={closeRef} type="button">
            <CloseIcon size={18} />
          </button>
        </header>
        <div className="share-preview" data-status={status}>
          {card !== null && <img alt={`${star.title} 공유 카드`} src={card.url} />}
          {status === 'drawing' && <p role="status">카드를 그리고 있어요</p>}
          {status === 'failed' && <p role="alert">카드를 그리지 못했어요. 잠시 후 다시 해 주세요.</p>}
        </div>
        {card !== null && (
          <>
            <div className="share-actions">
              <a className="secondary-action" download={card.file.name} href={card.url} onClick={() => setStatus('saved')}>
                이미지로 저장
              </a>
              {canShareFile(card.file) && (
                <button className="primary-action" onClick={() => { void share(); }} type="button">
                  공유하기
                </button>
              )}
            </div>
            <p className="share-hint" role="status">
              {status === 'saved' ? '저장했어요. 안 보이면 그림을 길게 눌러 저장해 보세요.' : '스토리에 꼭 맞는 크기예요.'}
            </p>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
