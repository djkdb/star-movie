import type { ThreeEvent } from '@react-three/fiber';

/** Generous enough for a fingertip that never holds perfectly still. */
export const TAP_SLOP_PX = 12;
export const TAP_MAX_MS = 700;

/**
 * How much larger than the sun its clickable sphere is. The visible disc is a
 * few pixels across from the home view, far below what a finger can hit.
 */
export const STAR_HIT_RADIUS_SCALE = 3;
export const STAR_HIT_RADIUS_MIN = 2.4;

export function starHitRadius(visibleRadius: number): number {
  return Math.max(visibleRadius * STAR_HIT_RADIUS_SCALE, STAR_HIT_RADIUS_MIN);
}

export interface PointerPress {
  x: number;
  y: number;
  at: number;
}

export function readPress(event: ThreeEvent<PointerEvent>): PointerPress {
  return { x: event.clientX, y: event.clientY, at: performance.now() };
}

/**
 * Whether a pointer-up should open the star.
 *
 * Touch cannot rely on `onClick`: the trackball controls call preventDefault()
 * on the underlying touch events, and a browser only synthesises a click when
 * the touch sequence goes unprevented — so on a phone the click never arrives.
 * A mouse still opens the card through `onClick`; acting on both would select
 * twice, so only touch and pen are resolved here.
 */
export function isTap(
  press: PointerPress | null,
  event: Pick<ThreeEvent<PointerEvent>, 'clientX' | 'clientY' | 'pointerType'>,
  now: number = performance.now(),
): boolean {
  if (press === null || event.pointerType === 'mouse') return false;
  return Math.hypot(event.clientX - press.x, event.clientY - press.y) <= TAP_SLOP_PX
    && now - press.at <= TAP_MAX_MS;
}
