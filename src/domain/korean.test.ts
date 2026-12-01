import { describe, expect, it } from 'vitest';

import { endsWithConsonant, josa, particleFor, quotedTitle } from './korean';

describe('Korean particle agreement', () => {
  it('reads the final consonant out of a Hangul syllable', () => {
    expect(josa('기생충', '이가')).toBe('기생충이');
    expect(josa('라라랜드', '이가')).toBe('라라랜드가');
    expect(josa('인셉션', '을를')).toBe('인셉션을');
    expect(josa('기생충', '은는')).toBe('기생충은');
    expect(josa('컨택트', '은는')).toBe('컨택트는');
  });

  it('reads a Latin title by the Korean names of its letters', () => {
    // Her ends in 아르, Up in 피 — the letter name decides, not the letter.
    expect(josa('Her', '이가')).toBe('Her이');
    expect(josa('Up', '이가')).toBe('Up가');
    expect(josa('Saw', '을를')).toBe('Saw를');
    expect(josa('Cars', '을를')).toBe('Cars을');
  });

  it('reads a title ending in a digit the way it is said aloud', () => {
    // 1917 ends in 칠, 2046 in 육, 다이 하드 2 in 이.
    expect(josa('1917', '이가')).toBe('1917이');
    expect(josa('2046', '이가')).toBe('2046이');
    expect(josa('다이 하드 2', '이가')).toBe('다이 하드 2가');
    expect(josa('토이 스토리 4', '이가')).toBe('토이 스토리 4가');
  });

  it('agrees with the title, not with the bracket around it', () => {
    expect(quotedTitle('기생충', '이가')).toBe('『기생충』이');
    expect(quotedTitle('라라랜드', '이가')).toBe('『라라랜드』가');
    expect(quotedTitle('그녀 (Her)', '을를')).toBe('『그녀 (Her)』을');
  });

  it('falls back to the vowel form when there is nothing to agree with', () => {
    expect(endsWithConsonant('!!')).toBeNull();
    expect(endsWithConsonant('')).toBeNull();
    expect(particleFor('', '이가')).toBe('가');
    expect(particleFor('***', '을를')).toBe('를');
  });

  it('covers every pair', () => {
    expect(particleFor('별', '와과')).toBe('과');
    expect(particleFor('바다', '와과')).toBe('와');
  });
});
