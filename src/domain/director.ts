/**
 * Not everyone knows who directed what they watched — least of all for a
 * drama — and the form used to refuse the record until they looked it up.
 *
 * What is stored is a readable name rather than an empty string, so the saved
 * document keeps the shape every earlier version of the app can read.
 */
export const UNKNOWN_DIRECTOR = '감독 미상';

export function isKnownDirector(director: string): boolean {
  return director !== UNKNOWN_DIRECTOR;
}
