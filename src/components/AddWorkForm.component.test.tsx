import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { todayLocalDate } from '../domain/memoryLane';
import { PersistenceService } from '../persistence/persistenceService';
import { FakeClock, FakeLocalStorageAdapter, IncrementingUuidProvider } from '../test/providers';
import { UNKNOWN_DIRECTOR } from '../domain/director';
import { CLOSE_PANEL_REQUEST, createArchiveStore } from '../store/archiveStore';
import { AddWorkForm } from './AddWorkForm';
import { ToastRegion } from './ToastRegion';

const NOW = '2025-04-05T06:07:08.000Z';

const existingWork = {
  title: 'Interstellar',
  genre: 'SF',
  rating: 5,
  review: 'Space',
  watchedDate: '2025-04-01',
  director: 'Christopher Nolan',
} as const;

function createHarness(failWrites = false) {
  const storage = new FakeLocalStorageAdapter({ failWrites });
  const uuid = new IncrementingUuidProvider();
  const persistence = new PersistenceService({
    storage,
    scheduler: new FakeClock(),
    nowIso: () => NOW,
  });
  const store = createArchiveStore({
    persistence,
    providers: {
      nextUuid: () => uuid.next(),
      nowIso: () => NOW,
    },
  });
  return { storage, store };
}

async function fillValidCustomWork() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('제목'), '  Arrival  ');
  await user.click(screen.getByRole('radio', { name: 'SF' }));
  await user.click(screen.getByRole('radio', { name: '4점' }));
  await user.type(screen.getByLabelText(/^감상평/), '언어와 시간에 관한 영화');
  // 본 날 arrives pre-filled with today, so this overwrites rather than types.
  fireEvent.change(screen.getByLabelText('본 날'), { target: { value: '2025-04-02' } });
  await user.type(screen.getByLabelText(/^감독/), '  Denis Villeneuve  ');
  return user;
}

beforeEach(() => window.localStorage.clear());

