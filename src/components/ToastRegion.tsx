import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useStore } from 'zustand';

import type { ArchiveStoreApi, ToastAction } from '../store/archiveStore';
import { CloseIcon, UnlockBadgeIcon } from './icons';

/** How long a note stays before it leaves on its own. A failure waits longer. */
const LINGER_MS: Record<ToastVariant, number> = { neutral: 4500, unlock: 5500, danger: 12000 };
const ACTION_LINGER_MS = 7000;
/** With others waiting behind it a note says its piece and makes way. */
const HURRIED_LINGER_MS = 2800;
/** On a phone notes share the top edge with the panel's close button. */
const PHONE_QUERY = '(max-width: 767.98px)';
const PHONE_LIMIT = 1;
const WIDE_LIMIT = 3;

// A small, deterministic burst — an unlock earns a spark of celebration
// without a confetti dependency. Eight radial motes, staggered.
const UNLOCK_SPARKS = Array.from({ length: 8 }, (_, index) => {
  const angle = (index / 8) * Math.PI * 2;
  return {
    dx: Math.round(Math.cos(angle) * 34),
    dy: Math.round(Math.sin(angle) * 34),
    delay: (index % 4) * 45,
  };
});

export interface ToastRegionProps {
  store: ArchiveStoreApi;
}

type ToastVariant = 'neutral' | 'unlock' | 'danger';

const VARIANT_CLASS: Record<ToastVariant, string> = {
  neutral: 'toast',
  unlock: 'toast toast-unlock',
  danger: 'toast toast-danger',
};

function stringPayload(
  payload: Readonly<Record<string, unknown>>,
  key: string,
): string | null {
  const value = payload[key];
  return typeof value === 'string' ? value : null;
}

function readAction(payload: Readonly<Record<string, unknown>>): ToastAction | null {
  const action = payload.action;
  return typeof action === 'object' && action !== null ? action as ToastAction : null;
}

function toastContent(event: Readonly<{ type: string; payload: Readonly<Record<string, unknown>> }>): {
  title: string;
  message: string;
  variant: ToastVariant;
} {
  if (event.type === 'achievement-unlocked') {
    const name = stringPayload(event.payload, 'name') ?? '업적';
    return {
      // The description is written as a goal ("10편 기록하세요"), which reads as
      // an order when it arrives on the achievement it describes.
      title: `업적 해금: ${name}`,
      message: '돌아보기의 업적에서 언제든 볼 수 있어요.',
      variant: 'unlock',
    };
  }

  if (event.type === 'milestone-unlocked') {
    const target = event.payload.target;
    const targetLabel = typeof target === 'number' ? `${target}편` : '작품 수';
    const rewardType = event.payload.rewardType === 'planet' ? '행성' : '보상 은하';
    return {
      title: `${targetLabel} 마일스톤 해금`,
      message: `${rewardType} 하나가 우주에 나타났어요.`,
      variant: 'unlock',
    };
  }

  if (event.type === 'gentle-note') {
    return {
      title: stringPayload(event.payload, 'title') ?? '알림',
      message: stringPayload(event.payload, 'message') ?? '',
      variant: 'neutral',
    };
  }

  if (event.type === 'user-save-failed' || event.type === 'command-failed') {
    return {
      title: event.type === 'user-save-failed' ? '저장 실패' : '작업 실패',
      message: stringPayload(event.payload, 'message')
        ?? '저장하지 못했어요. 잠시 후 다시 시도해 주세요.',
      variant: 'danger',
    };
  }

  // Unknown event types render as calm notes — a future event flow must
  // not silently ship dressed as a red failure toast.
  return {
    title: '알림',
    message: stringPayload(event.payload, 'message') ?? '',
    variant: 'neutral',
  };
}

interface ToastItemProps {
  hurried: boolean;
  event: Readonly<{ id: string; type: string; payload: Readonly<Record<string, unknown>> }>;
  onAction(action: ToastAction): void;
  onDismiss(eventId: string): void;
}

