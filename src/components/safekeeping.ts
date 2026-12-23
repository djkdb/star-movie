import type { ArchiveStoreApi } from '../store/archiveStore';

const REMINDED_KEY = 'space-movie-archive:backup-reminded-at';
/** Enough to be sorry about losing, then rarely enough not to nag. */
const REMIND_AT = [10, 50, 100, 200, 400, 800] as const;

/**
 * Asks the browser to treat this archive as worth keeping. Without it a phone
 * short on space may clear the records of a site that was not opened lately.
 */
export function keepStorage(): void {
  try {
    void navigator.storage?.persist?.()?.catch(() => undefined);
  } catch {
    // Not offered here; the backup file remains the safety net.
  }
}

/** Once at each size worth protecting, suggests taking a copy out. */
export function remindToBackUp(store: ArchiveStoreApi): void {
  const count = store.getState().persisted.stars.length;
  const reached = REMIND_AT.filter((size) => size <= count).at(-1);
  if (reached === undefined) return;
  try {
    if (Number(window.localStorage.getItem(REMINDED_KEY) ?? 0) >= reached) return;
    window.localStorage.setItem(REMINDED_KEY, String(reached));
  } catch {
    return;
  }
  store.getState().commands.pushGentleToast(
    `기록이 ${count}편 모였어요`,
    '이 브라우저에만 있는 기록이에요. 파일로 한 번 남겨 두면 마음이 놓여요.',
    { label: '백업하러 가기', type: 'open-panel', panelId: 'settings' },
  );
}

/** Someone who has just taken a copy does not need to be asked for one. */
export function noteBackupTaken(count: number): void {
  try {
    window.localStorage.setItem(REMINDED_KEY, String(count));
  } catch {
    // At worst they are reminded once more than necessary.
  }
}
