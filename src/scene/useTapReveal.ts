import type { ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { isTap, readPress, type PointerPress } from './starPicking';

/** Long enough to read a title, short enough not to litter the sky. */
const TAP_REVEAL_MS = 2_600;

/**
 * Names shown on hover have no equivalent on a phone. A tap shows one for a
 * moment instead, so nothing in the sky stays anonymous on touch.
 */
export function useTapReveal(): {
  revealedId: string | null;
  handlersFor(id: string): {
    onPointerOver(event: ThreeEvent<PointerEvent>): void;
    onPointerOut(event: ThreeEvent<PointerEvent>): void;
    onPointerDown(event: ThreeEvent<PointerEvent>): void;
    onPointerUp(event: ThreeEvent<PointerEvent>): void;
  };
} {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [tappedId, setTappedId] = useState<string | null>(null);
  const press = useRef<PointerPress | null>(null);
  const timer = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => clearTimer, [clearTimer]);

  return useMemo(() => ({
    revealedId: hoveredId ?? tappedId,
    handlersFor: (id: string) => ({
      onPointerOver: (event) => {
        if (event.pointerType === 'touch') return;
        event.stopPropagation();
        setHoveredId(id);
      },
      onPointerOut: (event) => {
        if (event.pointerType === 'touch') return;
        event.stopPropagation();
        setHoveredId((current) => (current === id ? null : current));
      },
      onPointerDown: (event) => {
        press.current = readPress(event);
      },
      onPointerUp: (event) => {
        const tapped = isTap(press.current, event);
        press.current = null;
        if (!tapped) return;
        event.stopPropagation();
        clearTimer();
        setTappedId(id);
        timer.current = window.setTimeout(() => setTappedId(null), TAP_REVEAL_MS);
      },
    }),
  }), [clearTimer, hoveredId, tappedId]);
}