function ToastItem({ event, hurried, onAction, onDismiss }: ToastItemProps) {
  const content = toastContent(event);
  const action = readAction(event.payload);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const leavingRef = useRef(false);
  const [held, setHeld] = useState(false);

  // Notes used to stay until closed by hand, so logging three films in a row
  // built a wall of them over the very panel being used. Reading one — a
  // finger, a pointer or the keyboard on it — still holds it in place.
  const linger = action !== null ? ACTION_LINGER_MS
    : hurried && content.variant !== 'danger' ? HURRIED_LINGER_MS
      : LINGER_MS[content.variant];
  const dismissRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (held) return undefined;
    const timer = window.setTimeout(() => dismissRef.current(), linger);
    return () => window.clearTimeout(timer);
  }, [held, linger]);

  const dismiss = () => {
    if (leavingRef.current) return;
    const surface = surfaceRef.current;

    // Keyboard focus was on this toast's close button, which is about to
    // vanish. Move focus to a stable anchor now — the next (or previous)
    // toast's close button — so it never rests on an invisible control and
    // never resets to the top of the document mid-exit.
    const button = surface?.querySelector<HTMLButtonElement>('.toast-close') ?? null;
    if (button !== null && document.activeElement === button) {
      const buttons = Array.from(
        surface?.parentElement?.querySelectorAll<HTMLButtonElement>('.toast .toast-close') ?? [],
      );
      const index = buttons.indexOf(button);
      const next = buttons[index + 1] ?? buttons[index - 1] ?? null;
      if (next !== null) next.focus();
      else button.blur();
    }

    const reducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Slide out before consuming; fall back to an instant dismiss when the
    // Web Animations API is unavailable (jsdom) or motion is reduced.
    if (surface === null || reducedMotion || typeof surface.animate !== 'function') {
      onDismiss(event.id);
      return;
    }
    leavingRef.current = true;
    const exit = surface.animate(
      [
        { opacity: 1, translate: '0 0' },
        { opacity: 0, translate: '0 -8px' },
      ],
      { duration: 160, easing: 'ease-in', fill: 'forwards' },
    );
    const finish = () => onDismiss(event.id);
    exit.addEventListener('finish', finish);
    exit.addEventListener('cancel', finish);
  };
  dismissRef.current = dismiss;

  return (
    <div
      className={VARIANT_CLASS[content.variant]}
      onBlur={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      ref={surfaceRef}
    >
      {content.variant === 'unlock' && (
        <>
          <span className="toast-badge"><UnlockBadgeIcon size={18} /></span>
          <span aria-hidden="true" className="toast-sparkles">
            {UNLOCK_SPARKS.map((spark, index) => (
              <span
                className="toast-spark"
                key={index}
                style={{ '--dx': `${spark.dx}px`, '--dy': `${spark.dy}px`, '--d': `${spark.delay}ms` } as CSSProperties}
              />
            ))}
          </span>
        </>
      )}
      <div>
        <strong>{content.title}</strong>
        <p>{content.message}</p>
        {action !== null && (
          <button
            className="toast-action"
            onClick={() => {
              onAction(action);
              dismiss();
            }}
            type="button"
          >
            {action.label}
          </button>
        )}
      </div>
      <button aria-label="알림 닫기" className="toast-close" onClick={dismiss} type="button">
        <CloseIcon size={15} />
      </button>
    </div>
  );
}

export function ToastRegion({ store }: ToastRegionProps) {
  const toastEvents = useStore(store, (state) => state.runtime.toastEvents);
  const [limit, setLimit] = useState(WIDE_LIMIT);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia(PHONE_QUERY);
    const update = () => setLimit(query.matches ? PHONE_LIMIT : WIDE_LIMIT);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  // A note that offers something is about what was just done, so it goes ahead
  // of whatever that happened to unlock.
  const queue = [
    ...toastEvents.filter(({ payload }) => readAction(payload) !== null),
    ...toastEvents.filter(({ payload }) => readAction(payload) === null),
  ];

  const runAction = (action: ToastAction) => {
    const { commands } = store.getState();
    if (action.type === 'open-panel') commands.requestPanelOpen(action.panelId);
    else if (action.type === 'open-star') commands.openStar(action.starId);
    else commands.restoreArchived(action.starId);
  };

  return (
    <section className="toast-region" aria-label="저장 알림" aria-live="polite" aria-relevant="additions">
      {/* The rest wait their turn; a note's time only runs while it is shown. */}
      {queue.slice(0, limit).map((event) => (
        <ToastItem
          event={event}
          hurried={queue.length > limit}
          key={event.id}
          onAction={runAction}
          onDismiss={(eventId) => store.getState().commands.consumeToastEvent(eventId)}
        />
      ))}
    </section>
  );
}
