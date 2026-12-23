import ReactThreeTestRenderer from '@react-three/test-renderer';
import { describe, expect, it, vi } from 'vitest';

import type { ArchivedStar } from '../domain/models';
import { ArchivedEmberRing, EMBER_ORBIT_FLATTENING } from './BlackholeEmbers';
import {
  EMBER_ORBIT_MAX_RADIUS,
  EMBER_ORBIT_MIN_RADIUS,
  SKY_BLACKHOLE_CENTER,
} from './blackholeModel';
import { infallPoint } from './InfallStreak';
import { VisibilityClock } from './VisibilityClock';

function archivedWork(id: string, title: string): ArchivedStar {
  return {
    id,
    title,
    normalizedTitle: title.toLowerCase(),
    genre: 'SF',
    rating: 4,
    review: '',
    watchedDate: '2025-01-01',
    director: 'Director',
    normalizedDirector: 'director',
    position: { x: 0, y: 0, z: 0 },
    createdAt: '2025-01-01T00:00:00.000Z',
    discardedAt: '2025-02-01T00:00:00.000Z',
  };
}

describe('black hole archive presence', () => {
  it('orbits one genre-tinted ember per archived work', async () => {
    const works = [
      archivedWork('10000000-0000-4000-8000-000000000001', 'Moon'),
      archivedWork('10000000-0000-4000-8000-000000000002', 'Sunshine'),
      archivedWork('10000000-0000-4000-8000-000000000003', 'Coherence'),
    ];
    const renderer = await ReactThreeTestRenderer.create(
      <VisibilityClock>
        <ArchivedEmberRing archivedWorks={works} onOpenArchive={vi.fn()} reducedMotion={false} />
      </VisibilityClock>,
    );
    await renderer.advanceFrames(3, 0.2);

    const embers = renderer.scene.findAll(
      (node) => node.props.name === 'blackhole-ember',
    );
    expect(embers).toHaveLength(3);

    for (const ember of embers) {
      const { position } = ember.instance as { position: { x: number; y: number } };
      const planarRadius = Math.hypot(position.x, position.y / EMBER_ORBIT_FLATTENING);
      expect(planarRadius).toBeGreaterThanOrEqual(EMBER_ORBIT_MIN_RADIUS - 1e-6);
      expect(planarRadius).toBeLessThanOrEqual(EMBER_ORBIT_MAX_RADIUS + 1e-6);
    }

    await renderer.unmount();
  });

  it('sends a work to where the black hole is, and brings it back the same way', () => {
    const origin = { x: 12, y: -4, z: 9 };
    expect(infallPoint(origin, 0, 2).x).toBeCloseTo(origin.x);
    expect(infallPoint(origin, 0, 2).y).toBeCloseTo(origin.y);
    expect(infallPoint(origin, 0, 2).z).toBeCloseTo(origin.z);
    // It used to fall toward a spot with nothing in it.
    const end = infallPoint(origin, 1, 2);
    expect(end.x).toBeCloseTo(SKY_BLACKHOLE_CENTER.x);
    expect(end.y).toBeCloseTo(SKY_BLACKHOLE_CENTER.y);
    expect(end.z).toBeCloseTo(SKY_BLACKHOLE_CENTER.z);
  });
});
