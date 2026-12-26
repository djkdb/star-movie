// The clip only works if its timing does: captions must never overlap, and the
// container must be the most shareable one the browser can actually mux. The
// flight itself is covered with the chronicle.

import { describe, expect, it } from 'vitest';

import { CHRONICLE_FIRST_LIGHT, CHRONICLE_LAST_LIGHT } from './chronicleModel';
import {
  buildReelCaptions,
  captionAt,
  captionOpacity,
  pickReelMimeType,
  reelExtension,
  reelFilename,
  REEL_DURATION_MS,
  type ReelStats,
} from './reelCaptureModel';

const FULL: ReelStats = { starCount: 42 };
const EMPTY: ReelStats = { starCount: 0 };

describe('reel captions', () => {
  it('opens on a hook within the first frames, not on a logo', () => {
    const first = buildReelCaptions(FULL)[0]!;
    expect(first.fromMs).toBeLessThanOrEqual(500);
    expect(first.eyebrow).toBe('');
    expect(first.headline).toContain('밤하늘');
  });

  it('never shows two cards at once and always ends on the call to action', () => {
    for (const stats of [FULL, EMPTY]) {
      const captions = buildReelCaptions(stats);
      for (let index = 1; index < captions.length; index += 1) {
        expect(captions[index]!.fromMs).toBeGreaterThanOrEqual(captions[index - 1]!.toMs);
      }
      const last = captions[captions.length - 1]!;
      expect(last.toMs).toBe(REEL_DURATION_MS);
      expect(last.sub).toContain('star-movie');
    }
  });

  it('closes on the real number, or an invitation when there is none', () => {
    expect(buildReelCaptions(FULL).at(-1)!.headline).toBe('42편의 밤하늘');
    expect(buildReelCaptions(EMPTY).at(-1)!.headline).toContain('기다리는 중');
  });

  it('leaves the years to speak for themselves in between', () => {
    const captions = buildReelCaptions(FULL);
    expect(captionAt(captions, 1_000)?.headline).toContain('밤하늘');
    expect(captionAt(captions, (CHRONICLE_FIRST_LIGHT + CHRONICLE_LAST_LIGHT) * 500)).toBeNull();
    expect(captionAt(captions, REEL_DURATION_MS + 1)).toBeNull();
  });

  it('fades cards in and out instead of cutting', () => {
    const caption = buildReelCaptions(FULL)[1]!;
    expect(captionOpacity(caption, caption.fromMs)).toBe(0);
    expect(captionOpacity(caption, caption.fromMs + 200)).toBeCloseTo(0.5, 2);
    expect(captionOpacity(caption, caption.fromMs + 1_200)).toBe(1);
    expect(captionOpacity(caption, caption.toMs - 200)).toBeCloseTo(0.5, 2);
    expect(captionOpacity(caption, caption.toMs)).toBe(0);
    expect(captionOpacity(caption, caption.fromMs - 1)).toBe(0);
  });
});

describe('reel container', () => {
  it('prefers MP4, which uploads without conversion', () => {
    expect(pickReelMimeType(() => true)).toContain('mp4');
  });

  it('falls back to WebM when the browser cannot mux MP4', () => {
    const mime = pickReelMimeType((type) => type.includes('webm'));
    expect(mime).toContain('webm');
    expect(reelExtension(mime!)).toBe('webm');
  });

  it('reports null when nothing is supported, so the UI can say so', () => {
    expect(pickReelMimeType(() => false)).toBeNull();
  });

  it('names the file by date and container', () => {
    const date = new Date(2026, 7, 6);
    expect(reelFilename(date, 'video/mp4')).toBe('asteron-reel-20260806.mp4');
    expect(reelFilename(date, 'video/webm;codecs=vp9')).toBe('asteron-reel-20260806.webm');
  });
});
