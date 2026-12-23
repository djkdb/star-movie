import { useState, type FormEvent } from 'react';

import { isKnownDirector } from '../domain/director';
import { EMOTION_TAGS, type Rating, type Star } from '../domain/models';
import type { ArchiveStoreApi } from '../store/archiveStore';
import { GenrePicker, RatingPicker } from './WorkFields';

export interface WorkEditFormProps {
  store: ArchiveStoreApi;
  star: Star;
  onDone(): void;
}

/**
 * The same record, opened to be written on again. A review typed on the way
 * home from the cinema is rarely the last word on a film.
 */
export function WorkEditForm({ store, star, onDone }: WorkEditFormProps) {
  const [draft, setDraft] = useState({
    title: star.title,
    genre: star.genre as string,
    rating: star.rating,
    review: star.review,
    watchedDate: star.watchedDate,
    director: isKnownDirector(star.director) ? star.director : '',
    watchedWith: star.watchedWith ?? '',
    emotion: (star.emotion ?? '') as string,
  });
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof typeof draft>(field: K, value: (typeof draft)[K]) =>
    setDraft((current) => ({ ...current, [field]: value }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { watchedWith, emotion, ...required } = draft;
    const result = store.getState().commands.updateWork(star.id, {
      ...required,
      ...(watchedWith.trim() === '' ? {} : { watchedWith }),
      ...(emotion === '' ? {} : { emotion }),
    });
    if (result.ok) onDone();
    else {
      const fields = result.error.code === 'VALIDATION' ? result.error.fieldErrors : {};
      setError(
        'title' in fields ? '제목을 적어 주세요.'
          : 'watchedDate' in fields ? '본 날을 골라 주세요.'
            : result.error.message,
      );
    }
  };

  return (
    <form aria-label={`${star.title} 기록 고치기`} className="work-edit-form" onSubmit={submit}>
      <div className="form-field">
        <label htmlFor="edit-review">감상평</label>
        <textarea
          autoFocus
          id="edit-review"
          maxLength={100}
          onChange={(event) => set('review', event.target.value)}
          rows={3}
          value={draft.review}
        />
        <span aria-live="off" className="character-count">{draft.review.length}/100</span>
      </div>
      <RatingPicker
        idPrefix="edit"
        onChange={(rating) => set('rating', Number(rating) as Rating)}
        value={String(draft.rating)}
      />
      <div className="form-field">
        <label htmlFor="edit-title">제목</label>
        <input
          id="edit-title"
          maxLength={200}
          onChange={(event) => set('title', event.target.value)}
          value={draft.title}
        />
      </div>
      <GenrePicker idPrefix="edit" onChange={(genre) => set('genre', genre)} value={draft.genre} />
      <div className="work-edit-pair">
        <div className="form-field">
          <label htmlFor="edit-director">감독</label>
          <input
            id="edit-director"
            maxLength={200}
            placeholder="모르면 비워 두세요"
            onChange={(event) => set('director', event.target.value)}
            value={draft.director}
          />
        </div>
        <div className="form-field">
          <label htmlFor="edit-date">본 날</label>
          <input
            id="edit-date"
            onChange={(event) => set('watchedDate', event.target.value)}
            type="date"
            value={draft.watchedDate}
          />
        </div>
        <div className="form-field">
          <label htmlFor="edit-emotion">그날의 감정</label>
          <select id="edit-emotion" onChange={(event) => set('emotion', event.target.value)} value={draft.emotion}>
            <option value="">선택 안 함</option>
            {EMOTION_TAGS.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
          </select>
        </div>
      </div>
      <div className="form-field">
        <label htmlFor="edit-with">함께 본 사람</label>
        <input
          id="edit-with"
          maxLength={100}
          onChange={(event) => set('watchedWith', event.target.value)}
          placeholder="예: 혼자, 가족, 영화 동아리"
          value={draft.watchedWith}
        />
      </div>
      {error !== null && <p className="field-error" role="alert">{error}</p>}
      <div className="work-edit-actions">
        <button className="secondary-action" onClick={onDone} type="button">그만두기</button>
        <button className="primary-action" type="submit">고쳐 두기</button>
      </div>
    </form>
  );
}
