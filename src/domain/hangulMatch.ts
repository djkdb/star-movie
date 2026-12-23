const SYLLABLE_BASE = 0xac00;
const SYLLABLE_END = 0xd7a3;
const FINALS = 28;
const VOWELS = 21;
const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';

function initialOf(char: string): string | null {
  const code = char.charCodeAt(0);
  if (code < SYLLABLE_BASE || code > SYLLABLE_END) return null;
  return INITIALS[Math.floor((code - SYLLABLE_BASE) / (VOWELS * FINALS))] ?? null;
}

/** Whether a syllable still being typed (`새`) could become this one (`생`). */
function couldBecome(typed: string, char: string): boolean {
  const from = typed.charCodeAt(0) - SYLLABLE_BASE;
  const to = char.charCodeAt(0) - SYLLABLE_BASE;
  if (from < 0 || to < 0 || from > SYLLABLE_END - SYLLABLE_BASE || to > SYLLABLE_END - SYLLABLE_BASE) {
    return false;
  }
  return from % FINALS === 0 && Math.floor(from / FINALS) === Math.floor(to / FINALS);
}

/** What two spellings of one title have in common: no spaces, marks or case. */
export function looseText(value: string): string {
  return value
    .normalize('NFC')
    .toLocaleLowerCase('und')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * Where a query sits in a title, read the way Korean is typed: `ㄱㅅㅊ` finds
 * 기생충, and so does `기새` while the second syllable is still being composed.
 * Both sides must already be loose text. Returns -1 when it is not there.
 */
export function hangulIndexOf(text: string, query: string): number {
  if (query.length === 0 || query.length > text.length) return -1;
  for (let start = 0; start <= text.length - query.length; start += 1) {
    let at = 0;
    while (at < query.length) {
      const typed = query[at]!;
      const char = text[start + at]!;
      const matches = typed === char
        || (INITIALS.includes(typed) && initialOf(char) === typed)
        || (at === query.length - 1 && couldBecome(typed, char));
      if (!matches) break;
      at += 1;
    }
    if (at === query.length) return start;
  }
  return -1;
}
