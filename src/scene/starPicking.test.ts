import { describe, expect, it } from 'vitest';

import { isTap, STAR_HIT_RADIUS_MIN, starHitRadius, TAP_MAX_MS, TAP_SLOP_PX } from './starPicking';

const press = { x: 100, y: 100, at: 1_000 };
const at = (x: number, y: number, pointerType = 'touch') => ({ clientX: x, clientY: y, pointerType });

describe('star picking', () => {
  it('opens on a finger that lifts about where it landed', () => {
    expect(isTap(press, at(104, 97), 1_200)).toBe(true);
    expect(isTap(press, at(100, 100, 'pen'), 1_200)).toBe(true);
  });

  it('is not fooled by a drag across the sky or a long hold', () => {
    expect(isTap(press, at(100 + TAP_SLOP_PX + 1, 100), 1_200)).toBe(false);
    expect(isTap(press, at(100, 100), 1_000 + TAP_MAX_MS + 1)).toBe(false);
  });

  it('leaves the mouse to onClick, and ignores a lift with no press', () => {
    expect(isTap(press, at(100, 100, 'mouse'), 1_100)).toBe(false);
    expect(isTap(null, at(100, 100), 1_100)).toBe(false);
  });

  it('never lets the smallest star shrink below a fingertip', () => {
    expect(starHitRadius(0.1)).toBe(STAR_HIT_RADIUS_MIN);
    expect(starHitRadius(2)).toBeGreaterThan(2);
  });
});
