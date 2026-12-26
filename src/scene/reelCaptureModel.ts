/**
 * The shareable-clip model: everything about the vertical export that can be
 * decided without a browser — the caption timeline, the filename, and which
 * container the recorder should ask for.
 *
 * Kept pure so the timing that actually decides whether the clip reads well
 * is unit-testable; `reelCapture.ts` owns the canvas and MediaRecorder.
 */

import { CHRONICLE_SECONDS } from './chronicleModel';

/** 9:16 at the resolution Instagram/TikTok re-encode from without softening. */
export const REEL_WIDTH = 1080;
export const REEL_HEIGHT = 1920;
export const REEL_FPS = 30;

/** The clip is the chronicle, start to finish. */
export const REEL_DURATION_MS = CHRONICLE_SECONDS * 1_000;

export interface ReelStats {
  starCount: number;
}

export interface ReelCaption {
  fromMs: number;
  toMs: number;
  /** Small mono line above the headline. Empty string draws nothing. */
  eyebrow: string;
  headline: string;
  sub: string;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * The two cards. Between them the archive speaks for itself, year by year; see
 * `chronicleModel`. The first lands immediately and asks a question, because a
 * clip that opens on a logo is a clip nobody finishes.
 */
export function buildReelCaptions(stats: ReelStats): readonly ReelCaption[] {
  return [
    {
      fromMs: 150,
      toMs: 3_300,
      eyebrow: '',
      headline: '내가 본 영화가\n밤하늘이 된다면',
      sub: '',
    },
    {
      fromMs: 12_000,
      toMs: REEL_DURATION_MS,
      eyebrow: 'ASTERON',
      headline: stats.starCount === 0 ? '첫 번째 별을\n기다리는 중' : `${stats.starCount}편의 밤하늘`,
      sub: 'star-movie.pages.dev',
    },
  ];
}

/** The caption showing at `elapsedMs`, or null between cards. */
export function captionAt(
  captions: readonly ReelCaption[],
  elapsedMs: number,
): ReelCaption | null {
  return captions.find(({ fromMs, toMs }) => elapsedMs >= fromMs && elapsedMs < toMs) ?? null;
}

const CAPTION_FADE_MS = 400;

/** 0..1 alpha so cards fade rather than cut, including the final card's hold. */
export function captionOpacity(caption: ReelCaption, elapsedMs: number): number {
  const sinceIn = elapsedMs - caption.fromMs;
  const untilOut = caption.toMs - elapsedMs;
  if (sinceIn < 0 || untilOut <= 0) return 0;
  return clamp01(Math.min(sinceIn, untilOut) / CAPTION_FADE_MS);
}

function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

/** Container extension for a recorder mime type, defaulting to webm. */
export function reelExtension(mimeType: string): string {
  return mimeType.includes('mp4') ? 'mp4' : 'webm';
}

export function reelFilename(date: Date, mimeType: string): string {
  const stamp = `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`;
  return `asteron-reel-${stamp}.${reelExtension(mimeType)}`;
}

/**
 * Candidate containers, most-shareable first. Instagram and TikTok both
 * accept MP4 directly; WebM has to be converted, so it is only the fallback
 * for browsers that cannot mux MP4 (Chrome on desktop, today).
 */
const MIME_CANDIDATES: readonly string[] = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

/**
 * First container the recorder claims to support, or null when none is.
 * `isSupported` is injected so the choice is testable without MediaRecorder.
 */
export function pickReelMimeType(isSupported: (mimeType: string) => boolean): string | null {
  return MIME_CANDIDATES.find((candidate) => isSupported(candidate)) ?? null;
}
