import { hangulIndexOf, looseText } from './hangulMatch';
import type { Genre } from './models';
import { GENRES } from './models';

export interface CatalogWork {
  title: string;
  director: string;
  year: number;
  genre: Genre;
}

interface IndexedWork extends CatalogWork {
  looseTitle: string;
  looseAliases: readonly string[];
}

export interface WorkCatalog {
  search(query: string, limit: number): CatalogWork[];
  /** The one work a title names, helped by a year when two share the name. */
  identify(title: string, year?: number): CatalogWork | null;
}

function toWork({ title, director, year, genre }: IndexedWork): CatalogWork {
  return { title, director, year, genre };
}

export function parseWorkCatalog(text: string): WorkCatalog {
  const works: IndexedWork[] = [];
  const byName = new Map<string, IndexedWork[]>();
  for (const line of text.split('\n')) {
    const [title, names, director, year, genre] = line.split('|');
    if (title === undefined || names === undefined || director === undefined) continue;
    if (!(GENRES as readonly string[]).includes(genre ?? '')) continue;
    // `Face/Off` is one name; a slash only splits names long enough to be two.
    const aliases = names === 'Face/Off' ? [names] : names.split('/');
    const work: IndexedWork = {
      title,
      director,
      year: Number(year),
      genre: genre as Genre,
      looseTitle: looseText(title),
      looseAliases: aliases.map(looseText),
    };
    works.push(work);
    for (const name of new Set([work.looseTitle, ...work.looseAliases])) {
      byName.set(name, [...(byName.get(name) ?? []), work]);
    }
  }

  return {
    search(query, limit) {
      const loose = looseText(query);
      if (loose.length === 0) return [];
      return works
        .flatMap((work) => {
          const title = hangulIndexOf(work.looseTitle, loose);
          const alias = Math.min(...work.looseAliases.map((name) => {
            const at = name.indexOf(loose);
            return at === -1 ? Infinity : at;
          }));
          const at = title === -1 ? alias : title;
          if (at === Infinity) return [];
          // A name that begins with what was typed, then the shorter of two.
          return [{ work, rank: (at === 0 ? 0 : 1000) + work.looseTitle.length }];
        })
        .sort((left, right) => left.rank - right.rank || right.work.year - left.work.year)
        .slice(0, limit)
        .map(({ work }) => toWork(work));
    },
    identify(title, year) {
      const candidates = byName.get(looseText(title)) ?? [];
      if (year === undefined) return candidates.length === 1 ? toWork(candidates[0]!) : null;
      // Festivals and cinemas disagree about the year a film belongs to.
      const near = candidates.filter((work) => Math.abs(work.year - year) <= 1);
      return near.length === 1 ? toWork(near[0]!) : null;
    },
  };
}

let loading: Promise<WorkCatalog> | null = null;

/** The catalogue is only fetched once somebody starts typing a title. */
export function loadWorkCatalog(): Promise<WorkCatalog> {
  loading ??= import('./workCatalogData')
    .then(({ WORK_CATALOG_TEXT }) => parseWorkCatalog(WORK_CATALOG_TEXT))
    .catch((error: unknown) => {
      // One bad moment on the network should not cost the whole visit.
      loading = null;
      throw error;
    });
  return loading;
}
