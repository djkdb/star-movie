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

  it.each([
    // 허, 카스, 쏘, 인터스텔라 — nothing closes these.
    ['Her', 'Her가'], ['Cars', 'Cars가'], ['Saw', 'Saw가'], ['Interstellar', 'Interstellar가'],
    ['The Matrix', 'The Matrix가'], ['Frozen II', 'Frozen II가'],
    // 업, 블랙, 플래닛, 에일리언, 소울, 킹콩
    ['Up', 'Up이'], ['Black', 'Black이'], ['Planet', 'Planet이'], ['Alien', 'Alien이'],
    ['Soul', 'Soul이'], ['King Kong', 'King Kong이'],
    // A silent e hides the consonant: 홈, 웨일, 리틀.
    ['Home', 'Home이'], ['The Whale', 'The Whale이'], ['Little', 'Little이'],
    // 히트, 로스트, 라이프, 미 — a stop after a long vowel or a consonant opens up.
    ['Heat', 'Heat가'], ['Lost', 'Lost가'], ['Life', 'Life가'], ['Me', 'Me가'],
  ])('says %s as a word, the way it is spoken in Korean', (title, expected) => {
    expect(josa(title, '이가')).toBe(expected);
  });

  it('reads initials by their letter names, where only L, M and N close', () => {
    expect(josa('E.T.', '이가')).toBe('E.T.가');
    expect(josa('WALL-E', '이가')).toBe('WALL-E가');
    expect(josa('FM', '이가')).toBe('FM이');
    // 아르, 에스, 엑스, 제트 all end in a vowel, whatever they look like.
    for (const letter of ['R', 'S', 'X', 'Z']) expect(endsWithConsonant(letter)).toBe(false);
    for (const letter of ['L', 'M', 'N']) expect(endsWithConsonant(letter)).toBe(true);
  });

  it('reads a sequel numeral as its number', () => {
    expect(josa('Rocky III', '이가')).toBe('Rocky III이');
    expect(josa('Rocky IV', '이가')).toBe('Rocky IV가');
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
    expect(quotedTitle('그녀 (Her)', '을를')).toBe('『그녀 (Her)』를');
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
