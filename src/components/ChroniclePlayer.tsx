import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { useStore } from 'zustand';

import {
  buildChronicle,
  CHRONICLE_FIRST_LIGHT,
  CHRONICLE_LAST_LIGHT,
  chronicleMoment,
} from '../scene/chronicleModel';
import { usePrefersReducedMotion } from '../scene/usePrefersReducedMotion';
import { GENRE_STAR_HUES } from '../scene/starVisualModel';
import type { ArchiveStoreApi } from '../store/archiveStore';
import { PlayIcon } from './icons';
import { useBackToClose } from './useBackToClose';

const BARS = 120;
const HOOK_UNTIL = 3.3;

/** Plays the archive from its first film; two are needed to make an order. */
export function ChronicleButton({ store }: { store: ArchiveStoreApi }) {
  const count = useStore(store, (state) => state.persisted.stars.length);
  const reducedMotion = usePrefersReducedMotion();
  if (count < 2 || reducedMotion) return null;
  return (
    <button
      className="chronicle-play"
      onClick={() => {
        const { commands } = store.getState();
        commands.requestPanelClose();
        commands.startCinematicTour(performance.now());
      }}
      type="button"
    >
      <PlayIcon size={16} />
      처음 본 밤부터 다시 보기
    </button>
  );
}

/**
 * The archive told from its first night: the sky goes dark, and every film
 * catches light in the order it was watched while its year goes by. The scene
 * does the lighting; this is the words over it, and the way out.
 */
export function ChroniclePlayer({ store }: { store: ArchiveStoreApi }) {
  const tour = useStore(store, (state) => state.runtime.cinematicTour);
  const stars = useStore(store, (state) => state.persisted.stars);
  const chronicle = useMemo(
    () => buildChronicle(stars, CHRONICLE_FIRST_LIGHT, CHRONICLE_LAST_LIGHT),
    [stars],
  );
  const playing = tour !== null;
  const stop = () => store.getState().commands.stopCinematicTour();
  useBackToClose(playing, stop);

  const wordsRef = useRef<HTMLSpanElement>(null);
  const closingRef = useRef<HTMLSpanElement>(null);
  const innerRef = useRef<HTMLSpanElement>(null);
  const yearRef = useRef<HTMLSpanElement>(null);
  const titleRef = useRef<HTMLSpanElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);
  const trackRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (tour === null) return undefined;
    const root = document.documentElement;
    root.dataset.chronicle = 'true';
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') store.getState().commands.stopCinematicTour();
    };
    document.addEventListener('keydown', handleKey);

    let frame = 0;
    let told = -1;
    const show = (element: HTMLElement | null, visible: boolean) => {
      if (element !== null) element.dataset.shown = String(visible);
    };
    // Written straight to the page: a state update per film would re-render
    // the player hundreds of times in seven seconds.
    const tell = () => {
      const seconds = (performance.now() - tour.startedAtMs) / 1_000;
      show(wordsRef.current, seconds < HOOK_UNTIL - 0.5);
      show(innerRef.current, seconds > chronicle.from - 0.4 && seconds < chronicle.to + 0.6);
      show(closingRef.current, seconds > chronicle.to + 1);
      const { count, work } = chronicleMoment(chronicle, seconds);
      if (count !== told) {
        told = count;
        const current = work ?? chronicle.works[0];
        if (current !== undefined) {
          yearRef.current!.textContent = current.watchedDate.slice(0, 4);
          titleRef.current!.textContent = current.title;
          countRef.current!.textContent = `${Math.max(count, 1)}번째 별`;
        }
        for (const bar of trackRef.current?.children ?? []) {
          (bar as HTMLElement).dataset.lit = String(Number((bar as HTMLElement).dataset.at) < count);
        }
      }
      frame = requestAnimationFrame(tell);
    };
    tell();
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKey);
      delete root.dataset.chronicle;
    };
  }, [chronicle, store, tour]);

  if (!playing) return null;
  const bars = Math.min(BARS, chronicle.works.length);
  const first = chronicle.works[0]?.watchedDate.slice(0, 4);
  const last = chronicle.works.at(-1)?.watchedDate.slice(0, 4);

  return (
    <button aria-label="연대기 그만 보기" className="chronicle" onClick={stop} type="button">
      <span className="chronicle-words" ref={wordsRef}>
        내가 본 영화가
        <br />
        밤하늘이 된 순서
      </span>
      <span className="chronicle-inner" data-shown="false" ref={innerRef}>
        <span className="chronicle-year" ref={yearRef} />
        <span className="chronicle-line">
          <span className="chronicle-title" ref={titleRef} />
          <span className="chronicle-count" ref={countRef} />
        </span>
        <span className="chronicle-track" ref={trackRef}>
          {Array.from({ length: bars }, (_, bar) => {
            const at = Math.floor((bar * chronicle.works.length) / bars);
            return (
              <i
                data-at={at}
                key={bar}
                style={{ '--hue': GENRE_STAR_HUES[chronicle.works[at]!.genre] } as CSSProperties}
              />
            );
          })}
        </span>
      </span>
      <span className="chronicle-words" data-shown="false" ref={closingRef}>
        {chronicle.works.length}편의 밤하늘
        <small>{first === last ? `${first}년` : `${first}년부터 ${last}년까지`}</small>
      </span>
    </button>
  );
}
