import { useEffect, useState } from 'react';

/** Chromium's own event; it is not in the DOM typings. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offered: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

// Offered once, early, and never repeated, so it is caught as the app loads
// rather than when the settings panel happens to be looked at.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    offered = event as InstallPromptEvent;
    listeners.forEach((listener) => listener());
  });
}

function isInstalled(): boolean {
  return (typeof window.matchMedia === 'function'
      && window.matchMedia('(display-mode: standalone)').matches)
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIosSafari(): boolean {
  return /iPhone|iPad/.test(navigator.userAgent)
    && /Version\/[\d.]+.*Safari/.test(navigator.userAgent);
}

/**
 * Keeping the sky one tap away, and its records out of the way when a browser
 * tidies up after sites that have gone unopened. On an iPhone the installed
 * app keeps a storage of its own, so anything already written has to be
 * carried over by hand; better to hear that before than after.
 */
export function InstallPanel() {
  const [prompt, setPrompt] = useState(offered);
  useEffect(() => {
    const update = () => setPrompt(offered);
    listeners.add(update);
    update();
    return () => { listeners.delete(update); };
  }, []);

  if (isInstalled() || (prompt === null && !isIosSafari())) return null;

  const install = async () => {
    if (prompt === null) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === 'accepted') offered = null;
    setPrompt(offered);
  };

  return (
    <section aria-labelledby="install-heading" className="data-transfer">
      <h3 id="install-heading">홈 화면에 두기</h3>
      <p className="transfer-intro">
        앱처럼 바로 열 수 있고, 브라우저를 정리할 때 기록이 함께 지워질 걱정도 덜어요.
      </p>
      {prompt !== null ? (
        <div className="transfer-actions">
          <button className="secondary-action" onClick={() => { void install(); }} type="button">
            홈 화면에 추가
          </button>
        </div>
      ) : (
        <p className="field-note">
          Safari의 공유 버튼에서 ‘홈 화면에 추가’를 고르세요. 홈 화면 앱은 기록을 따로 보관하니,
          이미 적은 기록은 먼저 파일로 내보냈다가 그 앱에서 가져오세요.
        </p>
      )}
    </section>
  );
}
