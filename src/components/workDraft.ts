import { todayLocalDate } from '../domain/memoryLane';

export type FormField = 'title' | 'genre' | 'rating' | 'review' | 'watchedDate' | 'director';

export type WorkDraft = Record<FormField, string> & {
  watchedWith: string;
  emotion: string;
};

const DRAFT_KEY = 'space-movie-archive:unfinished-record';

/**
 * A fresh draft. 감상일 starts on today because that is what it almost always
 * is — a film is logged the night it is watched — and leaving it blank made a
 * required field out of a near-certainty, one more thing standing between a
 * first-time visitor and their first star.
 */
export function createEmptyDraft(today: Date = new Date()): WorkDraft {
  return {
    title: '',
    genre: '',
    rating: '',
    review: '',
    watchedDate: todayLocalDate(today),
    director: '',
    watchedWith: '',
    emotion: '',
  };
}

/** Whether anything here would be missed; the pre-filled date would not. */
export function hasWriting(draft: WorkDraft): boolean {
  return Object.entries(draft).some(([field, value]) =>
    field !== 'watchedDate' && value.trim() !== '');
}

/**
 * The half-written record, kept across the app being closed. Phones drop a
 * tab's memory the moment you leave to look something up, and in-app browsers
 * do it eagerly; coming back to an empty form is how a record is given up on.
 */
export function readSavedDraft(): WorkDraft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (raw === null) return null;
    const saved: unknown = JSON.parse(raw);
    if (typeof saved !== 'object' || saved === null) return null;
    const draft = createEmptyDraft();
    for (const field of Object.keys(draft) as (keyof WorkDraft)[]) {
      const value = (saved as Record<string, unknown>)[field];
      if (typeof value === 'string') draft[field] = value;
    }
    return hasWriting(draft) ? draft : null;
  } catch {
    return null;
  }
}

export function saveDraft(draft: WorkDraft): void {
  try {
    if (hasWriting(draft)) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // The draft still lives on screen; only surviving a restart is lost.
  }
}
