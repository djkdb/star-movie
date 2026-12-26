import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { useStore } from 'zustand';

import type { Star } from '../domain/models';
import { formatWatchedDate } from '../domain/watchedDateText';
import { GENRE_STAR_HUES } from '../scene/starVisualModel';
import { compareByWatchedDate } from '../store/archiveIndex';
import type { ArchiveStoreApi } from '../store/archiveStore';
import { ChronicleButton } from './ChroniclePlayer';

/** Below this many a line is a line, not a pattern; the bands stay narrow. */
const MAX_LINE_WIDTH = 15;

interface YearMark {
  year: string;
  at: number;
}

function drawSpectrum(
  canvas: HTMLCanvasElement,
  works: readonly Star[],
  shown: (work: Star) => boolean,
  focused: number | null,
): void {
  const context = canvas.getContext('2d');
  if (context === null) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width === 0 || height === 0) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.scale(ratio, ratio);
  context.clearRect(0, 0, width, height);
  context.globalCompositeOperation = 'lighter';

  const slot = width / Math.max(works.length, 1);
  const line = Math.min(MAX_LINE_WIDTH, Math.max(1.2, slot * 0.34));
  // Light adds up here, so once lines crowd closer than they are wide each has
  // to carry less of it. Unscaled, three hundred films burned out to white.
  const lineShare = Math.min(1, slot / line);
  works.forEach((work, index) => {
    const x = (index + 0.5) * slot;
    const lit = shown(work);
    const near = focused === null ? 0 : Math.exp(-(((index - focused) / 1.1) ** 2));
    const strength = (lit ? 0.24 + work.rating * 0.15 : 0.07)
      * (focused === null || near > 0.5 ? 1 : 0.4);
    const hue = GENRE_STAR_HUES[work.genre];

    // The light it spreads, then the line itself. A better film burns wider.
    const spread = Math.max(slot * 1.7, 7) * (0.55 + work.rating * 0.16);
    const glowShare = Math.min(1, (slot * 2.4) / spread);
    const glow = context.createLinearGradient(x - spread, 0, x + spread, 0);
    glow.addColorStop(0, `${hue}00`);
    glow.addColorStop(0.5, `${hue}${Math.round(strength * 118 * glowShare).toString(16).padStart(2, '0')}`);
    glow.addColorStop(1, `${hue}00`);
    context.fillStyle = glow;
    context.fillRect(x - spread, 0, spread * 2, height);

    context.globalAlpha = Math.min(1, strength * lineShare + near * 0.5);
    context.fillStyle = hue;
    context.fillRect(x - line / 2, 0, line, height);
    if (lit && work.rating >= 4) {
      context.globalAlpha = Math.min(1, 0.34 * lineShare * lineShare + near * 0.6) * (focused === null || near > 0.5 ? 1 : 0.4);
      context.fillStyle = '#ffffff';
      context.fillRect(x - line * 0.16, 0, Math.max(0.8, line * 0.32), height);
    }
    context.globalAlpha = 1;
  });
}

export interface SpectrumProps {
  store: ArchiveStoreApi;
}

/**
 * Everything watched so far as one band of light. A star's spectrum is how
 * astronomers tell what it is made of; this is the same reading taken of a
 * person — one line for each film in the order they were watched, in the colour
 * its genre burns, brighter the more it was loved.
 */
export function Spectrum({ store }: SpectrumProps) {
  const stars = useStore(store, (state) => state.persisted.stars);
  const selectedGenres = useStore(store, (state) => state.runtime.selectedGenres);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [focused, setFocused] = useState<number | null>(null);

  const works = useMemo(() => [...stars].sort(compareByWatchedDate).reverse(), [stars]);
  const years = useMemo<YearMark[]>(() => {
    const marks: YearMark[] = [];
    works.forEach((work, index) => {
      const year = work.watchedDate.slice(0, 4);
      if (marks.at(-1)?.year !== year) marks.push({ year, at: index / works.length });
    });
    // Years watched thinly would print their labels over one another.
    return marks.filter((mark, index) => index === 0 || mark.at - marks[index - 1]!.at > 0.09);
  }, [works]);
  const shown = useCallback(
    (work: Star) => selectedGenres.size === 0 || selectedGenres.has(work.genre),
    [selectedGenres],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return undefined;
    const draw = () => drawSpectrum(canvas, works, shown, focused);
    draw();
    if (typeof ResizeObserver === 'undefined') return undefined;
    // A closed panel has no width yet, so the first real size arrives here.
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [focused, shown, works]);

  if (works.length === 0) return null;
  const current = focused === null ? null : works[focused] ?? null;

  const readPointer = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = (event.clientX - box.left) / Math.max(box.width, 1);
    setFocused(Math.min(works.length - 1, Math.max(0, Math.floor(at * works.length))));
  };
  const open = () => {
    if (current === null) return;
    store.getState().commands.openStar(current.id);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const from = focused ?? works.length - 1;
    const next = {
      ArrowLeft: from - (focused === null ? 0 : 1),
      ArrowRight: from + (focused === null ? 0 : 1),
      Home: 0,
      End: works.length - 1,
    }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      setFocused(Math.min(works.length - 1, Math.max(0, next)));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      open();
    }
  };

  return (
    <section aria-labelledby="spectrum-heading" className="spectrum">
      <div className="section-heading">
        <h3 id="spectrum-heading">나의 스펙트럼</h3>
        <span>본 순서대로, 장르의 빛깔로</span>
      </div>
      <div
        aria-label="본 순서대로 늘어선 작품. 좌우 화살표로 고르고 Enter로 별을 찾아갑니다."
        aria-valuemax={works.length}
        aria-valuemin={1}
        aria-valuenow={(focused ?? works.length - 1) + 1}
        aria-valuetext={current === null
          ? `${works.length}편`
          : `${formatWatchedDate(current.watchedDate)}, ${current.title}`}
        className="spectrum-band"
        onBlur={() => setFocused(null)}
        onKeyDown={handleKeyDown}
        onPointerDown={readPointer}
        onPointerLeave={(event) => { if (event.pointerType === 'mouse') setFocused(null); }}
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse' || event.buttons > 0) readPointer(event);
        }}
        onClick={(event) => { if ((event.nativeEvent as globalThis.PointerEvent).pointerType === 'mouse') open(); }}
        role="slider"
        tabIndex={0}
      >
        <canvas aria-hidden="true" ref={canvasRef} />
      </div>
      <div aria-hidden="true" className="spectrum-years">
        {years.map(({ year, at }) => (
          <span key={year} style={{ left: `${at * 100}%` }}>{year}</span>
        ))}
      </div>
      {current === null ? (
        <p className="spectrum-caption">빛줄기를 짚으면 그 밤의 작품이 나와요</p>
      ) : (
        <button className="spectrum-caption is-reading" onClick={open} type="button">
          <i style={{ background: GENRE_STAR_HUES[current.genre] }} />
          <b>{current.title}</b>
          <span>{formatWatchedDate(current.watchedDate)}</span>
        </button>
      )}
      <ChronicleButton store={store} />
    </section>
  );
}
