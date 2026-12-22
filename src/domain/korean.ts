/**
 * Korean particle agreement.
 *
 * A Korean particle changes shape depending on whether the word before it ends
 * in a consonant: 기생충**이**, but 라라랜드**가**. Software that cannot be
 * bothered writes "이(가)", and every Korean reader knows on sight that a
 * machine wrote the sentence. This app puts film titles into sentences
 * constantly, so it does the agreement properly instead.
 *
 * Titles are not all Hangul, so three alphabets have to be read:
 *   - Hangul syllables carry their final consonant in the code point itself.
 *   - Digits are read aloud (1 → 일, 2 → 이), and the reading decides.
 *   - Latin titles are said as words, not spelled out: Up is 업, Her is 허.
 *     Only initials (E.T., BTS) are read letter by letter.
 * Anything else — a closing bracket, a quote mark, a space — is skipped, so
 * 『기생충』 agrees on 충 rather than on 』.
 */

/** Jongseong index of a Hangul syllable, or null if the character is not one. */
function finalConsonantIndex(character: string): number | null {
  const code = character.codePointAt(0);
  if (code === undefined) return null;
  if (code < 0xac00 || code > 0xd7a3) return null;
  return (code - 0xac00) % 28;
}

/**
 * Latin letters whose Korean name ends in a consonant: L 엘, M 엠, N 엔. Every
 * other name ends in a vowel, including the ones that do not look it in
 * English — R 아르, S 에스, X 엑스, Z 제트.
 */
const CLOSED_LETTER_NAMES = new Set(['l', 'm', 'n']);

/** Sequel numerals read as numbers: 삼, 육, 칠, 팔 close; II, IV and IX do not. */
const CLOSED_ROMAN_NUMERALS = new Set(['III', 'VI', 'VII', 'VIII']);

/**
 * Whether an English word, as Korean writes it, ends in a consonant.
 *
 * Spelling only approximates sound, so this follows the regular cases of the
 * loanword rules rather than every exception: nasals and L always close
 * (Alien 에일리언, Soul 소울, King 킹), also behind a silent e (Home 홈, Whale
 * 웨일), and a stop closes after a short vowel (Up 업, Black 블랙, Planet 플래닛)
 * but gains a vowel after a long one (Heat 히트) or a consonant (Lost 로스트).
 */
function englishWordCloses(word: string): boolean {
  if (/(?:[lmn]|ng)$/.test(word)) return true;
  if (word.length >= 4 && /(?:[aeiouy][lmn]|[^aeiouy]l)e$/.test(word)) return true;
  if (/(?:ck|(?:oo|ee)p|ook)$/.test(word)) return true;
  return /(?:^|[^aeiouy])[aeiouy][ckpt]$/.test(word);
}

function latinCloses(word: string): boolean {
  if (CLOSED_ROMAN_NUMERALS.has(word)) return true;
  // One letter, or all capitals, is an initial and is read by its name.
  if (word === word.toUpperCase()) return CLOSED_LETTER_NAMES.has(word.at(-1)!.toLowerCase());
  return englishWordCloses(word.toLowerCase());
}

/** Digits read aloud: 영 일 삼 육 칠 팔 end in a consonant; 이 사 오 구 do not. */
const CLOSED_DIGITS = new Set(['0', '1', '3', '6', '7', '8']);

/**
 * Whether `word` ends in a consonant sound, deciding which half of a particle
 * pair follows it. Returns null when the word has nothing pronounceable in it,
 * so a caller can fall back rather than guess.
 */
export function endsWithConsonant(word: string): boolean | null {
  const characters = [...word];
  for (let index = characters.length - 1; index >= 0; index -= 1) {
    const character = characters[index]!;
    const jongseong = finalConsonantIndex(character);
    if (jongseong !== null) return jongseong !== 0;
    if (CLOSED_DIGITS.has(character)) return true;
    if (character >= '0' && character <= '9') return false;
    if (/[a-z]/i.test(character)) {
      const [latin] = /[a-z]+$/i.exec(characters.slice(0, index + 1).join(''))!;
      return latinCloses(latin);
    }
    // Brackets, quotes, spaces, punctuation: look past them to the real word.
  }
  return null;
}

/** Particle pairs, written as they are spoken: after a consonant, then after a vowel. */
const PARTICLE_PAIRS = {
  이가: ['이', '가'],
  을를: ['을', '를'],
  은는: ['은', '는'],
  와과: ['과', '와'],
} as const;

export type ParticlePair = keyof typeof PARTICLE_PAIRS;

/**
 * The particle that belongs after `word`. With nothing pronounceable to agree
 * with, the vowel form is returned: it is the gentler of the two to misread.
 */
export function particleFor(word: string, pair: ParticlePair): string {
  const [afterConsonant, afterVowel] = PARTICLE_PAIRS[pair];
  return endsWithConsonant(word) === true ? afterConsonant : afterVowel;
}

/** `word` with its agreeing particle attached — `josa('기생충', '이가')` → `기생충이`. */
export function josa(word: string, pair: ParticlePair): string {
  return `${word}${particleFor(word, pair)}`;
}

/**
 * A film title in corner brackets, with the particle that agrees with the
 * title itself rather than with the bracket: 『기생충』이, 『라라랜드』가.
 */
export function quotedTitle(title: string, pair: ParticlePair): string {
  return `『${title}』${particleFor(title, pair)}`;
}
