import { describe, expect, it } from 'vitest';

import { chooseLabels, estimateLabelWidth, labelText, type LabelCandidate } from './skyLabelModel';

const AREA = { left: 10, right: 380, top: 60, bottom: 740 };
const at = (id: string, x: number, y: number, weight: number): LabelCandidate => ({
  id, x, y, weight, radius: 5, width: 60,
});

describe('which films say their names', () => {
  it('lets the heaviest speak and keeps the rest from talking over it', () => {
    expect(chooseLabels([at('a', 100, 200, 1), at('b', 120, 205, 5), at('c', 300, 400, 2)], AREA, 5))
      .toEqual(['b', 'c']);
  });

  it('stops at the limit and stays inside the frame', () => {
    const many = Array.from({ length: 9 }, (_, index) => at(String(index), 200, 100 + index * 60, index));
    expect(chooseLabels(many, AREA, 3)).toHaveLength(3);
    expect(chooseLabels([at('edge', 12, 200, 9), at('dock', 200, 735, 9)], AREA, 5)).toEqual([]);
  });

  it('is never written across another star', () => {
    const below = { id: 'other', x: 100, y: 222, radius: 5 };
    expect(chooseLabels([at('a', 100, 200, 1)], AREA, 5, [below])).toEqual([]);
    // Its own star does not count.
    expect(chooseLabels([at('a', 100, 200, 1)], AREA, 5, [at('a', 100, 200, 1)])).toEqual(['a']);
  });

  it('cuts only titles too long to read at a glance', () => {
    expect(labelText('기생충')).toBe('기생충');
    expect(labelText('오늘 밤, 세계에서 이 사랑이 사라진다 해도')).toBe('오늘 밤, 세계에서 이 사…');
    expect(estimateLabelWidth('기생충', 12)).toBeGreaterThan(estimateLabelWidth('abc', 12));
  });
});
