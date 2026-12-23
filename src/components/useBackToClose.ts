import { useEffect, useRef } from 'react';

/**
 * Makes the phone's back gesture put away what is open instead of leaving.
 *
 * On Android — and in the in-app browsers most people arrive through — back is
 * how you close things. Without this it closed the app: the panel, the card
 * and whatever was half-written in the form went with it.
 *
 * One history entry stands for "something is open", however many things are.
 * Back spends that entry on the topmost one; if more remain, another entry is
 * laid down. When the last thing is closed from the screen the entry is taken
 * back out, so the next back leaves the app as it should.
 */
interface Layer {
  close(): void;
}

const MARK = 'asteronLayer';
/** Long enough for one surface to hand over to the next (list → card). */
const COLLAPSE_DELAY_MS = 320;

const layers: Layer[] = [];
let marked = false;
let markedUrl = '';
let retracting = false;
let collapseTimer: number | undefined;
let listening = false;

function isOnMark(): boolean {
  const state: unknown = window.history.state;
  return typeof state === 'object' && state !== null && MARK in state;
}

function mark(): void {
  window.clearTimeout(collapseTimer);
  if (marked) return;
  if (!isOnMark()) window.history.pushState({ [MARK]: true }, '');
  marked = true;
  markedUrl = window.location.href;
}

function collapseSoon(): void {
  window.clearTimeout(collapseTimer);
  collapseTimer = window.setTimeout(() => {
    if (layers.length > 0 || !marked) return;
    marked = false;
    // Someone followed a link inside the page since; that entry is theirs.
    if (!isOnMark()) return;
    retracting = true;
    window.history.back();
  }, COLLAPSE_DELAY_MS);
}

function handlePopState(): void {
  if (retracting) {
    retracting = false;
    // Something opened while the entry was on its way out; it needs its own.
    if (layers.length > 0) mark();
    return;
  }
  // The skip link moves by hash, which also arrives here.
  if (!marked || isOnMark() || window.location.href !== markedUrl) return;
  marked = false;
  layers.at(-1)?.close();
  // Closing is a state update away; look again once it has settled.
  window.setTimeout(() => {
    if (layers.length > 0) mark();
  }, 0);
}

export function useBackToClose(active: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!active || typeof window === 'undefined') return undefined;
    if (!listening) {
      window.addEventListener('popstate', handlePopState);
      listening = true;
    }
    const layer: Layer = { close: () => closeRef.current() };
    layers.push(layer);
    mark();
    return () => {
      const at = layers.indexOf(layer);
      if (at !== -1) layers.splice(at, 1);
      if (layers.length === 0) collapseSoon();
    };
  }, [active]);
}
