import { useMemo, type CSSProperties } from 'react';
import { useStore } from 'zustand';

import type { Star } from '../domain/models';
import { GENRE_STAR_HUES } from '../scene/starVisualModel';
import type { ArchiveStoreApi } from '../store/archiveStore';
import { selectActiveConstellations } from '../store/selectors';
import { EmptyState } from './EmptyState';

const WIDTH = 112;
const HEIGHT = 64;
const INSET = 11;

/** The figure as it hangs in the sky, flattened onto a card. */
function Figure({ stars, color }: { stars: readonly Star[]; color: string }) {
  const points = useMemo(() => {
    const xs = stars.map(({ position }) => position.x);
    const ys = stars.map(({ position }) => -position.y);
    const [left, top] = [Math.min(...xs), Math.min(...ys)];
    const spanX = Math.max(Math.max(...xs) - left, 0.001);
    const spanY = Math.max(Math.max(...ys) - top, 0.001);
    // One scale for both axes, or the shape stops being the one overhead.
    const scale = Math.min((WIDTH - INSET * 2) / spanX, (HEIGHT - INSET * 2) / spanY);
    return stars.map(({ genre, rating }, index) => ({
      x: WIDTH / 2 + (xs[index]! - left - spanX / 2) * scale,
      y: HEIGHT / 2 + (ys[index]! - top - spanY / 2) * scale,
      hue: GENRE_STAR_HUES[genre],
      size: 1.5 + rating * 0.38,
    }));
  }, [stars]);
  return (
    <svg aria-hidden="true" className="constellation-figure" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      <polyline
        fill="none"
        points={points.map(({ x, y }) => `${x},${y}`).join(' ')}
        stroke={color}
        strokeOpacity="0.55"
        strokeWidth="1"
      />
      {points.map(({ x, y, hue, size }, index) => (
        <g key={index}>
          <circle cx={x} cy={y} fill={hue} opacity="0.28" r={size * 2.1} />
          <circle cx={x} cy={y} fill="#fff" r={size * 0.72} />
        </g>
      ))}
    </svg>
  );
}

export function ConstellationShelf({ store }: { store: ArchiveStoreApi }) {
  const constellations = useStore(store, (state) => state.persisted.constellations);
  const stars = useStore(store, (state) => state.persisted.stars);
  const drawn = useMemo(
    () => selectActiveConstellations(constellations, stars),
    [constellations, stars],
  );
  const byId = useMemo(() => new Map(stars.map((star) => [star.id, star])), [stars]);

  return (
    <section aria-labelledby="constellation-list-heading">
      <h3 className="shelf-heading" id="constellation-list-heading">이어 둔 별자리</h3>
      {drawn.length === 0 ? (
        <EmptyState
          hint="별 두 개를 고르면 사이에 선이 그어져요."
          title="아직 이어 둔 별자리가 없어요"
          variant="constellation"
        />
      ) : (
        <ul className="constellation-shelf">
          {drawn.map((constellation, index) => (
            <li
              className="stagger-in"
              key={constellation.id}
              style={{ '--stagger-i': Math.min(index, 12) } as CSSProperties}
            >
              <button
                aria-label={`${constellation.name} (${constellation.activeStarCount})`}
                onClick={() => store.getState().commands.requestCameraFocus({
                  type: 'constellation',
                  constellationId: constellation.id,
                })}
                type="button"
              >
                <Figure
                  color={constellation.color}
                  stars={constellation.activeStarIds.flatMap((id) => byId.get(id) ?? [])}
                />
                <span className="constellation-name">{constellation.name}</span>
                <span className="constellation-count">별 {constellation.activeStarCount}개</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
