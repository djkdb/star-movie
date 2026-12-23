import type { PersistedStateV2, Star } from './models';
import { STARS_PER_TICKET } from './planetGacha';

export interface ArchiveMerge {
  candidate: PersistedStateV2;
  /** Works that were only in the incoming document. */
  addedCount: number;
}

/** The same evening with the same film, whichever device wrote it down. */
function eveningKey(star: Star): string {
  return `${star.normalizedTitle}::${star.watchedDate}`;
}

/**
 * Lays an incoming archive over the one already here. Someone who logged on a
 * phone and on a laptop has two halves of one archive; replacing either with
 * the other throws away evenings that exist nowhere else.
 *
 * Where both sides know a work, the one here wins — it is what the person is
 * looking at, and it may have been rewritten since the backup was taken.
 */
export function mergeArchives(
  current: Readonly<PersistedStateV2>,
  incoming: Readonly<PersistedStateV2>,
): ArchiveMerge {
  const candidate = structuredClone(current) as PersistedStateV2;
  const known = [...current.stars, ...current.blackholeArchive];
  const ids = new Set(known.map(({ id }) => id));
  const evenings = new Set(known.map(eveningKey));
  const isNew = (star: Star) => !ids.has(star.id) && !evenings.has(eveningKey(star));

  const stars = incoming.stars.filter(isNew);
  candidate.stars.push(...structuredClone(stars));
  candidate.blackholeArchive.push(
    ...structuredClone(incoming.blackholeArchive.filter(isNew)),
  );

  const active = new Set(candidate.stars.map(({ id }) => id));
  const drawn = new Set(current.constellations.map(({ id }) => id));
  for (const constellation of incoming.constellations) {
    if (drawn.has(constellation.id)) continue;
    const starIds = constellation.starIds.filter((id) => active.has(id));
    if (starIds.length < 2) continue;
    candidate.constellations.push({ ...structuredClone(constellation), starIds });
  }

  const wanted = new Set(candidate.watchlist.map(({ normalizedTitle }) => normalizedTitle));
  const wantedIds = new Set(candidate.watchlist.map(({ id }) => id));
  const wishes = incoming.watchlist.filter(
    (entry) => !wanted.has(entry.normalizedTitle) && !wantedIds.has(entry.id),
  );
  candidate.watchlist.push(...structuredClone(wishes).slice(0, 100 - candidate.watchlist.length));

  const planets = new Set(candidate.planetCollection.planets.map(({ id }) => id));
  candidate.planetCollection.planets.push(
    ...structuredClone(incoming.planetCollection.planets.filter(({ id }) => !planets.has(id))),
  );
  const pulls = candidate.planetCollection.planets.length;
  candidate.planetCollection.pullsPerformed = pulls;
  // Every planet was paid for with five works somewhere, so the count of works
  // ever added can never fall below what the planets on hand account for.
  candidate.planetCollection.lifetimeStarsAdded = Math.max(
    current.planetCollection.lifetimeStarsAdded + stars.length,
    pulls * STARS_PER_TICKET,
  );

  return { candidate, addedCount: stars.length };
}
