import { describe, expect, it } from 'vitest';

import { wrapWords } from './starCard';

/** Every character one unit wide. */
const measure = (text: string) => [...text].length;

describe('wrapWords', () => {
  it('breaks between words, never through one that fits', () => {
    expect(wrapWords(measure, '인연이라는 말을 오래 생각했다', 9)).toEqual(['인연이라는 말을', '오래 생각했다']);
  });

  it('breaks inside a word only when it is longer than the line', () => {
    expect(wrapWords(measure, '아 지금은맞고그때는틀리다', 5)).toEqual(['아', '지금은맞고', '그때는틀리', '다']);
    expect(wrapWords(measure, '   ', 5)).toEqual([]);
  });
});
