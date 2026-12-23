import { useEffect, useRef, useState } from 'react';

import type { Genre } from '../domain/models';
import { loadWorkCatalog, type CatalogWork } from '../domain/workCatalog';
import {
  buildMovieCreditsUrl,
  buildMovieSearchUrl,
  isTmdbConfigured,
  parseDirectorName,
  parseMovieSuggestions,
  type MovieSuggestion,
} from '../services/tmdbClient';

/** Wait after the last keystroke before querying, to spare the API and the UI. */
const DEBOUNCE_MS = 320;
/** Shorter queries match too much to be useful and waste requests. */
const MIN_QUERY_LENGTH = 2;

/** How many of the built-in works to offer; more than this is a list, not help. */
const CATALOG_LIMIT = 6;

/** One row of the title autocomplete, whichever source it came from. */
export interface WorkSuggestion {
  key: string;
  title: string;
  year: number | null;
  genre: Genre | null;
  /** Known at once for built-in works; looked up after picking for TMDB ones. */
  director: string | null;
  posterPath: string | null;
  tmdbId: number | null;
}

export interface WorkSuggestionsState {
  suggestions: readonly WorkSuggestion[];
  loading: boolean;
}

function fromMovie(movie: MovieSuggestion): WorkSuggestion {
  return { ...movie, key: `tmdb-${movie.tmdbId}`, director: null };
}

function fromCatalog(work: CatalogWork): WorkSuggestion {
  return { ...work, key: `catalog-${work.title}-${work.year}`, posterPath: null, tmdbId: null };
}

/**
 * Titles for what is being typed. TMDB answers when a key is configured; the
 * built-in catalogue answers otherwise — offline, without a key, and whenever
 * the search comes back empty — so the form always has something to offer for a
 * well-known work. Anything else is simply typed by hand.
 */
export function useMovieSuggestions(query: string): WorkSuggestionsState {
  const [state, setState] = useState<WorkSuggestionsState>({ suggestions: [], loading: false });
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    abortRef.current?.abort();
    const trimmed = query.trim();
    if (trimmed.length < (isTmdbConfigured() ? MIN_QUERY_LENGTH : 1)) {
      setState((current) => (
        current.suggestions.length === 0 && !current.loading
          ? current
          : { suggestions: [], loading: false }
      ));
      return undefined;
    }
    const controller = new AbortController();
    abortRef.current = controller;

    const askCatalog = async () => {
      const catalog = await loadWorkCatalog();
      if (controller.signal.aborted) return;
      setState({
        suggestions: catalog.search(trimmed, CATALOG_LIMIT).map(fromCatalog),
        loading: false,
      });
    };

    if (!isTmdbConfigured()) {
      void askCatalog().catch(() => undefined);
      return undefined;
    }

    setState((current) => ({ ...current, loading: true }));
    const timer = window.setTimeout(() => {
      fetch(buildMovieSearchUrl(trimmed), { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .then((json) => {
          if (controller.signal.aborted) return undefined;
          const found = parseMovieSuggestions(json);
          if (found.length === 0) return askCatalog();
          setState({ suggestions: found.map(fromMovie), loading: false });
          return undefined;
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') return;
          void askCatalog().catch(() => setState({ suggestions: [], loading: false }));
        });
    }, DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => () => abortRef.current?.abort(), []);

  return state;
}

/**
 * Resolves a picked movie's director via the credits endpoint. Returns null on
 * any failure so the caller can leave the director field for manual entry.
 */
export async function fetchMovieDirector(tmdbId: number): Promise<string | null> {
  try {
    const response = await fetch(buildMovieCreditsUrl(tmdbId));
    if (!response.ok) return null;
    return parseDirectorName(await response.json());
  } catch {
    return null;
  }
}
