/**
 * Links opened from a DM or a chat land in that app's own browser, which keeps
 * its own storage. An archive started there is not in Safari or Chrome when
 * its owner goes looking for it, so they need to hear about it before they
 * write anything down.
 */
export interface InAppBrowser {
  /** What to call the app in a sentence. */
  name: string;
  /** A link that hands this page to the real browser, where one exists. */
  escapeUrl: string | null;
}

const APPS: readonly (readonly [RegExp, string])[] = [
  [/KAKAOTALK/i, '카카오톡'],
  [/Instagram/i, '인스타그램'],
  [/Barcelona/i, '스레드'],
  [/FBAN|FBAV|FB_IAB/i, '페이스북'],
  [/NAVER\(inapp/i, '네이버'],
  [/\bLine\//i, '라인'],
  [/TikTok|musical_ly|BytedanceWebview/i, '틱톡'],
];

export function detectInAppBrowser(userAgent: string, pageUrl: string): InAppBrowser | null {
  const app = APPS.find(([pattern]) => pattern.test(userAgent));
  if (app === undefined) return null;
  const name = app[1];
  if (name === '카카오톡') {
    return { name, escapeUrl: `kakaotalk://web/openExternal?url=${encodeURIComponent(pageUrl)}` };
  }
  if (/Android/i.test(userAgent)) {
    const { host, pathname, search, protocol } = new URL(pageUrl);
    const fallback = encodeURIComponent(pageUrl);
    return {
      name,
      escapeUrl: `intent://${host}${pathname}${search}#Intent;scheme=${protocol.replace(':', '')};`
        + `action=android.intent.action.VIEW;S.browser_fallback_url=${fallback};end`,
    };
  }
  // iOS gives a page no way out; its own menu is the only door.
  return { name, escapeUrl: null };
}
