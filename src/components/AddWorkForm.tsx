import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useStore } from 'zustand';

import { isKnownDirector } from '../domain/director';
import { looseText } from '../domain/hangulMatch';
import { quotedTitle } from '../domain/korean';
import { todayLocalDate } from '../domain/memoryLane';
import { EMOTION_TAGS } from '../domain/models';
import { formatWatchedDate } from '../domain/watchedDateText';
import { loadWorkCatalog } from '../domain/workCatalog';
import {
  validateWorkInput,
  type WorkInput,
} from '../domain/workInputValidation';
import { isTmdbConfigured, posterUrl } from '../services/tmdbClient';
import type { ArchiveStoreApi, DomainError } from '../store/archiveStore';
import { BulkImport } from './BulkImport';
import { TmdbAttribution } from './TmdbAttribution';
import { GenrePicker, RatingPicker } from './WorkFields';
import { fetchMovieDirector, useMovieSuggestions, type WorkSuggestion } from './useMovieSuggestions';
import { ChevronIcon, FilmFrameIcon } from './icons';
import { keepStorage, remindToBackUp } from './safekeeping';
import {
  createEmptyDraft,
  readSavedDraft,
  saveDraft,
  type FormField,
  type WorkDraft,
} from './workDraft';

/** TMDB metadata attached when a work is picked from autocomplete. */
interface SelectedMovie {
  tmdbId: number;
  posterPath: string | null;
}

/**
 * How many previously-recorded directors are offered as one-tap chips. Enough
 * to cover the names a regular logger reaches for, few enough that the row
 * never becomes a second list to read.
 */
const RECENT_DIRECTOR_COUNT = 5;

type FieldErrors = Partial<Record<FormField, string>>;

/** Visual order, so "focus the first invalid field" means the topmost one. */
const FIELD_ORDER: readonly FormField[] = [
  'title',
  'genre',
  'rating',
  'watchedDate',
  'review',
  'director',
];

const FIELD_ERROR_MESSAGES: Record<FormField, string> = {
  title: '제목을 적어 주세요.',
  genre: '장르를 하나 골라 주세요.',
  rating: '별점을 눌러 주세요.',
  review: '감상평은 100자까지 적을 수 있어요.',
  watchedDate: '본 날을 골라 주세요.',
  director: '감독 이름은 200자까지 적을 수 있어요.',
};

function mapFieldErrors(
  fieldErrors: Partial<Record<string, string[]>>,
): FieldErrors {
  const mapped: FieldErrors = {};
  for (const field of FIELD_ORDER) {
    if ((fieldErrors[field]?.length ?? 0) > 0) {
      mapped[field] = FIELD_ERROR_MESSAGES[field];
    }
  }
  return mapped;
}

function createWorkInput(
  draft: WorkDraft,
  selected: SelectedMovie | null,
): WorkInput {
  return {
    title: draft.title,
    genre: draft.genre,
    rating: draft.rating === '' ? '' : Number(draft.rating),
    review: draft.review,
    watchedDate: draft.watchedDate,
    director: draft.director,
    ...(selected?.posterPath != null ? { posterPath: selected.posterPath } : {}),
    ...(selected !== null ? { tmdbId: selected.tmdbId } : {}),
    ...(draft.watchedWith.trim().length > 0 ? { watchedWith: draft.watchedWith } : {}),
    ...(draft.emotion.length > 0 ? { emotion: draft.emotion } : {}),
  };
}

function isValidationError(error: DomainError): error is Extract<DomainError, { code: 'VALIDATION' }> {
  return error.code === 'VALIDATION';
}

export interface AddWorkFormProps {
  store: ArchiveStoreApi;
}

