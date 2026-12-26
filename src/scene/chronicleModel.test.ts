import { describe, expect, it } from 'vitest';

import type { Genre } from '../domain/models';
import { SKY_BLACKHOLE_CENTER } from './blackholeModel';
import {
  buildChronicle,
  CHRONICLE_FIRST_LIGHT,
  CHRONICLE_LAST_LIGHT,
  CHRONICLE_SECONDS,
  chronicleCameraAt,
  chronicleMoment,
} from './chronicleModel';
import { homePoseFor, STAR_FIELD_HEART } from './homeFraming';
import { cardOffset } from './CardFraming';

const work = (id: string, watchedDate: string, createdAt = '2026-01-01T00:00:00.000Z') => ({
  id, title: id, genre: '드라마' as Genre, watchedDate, createdAt,
});

describe('the chronicle', () => {
  it('tells the works in the order they were watched, quickening as it goes', () => {
    const chronicle = buildChronicle([
      work('셋', '2025-03-01'), work('하나', '2023-01-01'),
      work('넷', '2025-03-01', '2026-01-02T00:00:00.000Z'), work('둘', '2024-05-05'),
      work('다섯', '2025-12-24'),
    ], CHRONICLE_FIRST_LIGHT, CHRONICLE_LAST_LIGHT);

    expect(chronicle.works.map(({ id }) => id)).toEqual(['하나', '둘', '셋', '넷', '다섯']);
    const at = chronicle.works.map((entry) => entry.at);
    expect(at[0]).toBe(CHRONICLE_FIRST_LIGHT);
    expect(at.at(-1)).toBeCloseTo(CHRONICLE_LAST_LIGHT);
    const gaps = at.slice(1).map((time, index) => time - at[index]!);
    for (let index = 1; index < gaps.length; index += 1) {
      expect(gaps[index]!).toBeLessThan(gaps[index - 1]!);
    }
  });

  it('knows how far the story has got at any moment', () => {
    const chronicle = buildChronicle([work('가', '2024-01-01'), work('나', '2025-01-01')], 2, 6);
    expect(chronicleMoment(chronicle, 0)).toEqual({ count: 0, work: null });
    expect(chronicleMoment(chronicle, 2)).toMatchObject({ count: 1, work: { id: '가' } });
    expect(chronicleMoment(chronicle, 99)).toMatchObject({ count: 2, work: { id: '나' } });
    expect(chronicleMoment(buildChronicle([], 2, 6), 4)).toEqual({ count: 0, work: null });
    expect(buildChronicle([work('가', '2024-01-01')], 2, 6).works[0]!.at).toBeGreaterThan(2);
  });
});

describe.each([['upright', 9 / 16], ['wide', 16 / 9]])('its flight on an %s screen', (_, aspect) => {
  const home = homePoseFor(aspect);

  it('starts at the hole and ends with the whole sky', () => {
    const start = chronicleCameraAt(0, home).position;
    const away = Math.hypot(
      start.x - SKY_BLACKHOLE_CENTER.x,
      start.y - SKY_BLACKHOLE_CENTER.y,
      start.z - SKY_BLACKHOLE_CENTER.z,
    );
    expect(away).toBeCloseTo(395);
    expect(chronicleCameraAt(12, home)).toEqual(home);
    expect(chronicleCameraAt(CHRONICLE_SECONDS + 5, home))
      .toEqual(chronicleCameraAt(CHRONICLE_SECONDS, home));
    expect(chronicleCameraAt(Number.NaN, home)).toEqual(chronicleCameraAt(0, home));
  });

  it('never jumps, and never turns its back on the hole or the stars', () => {
    const frame = 1 / 30;
    let previous = chronicleCameraAt(0, home);
    for (let seconds = frame; seconds <= CHRONICLE_SECONDS; seconds += frame) {
      const { position, target } = chronicleCameraAt(seconds, home);
      const step = Math.hypot(
        position.x - previous.position.x,
        position.y - previous.position.y,
        position.z - previous.position.z,
      );
      expect(step).toBeLessThan(14);
      const look = { x: target.x - position.x, y: target.y - position.y, z: target.z - position.z };
      const hole = {
        x: SKY_BLACKHOLE_CENTER.x - position.x,
        y: SKY_BLACKHOLE_CENTER.y - position.y,
        z: SKY_BLACKHOLE_CENTER.z - position.z,
      };
      const cosine = (look.x * hole.x + look.y * hole.y + look.z * hole.z)
        / (Math.hypot(look.x, look.y, look.z) * Math.hypot(hole.x, hole.y, hole.z));
      expect(cosine).toBeGreaterThan(Math.cos((36 * Math.PI) / 180));
      previous = { position, target };
    }
  });
});

describe('home on an upright screen', () => {
  it('stands the hole above the stars instead of cutting it off at the edge', () => {
    const { position } = homePoseFor(390 / 844);
    const bearing = (to: { x: number; z: number }) =>
      Math.atan2(to.x - position.x, position.z - to.z);
    expect(Math.abs(bearing(SKY_BLACKHOLE_CENTER) - bearing(STAR_FIELD_HEART))).toBeLessThan(0.03);
  });

  it('leaves the desktop view as it was, and copes with no size at all', () => {
    expect(homePoseFor(16 / 9).position).toEqual({ x: 0, y: 0, z: 80 });
    expect(homePoseFor(Number.NaN).position).toEqual({ x: 0, y: 0, z: 80 });
  });
});

describe('making room for a card', () => {
  it('lifts the star above a sheet and slides it beside a side card', () => {
    const phone = { width: 390, height: 844 };
    expect(cardOffset(phone, { left: 8, right: 382, top: 420, width: 374 })).toEqual({ x: 0, y: 212 });
    const desk = { width: 1280, height: 760 };
    expect(cardOffset(desk, { left: 880, right: 1270, top: 300, width: 390 })).toEqual({ x: 200, y: 0 });
    expect(cardOffset(desk, null)).toEqual({ x: 0, y: 0 });
  });
});
