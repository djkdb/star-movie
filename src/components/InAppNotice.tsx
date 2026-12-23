import { useMemo, useState } from 'react';

import { detectInAppBrowser } from '../domain/inAppBrowser';

/** Shown only inside another app's browser, where records do not follow you out. */
export function InAppNotice() {
  const inApp = useMemo(
    () => detectInAppBrowser(window.navigator.userAgent, window.location.href),
    [],
  );
  const [copied, setCopied] = useState(false);
  if (inApp === null) return null;

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="in-app-notice">
      <p>
        <b>지금 {inApp.name} 안에서 열려 있어요</b>
        여기서 적은 기록은 {inApp.name} 밖에서는 보이지 않아요. 오래 쓸 하늘이라면
        {' '}원래 쓰는 브라우저에서 시작해 주세요.
      </p>
      {inApp.escapeUrl !== null ? (
        <a href={inApp.escapeUrl}>브라우저에서 열기</a>
      ) : (
        <>
          <p className="in-app-way-out">화면 구석의 ··· 메뉴에서 ‘브라우저에서 열기’를 누르면 돼요.</p>
          <button onClick={() => { void copyAddress(); }} type="button">
            {copied ? '주소를 복사했어요' : '주소 복사하기'}
          </button>
        </>
      )}
    </div>
  );
}