export function AddWorkForm({ store }: AddWorkFormProps) {
  const stars = useStore(store, (state) => state.persisted.stars);
  const watchlistPrefill = useStore(store, (state) => state.runtime.watchlistPrefill);
  const appliedPrefillId = useRef<string | null>(null);
  const [restored, setRestored] = useState(() => readSavedDraft());
  const [draft, setDraft] = useState<WorkDraft>(() => restored ?? createEmptyDraft());
  const [errors, setErrors] = useState<FieldErrors>({});
  const [bulk, setBulk] = useState(false);
  const fieldRefs = useRef<Partial<Record<FormField, HTMLElement | null>>>({});

  // Autocomplete: suggestions for the current title, the pick's metadata, and
  // open/highlight state for the combobox dropdown.
  const [selectedMovie, setSelectedMovie] = useState<SelectedMovie | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [sheenActive, setSheenActive] = useState(false);
  const directorFetchToken = useRef(0);
  const { suggestions, loading } = useMovieSuggestions(suggestOpen ? draft.title : '');

  useEffect(() => {
    saveDraft(draft);
  }, [draft]);

  // A watchlist promotion arrives as a prefill: seed the draft once per entry
  // so the user only adds the rating, date and review to condense the nebula.
  useEffect(() => {
    if (watchlistPrefill === null) return;
    if (appliedPrefillId.current === watchlistPrefill.entryId) return;
    appliedPrefillId.current = watchlistPrefill.entryId;
    setBulk(false);
    setRestored(null);
    setDraft((current) => ({
      ...current,
      title: watchlistPrefill.title,
      genre: watchlistPrefill.genre,
    }));
    setSelectedMovie(
      watchlistPrefill.tmdbId === undefined
        ? null
        : {
            tmdbId: watchlistPrefill.tmdbId,
            posterPath: watchlistPrefill.posterPath ?? null,
          },
    );
    setSuggestOpen(false);
    setActiveIndex(-1);
  }, [watchlistPrefill]);

  // Most recently recorded first: the director you are logging again is far
  // more likely to be the one from last night than the one from last spring.
  const recentDirectors = useMemo(() => {
    const byNormalizedName = new Map<string, string>();
    for (const star of [...stars].reverse()) {
      if (isKnownDirector(star.director) && !byNormalizedName.has(star.normalizedDirector)) {
        byNormalizedName.set(star.normalizedDirector, star.director);
      }
    }
    return [...byNormalizedName.values()].slice(0, RECENT_DIRECTOR_COUNT);
  }, [stars]);

  const companions = useMemo(
    () => [...new Set(stars.flatMap(({ watchedWith }) => watchedWith ?? []))].slice(-20),
    [stars],
  );

  // Two films can share a name, so this only ever mentions the one already
  // here; it never stands in the way of recording another.
  const already = useMemo(() => {
    const title = looseText(draft.title);
    return title === '' ? undefined : stars.find((star) => looseText(star.title) === title);
  }, [draft.title, stars]);

  const updateDraft = (field: keyof WorkDraft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    // Optional memory fields never carry validation errors to clear.
    if (field === 'watchedWith' || field === 'emotion') return;
    setErrors((current) => {
      if (current[field] === undefined) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const clearForm = () => {
    setDraft(createEmptyDraft());
    setRestored(null);
    setErrors({});
    setSelectedMovie(null);
    setSuggestOpen(false);
    setActiveIndex(-1);
  };

  // Typing in the title box reopens autocomplete and drops any prior TMDB pick,
  // so a stale poster never rides along with an edited title.
  const handleTitleChange = (value: string) => {
    updateDraft('title', value);
    setSelectedMovie(null);
    setSuggestOpen(true);
    setActiveIndex(-1);
  };

  const applySuggestion = (suggestion: WorkSuggestion) => {
    setDraft((current) => ({
      ...current,
      title: suggestion.title,
      genre: suggestion.genre ?? current.genre,
      director: suggestion.director ?? '',
    }));
    setSuggestOpen(false);
    setActiveIndex(-1);
    setErrors((current) => {
      const next = { ...current };
      delete next.title;
      delete next.genre;
      delete next.director;
      return next;
    });
    // A newer pick invalidates an older, slower in-flight lookup.
    const token = ++directorFetchToken.current;
    if (suggestion.tmdbId === null) {
      setSelectedMovie(null);
      return;
    }
    setSelectedMovie({ tmdbId: suggestion.tmdbId, posterPath: suggestion.posterPath });
    // Backfill the director from the movie's credits without blocking the UI.
    void fetchMovieDirector(suggestion.tmdbId).then((name) => {
      if (name !== null && directorFetchToken.current === token) {
        setDraft((current) => ({ ...current, director: name }));
      }
    });
  };

  const showList = suggestOpen && draft.title.trim().length >= 1 && suggestions.length > 0;

  /** Enter on a phone keyboard means "next", not "judge what I have so far". */
  const moveToMissing = (): boolean => {
    const missing = (['title', 'genre', 'rating'] as const)
      .find((field) => draft[field].trim() === '');
    if (missing === undefined) return false;
    fieldRefs.current[missing]?.focus();
    return true;
  };

  const handleTitleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter also ends a Hangul syllable; that one belongs to the keyboard.
    if (event.nativeEvent.isComposing) return;
    if (showList) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % suggestions.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
        return;
      }
      if (event.key === 'Enter' && activeIndex >= 0) {
        const picked = suggestions[activeIndex];
        if (picked !== undefined) {
          event.preventDefault();
          applySuggestion(picked);
          return;
        }
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setSuggestOpen(false);
        setActiveIndex(-1);
        return;
      }
    }
    if (event.key === 'Enter' && draft.title.trim() !== '' && moveToMissing()) {
      event.preventDefault();
      setSuggestOpen(false);
    }
  };

  const reportValidationErrors = (
    fieldErrors: Partial<Record<string, string[]>>,
  ) => {
    const nextErrors = mapFieldErrors(fieldErrors);
    setErrors(nextErrors);
    const firstField = FIELD_ORDER.find((field) => nextErrors[field] !== undefined);
    if (firstField !== undefined) fieldRefs.current[firstField]?.focus();
  };

  const finishPromotion = () => {
    // A successful log condenses the promoted nebula into this new star.
    if (watchlistPrefill === null) return;
    store.getState().commands.removeFromWatchlist(watchlistPrefill.entryId);
    store.getState().commands.clearWatchlistPrefill();
    appliedPrefillId.current = null;
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = createWorkInput(draft, selectedMovie);
    const validation = validateWorkInput(input);
    if (!validation.success) {
      reportValidationErrors(validation.fieldErrors);
      return;
    }

    const wasEmptySky = store.getState().persisted.stars.length === 0;
    const { commands } = store.getState();
    const result = commands.addWork(input);
    if (!result.ok) {
      if (isValidationError(result.error)) {
        reportValidationErrors(result.error.fieldErrors);
      }
      return;
    }

    // Get out of the way, then fly to the new star. Watching a star arrive is
    // the whole reason the archive is a sky, and on a phone it was happening
    // behind the form that had just made it.
    commands.requestPanelClose();
    commands.requestCameraFocus({ type: 'star', starId: result.value.starId });

    const another = { label: '한 편 더 기록하기', type: 'open-panel', panelId: 'add' } as const;
    if (wasEmptySky) {
      commands.pushGentleToast(
        '첫 별이 떠올랐어요',
        '당신의 우주가 시작됐어요. 이야기가 쌓일수록 하늘이 넓어져요.',
        another,
      );
      keepStorage();
    } else {
      // Every star birth deserves a nod, not just the first.
      commands.pushGentleToast(
        '별이 하나 늘었어요',
        `${quotedTitle(draft.title.trim(), '이가')} 하늘에 자리를 잡았어요.`,
        another,
      );
    }
    remindToBackUp(store);
    setSheenActive(true);
    clearForm();
    finishPromotion();
  };

  const recordRewatch = (starId: string) => {
    const { commands } = store.getState();
    if (!commands.markRewatched(starId).ok) return;
    clearForm();
    finishPromotion();
    commands.requestPanelClose();
    commands.openStar(starId);
  };

  const posterPreview = posterUrl(selectedMovie?.posterPath, 'w200');
  const listboxId = 'work-title-suggestions';
  const isAhead = draft.watchedDate > todayLocalDate(new Date());

  const errorProps = (field: FormField) => ({
    'aria-invalid': errors[field] === undefined ? undefined : true,
    'aria-describedby': errors[field] === undefined ? undefined : `${field}-error`,
  });

  if (bulk) {
    return <BulkImport onDone={() => setBulk(false)} store={store} />;
  }

  return (
    <section className="add-work-panel" aria-labelledby="add-work-heading">
      <h2 id="add-work-heading">오늘 본 이야기</h2>
      <button className="add-many" onClick={() => setBulk(true)} type="button">
        이미 본 작품이 많다면 한꺼번에 담기
        <ChevronIcon direction="right" size={14} />
      </button>
      {restored !== null && (
        <p className="draft-restored" role="status">
          쓰다 만 기록을 이어서 보여드려요.
          <button onClick={clearForm} type="button">새로 쓰기</button>
        </p>
      )}
      <form className="add-work-form" noValidate onSubmit={handleSubmit}>
        <div className="form-field form-field-wide work-title-field">
          <label htmlFor="work-title">제목</label>
          <div className="autocomplete-shell">
            {posterPreview !== null && (
              <img
                alt=""
                aria-hidden="true"
                className="autocomplete-poster-thumb"
                src={posterPreview}
              />
            )}
            <input
              {...errorProps('title')}
              aria-activedescendant={
                showList && activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined
              }
              aria-autocomplete="list"
              aria-controls={showList ? listboxId : undefined}
              aria-expanded={showList}
              autoComplete="off"
              className={posterPreview !== null ? 'has-poster' : undefined}
              enterKeyHint="next"
              id="work-title"
              maxLength={200}
              placeholder="영화, 드라마, 애니 무엇이든"
              ref={(node) => { fieldRefs.current.title = node; }}
              role="combobox"
              value={draft.title}
              onBlur={() => window.setTimeout(() => setSuggestOpen(false), 120)}
              onChange={(event) => handleTitleChange(event.target.value)}
              // Fetched on the way in, so it is there by the first syllable.
              onFocus={() => { void loadWorkCatalog().catch(() => undefined); }}
              onKeyDown={handleTitleKeyDown}
            />
            {showList && (
              <ul
                aria-label="제목 추천"
                className="autocomplete-list"
                id={listboxId}
                role="listbox"
              >
                {suggestions.map((suggestion, index) => {
                  const thumb = posterUrl(suggestion.posterPath, 'w92');
                  return (
                    <li
                      key={suggestion.key}
                      aria-selected={index === activeIndex}
                      className={`autocomplete-option${index === activeIndex ? ' is-active' : ''}`}
                      id={`${listboxId}-${index}`}
                      role="option"
                      onMouseDown={(event) => {
                        event.preventDefault();
                        applySuggestion(suggestion);
                      }}
                      onMouseEnter={() => setActiveIndex(index)}
                    >
                      {thumb !== null ? (
                        <img alt="" aria-hidden="true" className="autocomplete-option-thumb" src={thumb} />
                      ) : (
                        <span className="autocomplete-option-thumb is-empty"><FilmFrameIcon size={18} /></span>
                      )}
                      <span className="autocomplete-option-title">
                        {suggestion.title}
                        {suggestion.director !== null && <small>{suggestion.director}</small>}
                      </span>
                      {suggestion.year !== null && (
                        <span className="autocomplete-option-year">{suggestion.year}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <span aria-live="polite" className="visually-hidden">
            {loading ? '제목을 찾는 중' : showList ? `추천 ${suggestions.length}개` : ''}
          </span>
          {isTmdbConfigured() && <TmdbAttribution variant="inline" />}
          {errors.title !== undefined && <p id="title-error" className="field-error">{errors.title}</p>}
          {already !== undefined && !showList && (
            <div className="already-here" role="status">
              <p>
                <b>이미 하늘에 있는 작품이에요</b>
                {formatWatchedDate(already.watchedDate)}에 봤어요
              </p>
              <button onClick={() => recordRewatch(already.id)} type="button">다시 봤어요</button>
              <button onClick={() => store.getState().commands.openStar(already.id)} type="button">
                그 별 보기
              </button>
            </div>
          )}
        </div>

        <GenrePicker
          error={errors.genre}
          firstRef={(node) => { fieldRefs.current.genre = node; }}
          idPrefix="work"
          onChange={(genre) => updateDraft('genre', genre)}
          value={draft.genre}
        />

        <RatingPicker
          error={errors.rating}
          firstRef={(node) => { fieldRefs.current.rating = node; }}
          idPrefix="work"
          onChange={(rating) => updateDraft('rating', rating)}
          value={draft.rating}
        />

        <div className="form-field">
          <label htmlFor="work-watched-date">본 날</label>
          <input
            {...errorProps('watchedDate')}
            id="work-watched-date"
            ref={(node) => { fieldRefs.current.watchedDate = node; }}
            type="date"
            value={draft.watchedDate}
            onChange={(event) => updateDraft('watchedDate', event.target.value)}
          />
          {errors.watchedDate !== undefined && <p id="watchedDate-error" className="field-error">{errors.watchedDate}</p>}
          {isAhead && <p className="field-note">아직 오지 않은 날이에요. 맞다면 그대로 두세요.</p>}
        </div>

        <div className="form-field form-field-wide">
          <label htmlFor="work-review">감상평 <span className="optional-hint">(선택)</span></label>
          <textarea
            {...errorProps('review')}
            id="work-review"
            maxLength={100}
            placeholder="오늘 밤이 지나면 잊을 것 같은 한마디"
            ref={(node) => { fieldRefs.current.review = node; }}
            rows={2}
            value={draft.review}
            onChange={(event) => updateDraft('review', event.target.value)}
          />
          <span className="character-count" aria-live="off">{draft.review.length}/100</span>
          {errors.review !== undefined && <p id="review-error" className="field-error">{errors.review}</p>}
        </div>

        {/* One field, not three. 감독 used to open with "감독 입력 방식" — a
            question about this form rather than about the film — and only then
            offer a box to type in. The names already in the archive are better
            offered as something to tap than as a mode to switch into. */}
        <div className="form-field form-field-wide director-field">
          <label htmlFor="work-director">감독 <span className="optional-hint">(선택)</span></label>
          <input
            {...errorProps('director')}
            id="work-director"
            maxLength={200}
            placeholder="모르면 비워 두세요"
            ref={(node) => { fieldRefs.current.director = node; }}
            value={draft.director}
            onChange={(event) => updateDraft('director', event.target.value)}
          />
          {recentDirectors.length > 0 && draft.director.trim() === '' && (
            <div className="director-recent">
              <span className="director-recent-label" id="recent-director-label">
                최근 기록한 감독
              </span>
              <div className="director-recent-chips" role="group" aria-labelledby="recent-director-label">
                {recentDirectors.map((director) => (
                  <button
                    className="director-chip"
                    key={director}
                    type="button"
                    onClick={() => updateDraft('director', director)}
                  >
                    {director}
                  </button>
                ))}
              </div>
            </div>
          )}
          {errors.director !== undefined && <p id="director-error" className="field-error">{errors.director}</p>}
        </div>

        <details className="form-extra form-field-wide">
          <summary>그날의 기억 더하기<span className="optional-hint">(선택)</span></summary>
          <div className="form-extra-body">
            <div className="form-field">
              <label htmlFor="work-watched-with">함께 본 사람 <span className="optional-hint">(선택)</span></label>
              <input
                id="work-watched-with"
                list="work-companions"
                maxLength={100}
                placeholder="예: 혼자, 가족, 영화 동아리"
                value={draft.watchedWith}
                onChange={(event) => updateDraft('watchedWith', event.target.value)}
              />
              <datalist id="work-companions">
                {companions.map((name) => <option key={name} value={name} />)}
              </datalist>
            </div>

            <div className="form-field">
              <label htmlFor="work-emotion">그날의 감정 <span className="optional-hint">(선택)</span></label>
              <select
                id="work-emotion"
                value={draft.emotion}
                onChange={(event) => updateDraft('emotion', event.target.value)}
              >
                <option value="">선택 안 함</option>
                {EMOTION_TAGS.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
              </select>
            </div>

          </div>
        </details>

        <div className="form-submit-bar form-field-wide">
          <button
            className={`primary-action${sheenActive ? ' sheen-run' : ''}`}
            onAnimationEnd={(event) => {
              if (event.animationName === 'sheen-sweep') setSheenActive(false);
            }}
            type="submit"
          >
            별로 등록하기
          </button>
        </div>
      </form>
    </section>
  );
}
