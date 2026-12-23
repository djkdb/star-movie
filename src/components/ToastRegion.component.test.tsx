import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PersistenceService } from '../persistence/persistenceService';
import { createArchiveStore } from '../store/archiveStore';
import { FakeClock, FakeLocalStorageAdapter, IncrementingUuidProvider } from '../test/providers';
import { ToastRegion } from './ToastRegion';

function createStore() {
  const uuid = new IncrementingUuidProvider();
  return createArchiveStore({
    persistence: new PersistenceService({
      storage: new FakeLocalStorageAdapter(),
      scheduler: new FakeClock(),
      nowIso: () => '2026-01-01T00:00:00.000Z',
    }),
    providers: { nextUuid: () => uuid.next(), nowIso: () => '2026-01-01T00:00:00.000Z' },
  });
}

describe('ToastRegion', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('lets a note leave on its own, but not while it is being read', () => {
    const store = createStore();
    render(<ToastRegion store={store} />);
    act(() => store.getState().commands.pushGentleToast('별이 하나 늘었어요', '자리를 잡았어요.'));
    const note = screen.getByText('별이 하나 늘었어요').closest('.toast')!;

    fireEvent.pointerEnter(note);
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(screen.getByText('별이 하나 늘었어요')).toBeInTheDocument();

    fireEvent.pointerLeave(note);
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(screen.queryByText('별이 하나 늘었어요')).not.toBeInTheDocument();
    expect(store.getState().runtime.toastEvents).toEqual([]);
  });

  it('carries out what a note offers, then goes', () => {
    const store = createStore();
    render(<ToastRegion store={store} />);
    act(() => store.getState().commands.pushGentleToast('첫 별', '떠올랐어요.', {
      label: '한 편 더 기록하기', type: 'open-panel', panelId: 'add',
    }));
    fireEvent.click(screen.getByRole('button', { name: '한 편 더 기록하기' }));
    act(() => { vi.advanceTimersByTime(300); });
    expect(store.getState().runtime.requestedPanelId).toBe('add');
    expect(store.getState().runtime.toastEvents).toEqual([]);
  });
});
