import { describe, expect, it } from 'vitest';

import { detectInAppBrowser } from './inAppBrowser';

const PAGE = 'https://star-movie.pages.dev/?from=dm';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';

describe('detectInAppBrowser', () => {
  it('leaves real browsers alone', () => {
    expect(detectInAppBrowser(ANDROID, PAGE)).toBeNull();
    expect(detectInAppBrowser(`${IPHONE} Version/17.5 Mobile/15E148 Safari/604.1`, PAGE)).toBeNull();
  });

  it('offers Android a way out that lands on the same page', () => {
    const inApp = detectInAppBrowser(`${ANDROID} Instagram 340.0.0.22`, PAGE);
    expect(inApp?.name).toBe('인스타그램');
    expect(inApp?.escapeUrl).toContain('intent://star-movie.pages.dev/?from=dm#Intent;scheme=https;');
    expect(inApp?.escapeUrl).toContain(`S.browser_fallback_url=${encodeURIComponent(PAGE)}`);
  });

  it('uses KakaoTalk’s own door, and admits iOS has none', () => {
    expect(detectInAppBrowser(`${IPHONE} KAKAOTALK 10.8`, PAGE)?.escapeUrl)
      .toBe(`kakaotalk://web/openExternal?url=${encodeURIComponent(PAGE)}`);
    expect(detectInAppBrowser(`${IPHONE} Instagram 340.0`, PAGE)).toEqual({
      name: '인스타그램', escapeUrl: null,
    });
  });
});
