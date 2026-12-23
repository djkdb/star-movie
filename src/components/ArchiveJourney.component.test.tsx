import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { PersistenceService } from '../persistence/persistenceService';
import { createArchiveStore, type ArchiveStoreApi } from '../store/archiveStore';
import { FakeClock, FakeLocalStorageAdapter, IncrementingUuidProvider } from '../test/providers';
import { DraftBar } from './DraftBar';
import { MemoryOfTheDay, RecurringNames, WatchCalendar } from './LookBack';
import { Spectrum } from './Spectrum';
import { WorkCard } from './WorkCard';

const NOW = '2025-06-01T09:00:00.000Z';

function harness(): ArchiveStoreApi {
  const uuid = new IncrementingUuidProvider();
  return createArchiveStore({
    persistence: new PersistenceService({
      storage: new FakeLocalStorageAdapter(),
      scheduler: new FakeClock(),
      nowIso: () => NOW,
    }),
    providers: { nextUuid: () => uuid.next(), nowIso: () => NOW },
  });
}

function record(store: ArchiveStoreApi, title: string, watchedDate: string, extra = {}): string {
  const result = store.getState().commands.addWork({
    title, watchedDate, genre: 'SF', rating: 4, review: `${title}의 밤`, director: '봉준호', ...extra,
  });
  if (!result.ok) throw new Error(result.error.message);
  return result.value.starId;
}

const select = (store: ArchiveStoreApi, starId: string) =>
  store.setState((state) => ({ runtime: { ...state.runtime, selectedStarId: starId } }));

describe('a record can be written on again', () => {
  it('fixes a review in place and shows the new words at once', async () => {
    const store = harness();
    const id = record(store, '괴물', '2025-02-01', { watchedWith: '동생' });
    select(store, id);
    const user = userEvent.setup();
    render(<WorkCard store={store} />);

    await user.click(screen.getByRole('button', { name: '기록 고치기' }));
    const review = screen.getByLabelText('감상평');
    expect(review).toHaveValue('괴물의 밤');
    await user.clear(review);
    await user.type(review, '다시 보니 다르다');
    await user.click(screen.getByRole('radio', { name: '5점' }));
    await user.click(screen.getByRole('button', { name: '고쳐 두기' }));

    expect(screen.getByText('다시 보니 다르다')).toBeInTheDocument();
    expect(screen.getByLabelText('별점 5점')).toBeInTheDocument();
    expect(store.getState().persisted.stars[0]).toMatchObject({ rating: 5, watchedWith: '동생' });
  });

  it('leaves the writing on Escape before it leaves the card', async () => {
    const store = harness();
    const id = record(store, '괴물', '2025-02-01');
    select(store, id);
    const user = userEvent.setup();
    render(<WorkCard store={store} />);

    await user.click(screen.getByRole('button', { name: '기록 고치기' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByLabelText('감상평')).not.toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: '괴물' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('says what is missing instead of saving half a record', async () => {
    const store = harness();
    select(store, record(store, '괴물', '2025-02-01'));
    const user = userEvent.setup();
    render(<WorkCard store={store} />);
    await user.click(screen.getByRole('button', { name: '기록 고치기' }));
    await user.clear(screen.getByLabelText('제목'));
    await user.click(screen.getByRole('button', { name: '고쳐 두기' }));
    expect(screen.getByRole('alert')).toHaveTextContent('제목을 적어 주세요.');
    expect(store.getState().persisted.stars[0]!.title).toBe('괴물');
  });

  it('turns to the night before and the night after', async () => {
    const store = harness();
    record(store, '첫 밤', '2025-01-01');
    const middle = record(store, '가운데 밤', '2025-02-01');
    record(store, '마지막 밤', '2025-03-01');
    select(store, middle);
    const user = userEvent.setup();
    render(<WorkCard store={store} />);

    await user.click(screen.getByRole('button', { name: '그 전에 본 작품, 첫 밤' }));
    expect(screen.getByRole('complementary', { name: '첫 밤' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /그 전에 본 작품/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '그다음에 본 작품, 가운데 밤' }));
    await user.click(screen.getByRole('button', { name: '그다음에 본 작품, 마지막 밤' }));
    expect(screen.getByRole('complementary', { name: '마지막 밤' })).toBeInTheDocument();
  });
});

describe('looking back', () => {
  it('reads the spectrum with the arrow keys and flies to a star', async () => {
    const store = harness();
    const first = record(store, '첫 밤', '2025-01-01');
    record(store, '둘째 밤', '2025-02-01');
    const user = userEvent.setup();
    render(<Spectrum store={store} />);

    const band = screen.getByRole('slider');
    act(() => band.focus());
    await user.keyboard('{ArrowRight}');
    expect(band).toHaveAttribute('aria-valuetext', '2025년 2월 1일 토요일, 둘째 밤');
    await user.keyboard('{ArrowLeft}{Enter}');
    expect(store.getState().runtime.pendingCameraRequest).toEqual({ type: 'star', starId: first });
  });

  it('opens the archive at a month or a name', async () => {
    const store = harness();
    record(store, '괴물', '2025-02-01', { watchedWith: '동생' });
    const user = userEvent.setup();
    render(<><WatchCalendar store={store} /><RecurringNames store={store} /></>);

    await user.click(screen.getByRole('button', { name: '2025년 2월 1편 보기' }));
    expect(store.getState().runtime.archiveView).toEqual({ shelf: 'stars', index: 'date', jumpTo: '2025-02' });
    expect(store.getState().runtime.requestedPanelId).toBe('list');
    await user.click(screen.getByRole('button', { name: /동생/ }));
    expect(store.getState().runtime.archiveView).toMatchObject({ index: 'companion', jumpTo: '동생' });
  });

  it('shows nothing at all while there is nothing to look back on', () => {
    const store = harness();
    const { container } = render(
      <><Spectrum store={store} /><MemoryOfTheDay store={store} /><WatchCalendar store={store} /><RecurringNames store={store} /></>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('joining stars from the sky', () => {
  it('counts along and only offers to finish once there is a line to draw', async () => {
    const store = harness();
    const first = record(store, '첫 밤', '2025-01-01');
    const second = record(store, '둘째 밤', '2025-02-01');
    const user = userEvent.setup();
    render(<DraftBar store={store} />);
    expect(screen.queryByRole('group')).not.toBeInTheDocument();

    act(() => { store.getState().commands.startConstellationDraft(first); });
    const bar = screen.getByRole('group', { name: '별자리 잇는 중' });
    expect(within(bar).getByRole('button', { name: '잇기' })).toBeDisabled();
    act(() => { store.getState().commands.selectConstellationStar(second); });
    await user.click(within(bar).getByRole('button', { name: '잇기' }));
    expect(store.getState().runtime.constellationDraft.phase).toBe('naming');
    expect(store.getState().runtime.requestedPanelId).toBe('list');
  });
});
