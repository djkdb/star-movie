/**
 * Which films in view say their names.
 *
 * Without names the sky is a pretty scatter of dots: nothing in it tells
 * somebody looking over your shoulder that each one is a film. All of them at
 * once would be a page of text, so a handful speak at a time, never over one
 * another, and the choice wanders so that others get their turn.
 */

export interface LabelCandidate {
  id: string;
  /** Centre of the star on screen and its radius, in CSS pixels. */
  x: number;
  y: number;
  radius: number;
  /** Width the name would take, in CSS pixels. */
  width: number;
  /** Higher speaks first. */
  weight: number;
}

export interface LabelArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const LABEL_HEIGHT = 20;
const GAP = 6;
/** From this radius on screen a star is being visited, not glimpsed. */
export const NEAR_RADIUS = 44;
/** Clear of the corona, which reaches further the closer it is seen. */
const NEAR_GAP_SHARE = 0.3;
/** Breathing room between two names. */
const MARGIN_X = 14;
const MARGIN_Y = 12;

export function labelTop({ y, radius }: Pick<LabelCandidate, 'y' | 'radius'>): number {
  return y + radius * (radius > NEAR_RADIUS ? 1 + NEAR_GAP_SHARE : 1) + GAP;
}

function boxOf(candidate: LabelCandidate): LabelArea {
  const top = labelTop(candidate);
  return {
    left: candidate.x - candidate.width / 2,
    right: candidate.x + candidate.width / 2,
    top,
    bottom: top + LABEL_HEIGHT,
  };
}

function overlaps(a: LabelArea, b: LabelArea): boolean {
  return a.left < b.right + MARGIN_X
    && a.right > b.left - MARGIN_X
    && a.top < b.bottom + MARGIN_Y
    && a.bottom > b.top - MARGIN_Y;
}

/** A star in view, whether or not it gets to say its name. */
export type StarOnScreen = Pick<LabelCandidate, 'id' | 'x' | 'y' | 'radius'>;

function covers(box: LabelArea, star: StarOnScreen): boolean {
  const reach = Math.max(star.radius, 3);
  return star.x > box.left - reach && star.x < box.right + reach
    && star.y > box.top - reach && star.y < box.bottom + reach;
}

/**
 * Heaviest first, skipping any that would touch a name already chosen or be
 * written across another star.
 */
export function chooseLabels(
  candidates: readonly LabelCandidate[],
  area: LabelArea,
  limit: number,
  stars: readonly StarOnScreen[] = [],
): string[] {
  const chosen: string[] = [];
  const taken: LabelArea[] = [];
  for (const candidate of [...candidates].sort((a, b) => b.weight - a.weight)) {
    if (chosen.length >= limit) break;
    const box = boxOf(candidate);
    if (box.left < area.left || box.right > area.right
      || box.top < area.top || box.bottom > area.bottom) continue;
    if (taken.some((other) => overlaps(box, other))) continue;
    if (stars.some((star) => star.id !== candidate.id && covers(box, star))) continue;
    chosen.push(candidate.id);
    taken.push(box);
  }
  return chosen;
}

/** Long titles are cut at a length that still says which film it is. */
export function labelText(title: string): string {
  const letters = [...title];
  return letters.length > 15 ? `${letters.slice(0, 14).join('').trimEnd()}…` : title;
}

/** Near enough for laying out; measuring the DOM every frame is not worth it. */
export function estimateLabelWidth(text: string, fontPx: number): number {
  let ems = 0;
  for (const letter of text) ems += /[ᄀ-퟿豈-﫿]/u.test(letter) ? 0.92 : 0.56;
  return ems * fontPx;
}
