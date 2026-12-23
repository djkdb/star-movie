import { useState, type CSSProperties } from 'react';

import { GENRES, type Rating } from '../domain/models';
import { RATING_GLOW_COLORS } from '../domain/ratingGlow';
import { GENRE_STAR_HUES } from '../scene/starVisualModel';
import { StarGlyph } from './WorkMetadata';

const RATINGS: readonly Rating[] = [1, 2, 3, 4, 5];

interface PickerProps {
  /** Prefixes ids and radio names, so two forms can be on screen at once. */
  idPrefix: string;
  value: string;
  error?: string | undefined;
  onChange(value: string): void;
  /** The first choice, for moving focus here when it is still missing. */
  firstRef?: (node: HTMLInputElement | null) => void;
}

/**
 * Eight genres are few enough to lay out. As a menu each record cost two taps
 * and a system sheet; as chips it costs one, and shows the colour the star is
 * about to burn.
 */
export function GenrePicker({ idPrefix, value, error, onChange, firstRef }: PickerProps) {
  return (
    <div className="form-field form-field-wide">
      <span className="form-field-label" id={`${idPrefix}-genre-label`}>장르</span>
      <div
        aria-describedby={error === undefined ? undefined : `${idPrefix}-genre-error`}
        aria-invalid={error === undefined ? undefined : true}
        aria-labelledby={`${idPrefix}-genre-label`}
        className="genre-picker"
        role="radiogroup"
      >
        {GENRES.map((genre, index) => (
          <label key={genre} style={{ '--hue': GENRE_STAR_HUES[genre] } as CSSProperties}>
            <input
              checked={value === genre}
              className="visually-hidden"
              name={`${idPrefix}-genre`}
              onChange={() => onChange(genre)}
              ref={index === 0 ? firstRef : undefined}
              type="radio"
              value={genre}
            />
            <i aria-hidden="true" />
            <span>{genre}</span>
          </label>
        ))}
      </div>
      {error !== undefined && <p className="field-error" id={`${idPrefix}-genre-error`}>{error}</p>}
    </div>
  );
}

export function RatingPicker({ idPrefix, value, error, onChange, firstRef }: PickerProps) {
  const [hovered, setHovered] = useState(0);
  const shown = hovered || Number(value || 0);
  return (
    <div className="form-field">
      <span className="form-field-label" id={`${idPrefix}-rating-label`}>별점</span>
      <div
        aria-describedby={error === undefined ? undefined : `${idPrefix}-rating-error`}
        aria-invalid={error === undefined ? undefined : true}
        aria-labelledby={`${idPrefix}-rating-label`}
        className="rating-picker"
        role="radiogroup"
      >
        {RATINGS.map((rating) => {
          const filled = rating <= shown;
          return (
            <label
              className={`rating-star${filled ? ' is-filled' : ''}`}
              key={rating}
              onMouseEnter={() => setHovered(rating)}
              onMouseLeave={() => setHovered(0)}
              style={{ '--rating-glow': RATING_GLOW_COLORS[rating] } as CSSProperties}
            >
              <input
                checked={value === String(rating)}
                className="visually-hidden"
                name={`${idPrefix}-rating`}
                onChange={() => onChange(String(rating))}
                ref={rating === 1 ? firstRef : undefined}
                type="radio"
                value={rating}
              />
              <span aria-hidden="true" className="rating-star-glyph">
                <StarGlyph filled={filled} />
              </span>
              <span className="visually-hidden">{rating}점</span>
            </label>
          );
        })}
      </div>
      {error !== undefined && <p className="field-error" id={`${idPrefix}-rating-error`}>{error}</p>}
    </div>
  );
}