describe('AddWorkForm', () => {
  it('R2.1 R2.7 renders every field and supports existing or custom directors', async () => {
    const { store } = createHarness();
    expect(store.getState().commands.addWork(existingWork).ok).toBe(true);
    const user = userEvent.setup();

    render(<AddWorkForm store={store} />);

    expect(screen.getByLabelText('제목')).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: '장르' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: '별점' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^감상평/)).toBeInTheDocument();
    expect(screen.getByLabelText('본 날')).toBeInTheDocument();
    expect(screen.getByLabelText(/^감독/)).toBeInTheDocument();

    // A name already in the archive is offered as a chip rather than as a
    // mode to switch into, and filling it dismisses the row.
    await user.click(screen.getByRole('button', { name: 'Christopher Nolan' }));

    expect(screen.getByLabelText(/^감독/)).toHaveValue('Christopher Nolan');
    expect(screen.queryByRole('group', { name: '최근 기록한 감독' })).not.toBeInTheDocument();
  });

  it('R2.2-R2.8 R2.13-R2.14 displays every field error and focuses the first invalid field', async () => {
    const { store } = createHarness();
    const user = userEvent.setup();
    render(<AddWorkForm store={store} />);

    await user.type(screen.getByLabelText('제목'), '   ');
    fireEvent.change(screen.getByLabelText(/^감상평/), { target: { value: 'a'.repeat(101) } });
    // Emptying the pre-filled date is the only way to make it invalid now.
    fireEvent.change(screen.getByLabelText('본 날'), { target: { value: '' } });
    await user.click(screen.getByRole('button', { name: '별로 등록하기' }));

    expect(screen.getByLabelText('제목')).toHaveFocus();
    expect(screen.getByLabelText('제목')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('제목')).toHaveAccessibleDescription(
      '제목을 적어 주세요.',
    );
    expect(screen.getByRole('radiogroup', { name: '장르' })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('radiogroup', { name: '별점' })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/^감상평/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('본 날')).toHaveAttribute('aria-invalid', 'true');
    // Not knowing who made it is no reason to turn a record away.
    expect(screen.getByLabelText(/^감독/)).not.toHaveAttribute('aria-invalid');
    expect(screen.getByLabelText('제목')).toHaveValue('   ');
    expect(screen.getByLabelText(/^감상평/)).toHaveValue('a'.repeat(101));
    expect(store.getState().persisted.stars).toEqual([]);
  });

  it('R2.12 resets raw draft values only after persistence succeeds', async () => {
    const { store } = createHarness();
    render(<AddWorkForm store={store} />);
    const user = await fillValidCustomWork();

    await user.click(screen.getByRole('button', { name: '별로 등록하기' }));

    expect(store.getState().persisted.stars).toHaveLength(1);
    expect(store.getState().persisted.stars[0]).toMatchObject({
      title: 'Arrival',
      normalizedTitle: 'arrival',
      genre: 'SF',
      rating: 4,
      review: '언어와 시간에 관한 영화',
      watchedDate: '2025-04-02',
      director: 'Denis Villeneuve',
      normalizedDirector: 'denis villeneuve',
    });
    expect(screen.getByLabelText('제목')).toHaveValue('');
    expect(screen.getByRole('radio', { name: 'SF' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: '4점' })).not.toBeChecked();
    expect(screen.getByLabelText(/^감상평/)).toHaveValue('');
    // Back to today, not blank: a cleared form is ready for the next record.
    expect(screen.getByLabelText('본 날')).toHaveValue(todayLocalDate(new Date()));
    expect(screen.getByLabelText(/^감독/)).toHaveValue('');
  });

  it('R2.15 R2.19 R8.15 preserves raw input and Store state and announces each save failure', async () => {
    const { store } = createHarness(true);
    const persistedReference = store.getState().persisted;
    const before = structuredClone(persistedReference);
    render(
      <>
        <AddWorkForm store={store} />
        <ToastRegion store={store} />
      </>,
    );
    const user = await fillValidCustomWork();

    await user.click(screen.getByRole('button', { name: '별로 등록하기' }));

    expect(store.getState().persisted).toBe(persistedReference);
    expect(store.getState().persisted).toEqual(before);
    expect(store.getState().runtime.completionEvents).toEqual([]);
    expect(screen.getByLabelText('제목')).toHaveValue('  Arrival  ');
    expect(screen.getByRole('radio', { name: 'SF' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '4점' })).toBeChecked();
    expect(screen.getByLabelText(/^감상평/)).toHaveValue('언어와 시간에 관한 영화');
    expect(screen.getByLabelText('본 날')).toHaveValue('2025-04-02');
    expect(screen.getByLabelText(/^감독/)).toHaveValue('  Denis Villeneuve  ');
    const liveRegion = screen.getByRole('region', { name: '저장 알림' });
    expect(liveRegion).toHaveAttribute('aria-live', 'polite');
    expect(liveRegion).toHaveAttribute('aria-relevant', 'additions');
    expect(screen.getByText('저장 실패')).toBeInTheDocument();
    expect(screen.getByText('저장 공간에 쓰지 못했습니다.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '별로 등록하기' }));
    expect(screen.getAllByText('저장 실패')).toHaveLength(2);
  });

  it('records a drama whose director nobody remembers, and gets out of the way', async () => {
    const { store } = createHarness();
    const user = userEvent.setup();
    render(<AddWorkForm store={store} />);
    await user.type(screen.getByLabelText('제목'), '어느 아침 드라마');
    await user.click(screen.getByRole('radio', { name: '드라마' }));
    await user.click(screen.getByRole('radio', { name: '4점' }));
    await user.click(screen.getByRole('button', { name: '별로 등록하기' }));

    const { persisted, runtime } = store.getState();
    expect(persisted.stars[0]).toMatchObject({ title: '어느 아침 드라마', director: UNKNOWN_DIRECTOR });
    expect(runtime.requestedPanelId).toBe(CLOSE_PANEL_REQUEST);
    expect(runtime.toastEvents.at(-1)?.payload.action).toMatchObject({ type: 'open-panel', panelId: 'add' });
    expect(runtime.pendingCameraRequest).toEqual({ type: 'star', starId: persisted.stars[0]!.id });
  });

  it('offers well-known works without a key, and fills in what it knows', async () => {
    const user = userEvent.setup();
    render(<AddWorkForm store={createHarness().store} />);
    await user.type(screen.getByLabelText('제목'), 'ㅎㅇㅈ');
    await user.click(await screen.findByRole('option', { name: /헤어질 결심/ }));
    expect(screen.getByLabelText('제목')).toHaveValue('헤어질 결심');
    expect(screen.getByRole('radio', { name: '로맨스' })).toBeChecked();
    expect(screen.getByLabelText(/^감독/)).toHaveValue('박찬욱');
  });

  it('reads Enter in the title as "next" while something is still missing', async () => {
    const { store } = createHarness();
    const user = userEvent.setup();
    render(<AddWorkForm store={store} />);
    await user.type(screen.getByLabelText('제목'), 'zzz{Enter}');
    expect(screen.getByRole('radio', { name: 'SF' })).toHaveFocus();
    expect(document.querySelectorAll('.field-error')).toHaveLength(0);
  });

  it('mentions a work already in the sky and can mark it watched again', async () => {
    const { store } = createHarness();
    store.getState().commands.addWork(existingWork);
    const user = userEvent.setup();
    render(<AddWorkForm store={store} />);
    await user.type(screen.getByLabelText('제목'), 'inter stellar');
    await user.tab();
    expect(await screen.findByText('이미 하늘에 있는 작품이에요')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '다시 봤어요' }));
    expect(store.getState().persisted.stars).toHaveLength(1);
    expect(store.getState().persisted.stars[0]!.rewatchCount).toBe(1);
    expect(store.getState().runtime.selectedStarId).toBe(store.getState().persisted.stars[0]!.id);
  });

  it('brings a half-written record back after the app was closed', async () => {
    const user = userEvent.setup();
    const first = render(<AddWorkForm store={createHarness().store} />);
    await user.type(screen.getByLabelText('제목'), 'zzz');
    await user.type(screen.getByLabelText(/^감상평/), '여기까지 썼는데');
    first.unmount();

    render(<AddWorkForm store={createHarness().store} />);
    expect(screen.getByLabelText('제목')).toHaveValue('zzz');
    expect(screen.getByLabelText(/^감상평/)).toHaveValue('여기까지 썼는데');
    await user.click(screen.getByRole('button', { name: '새로 쓰기' }));
    expect(screen.getByLabelText('제목')).toHaveValue('');
    expect(screen.queryByText(/쓰다 만 기록/)).not.toBeInTheDocument();
  });
});
