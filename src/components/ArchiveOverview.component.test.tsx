import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createDefaultStore } from '../domain/defaultState';
import type { ArchivedStar, Star } from '../domain/models';
import { PersistenceService } from '../persistence/persistenceService';
import { createArchiveStore } from '../store/archiveStore';
import { FakeClock, FakeLocalStorageAdapter } from '../test/providers';
import { AchievementPanel } from './AchievementPanel';
import { GenreFilter } from './GenreFilter';
import { HUD } from './HUD';
import { ArchivePanel } from './ArchivePanel';
import { ListView } from './ListView';
import { ToastRegion } from './ToastRegion';

function createStar(index: number, overrides: Partial<Star> = {}): Star {
  const title = overrides.title ?? `Work ${index}`;
  const director = overrides.director ?? 'Director';
  return {
    id: `00000000-0000-4000-8000-${index.toString().padStart(12, '0')}`,
    title,
    normalizedTitle: title.trim().toLocaleLowerCase('und'),
    genre: overrides.genre ?? 'SF',
    rating: overrides.rating ?? 3,
    review: overrides.review ?? '',
    watchedDate: '2025-01-01',
    director,
    normalizedDirector: director.trim().toLocaleLowerCase('und'),
    position: { x: index, y: 0, z: 0 },
    createdAt: overrides.createdAt ?? `2025-01-0${index}T00:00:00.000Z`,
    ...overrides,
  };
}

function createHarness() {
  const initialState = createDefaultStore(true);
  const sf = createStar(1, { title: 'SF Low', genre: 'SF', rating: 2 });
  const drama = createStar(2, { title: 'Drama High', genre: '드라마', rating: 5 });
  const archived: ArchivedStar = {
    ...createStar(9, { title: 'Archived Work', review: '기억할 장면', director: 'Archive Director' }),
    discardedAt: '2025-02-01T00:00:00.000Z',
  };
  initialState.persisted.stars = [sf, drama];
  initialState.persisted.constellations = [{
    id: '00000000-0000-4000-8000-000000000100',
    name: '둘의 별자리',
    starIds: [sf.id, drama.id],
    color: '#ffffff',
    createdAt: '2025-01-03T00:00:00.000Z',
  }];
  initialState.persisted.blackholeArchive = [archived];
  const persistence = new PersistenceService({
    storage: new FakeLocalStorageAdapter(),
    scheduler: new FakeClock(),
  });
  return {
    sf,
    drama,
    store: createArchiveStore({ persistence, initialState }),
  };
}

describe('HUD, AchievementPanel, GenreFilter and ListView', () => {
  it('R5.1-R5.10 R17.13 reflects selector changes and reopens achievements without notifications', async () => {
    const { store } = createHarness();
    const user = userEvent.setup();
    render(<><HUD store={store} /><AchievementPanel store={store} /></>);

    expect(screen.getByText('2', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByText('3.5')).toBeInTheDocument();
    expect(screen.getByText('SF')).toBeInTheDocument();
    expect(screen.getByText('드라마')).toBeInTheDocument();

    act(() => {
      store.setState((state) => ({
        persisted: { ...state.persisted, stars: [] },
      }));
    });
    expect(screen.getByText('0', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText('없음')).toBeInTheDocument();

    const completionEventsBeforeNavigation = store.getState().runtime.completionEvents;
    const toastEventsBeforeNavigation = store.getState().runtime.toastEvents;
    await user.click(screen.getByRole('button', { name: '업적 0/6' }));
    expect(screen.getByRole('dialog', { name: '업적' })).toBeInTheDocument();
    const nolanItem = screen.getByText('감독 마스터').closest('li')!;
    expect(within(nolanItem).getByText('0/10')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '업적 패널 닫기' }));
    expect(screen.queryByRole('dialog', { name: '업적' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '업적 0/6' }));
    expect(screen.getByRole('dialog', { name: '업적' })).toBeInTheDocument();
    expect(store.getState().runtime.completionEvents).toBe(completionEventsBeforeNavigation);
    expect(store.getState().runtime.toastEvents).toBe(toastEventsBeforeNavigation);
  });

  it('R5.3 R16.12 renders the exactly-100 unlocked HUD boundary without new rewards or events', () => {
    const { store } = createHarness();
    const rewardId = '00000000-0000-4000-8000-000000000999';
    const stars = Array.from({ length: 100 }, (_, index) => createStar(index + 1, {
      createdAt: new Date(Date.UTC(2025, 0, 1, 0, 0, index)).toISOString(),
    }));
    store.setState((state) => ({
      persisted: {
        ...state.persisted,
        stars,
        galaxies: [
          ...state.persisted.galaxies,
          {
            id: rewardId,
            kind: { type: 'reward', rewardType: 'milestone-100' },
            center: { x: 0, y: 45, z: 0 },
            placementRadius: 18,
            themeId: 'milestone-100-reward',
            primaryColor: '#8b5cf6',
            unlocked: true,
          },
        ],
        milestoneUnlocks: {
          fifty: {
            target: 50,
            unlocked: true,
            unlockedAt: '2025-01-01T00:00:00.000Z',
            rewardId: '00000000-0000-4000-8000-000000000998',
          },
          hundred: {
            target: 100,
            unlocked: true,
            unlockedAt: '2025-01-02T00:00:00.000Z',
            rewardId,
          },
        },
      },
    }));
    const eventsBeforeRender = store.getState().runtime.completionEvents;

    render(<HUD store={store} />);

    expect(screen.getByText('100', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByText('50편 해금')).toBeInTheDocument();
    expect(screen.getByText('100편 해금')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: '50편 마일스톤' })).toHaveAttribute('value', '50');
    expect(screen.getByRole('progressbar', { name: '100편 마일스톤' })).toHaveAttribute('value', '100');
    expect(screen.getByText('50/50')).toBeInTheDocument();
    expect(screen.getByText('100/100')).toBeInTheDocument();
    expect(store.getState().persisted.galaxies.filter(({ kind }) => kind.type === 'reward')).toHaveLength(1);
    expect(store.getState().runtime.completionEvents).toBe(eventsBeforeRender);
  });

  it('R5.7-R5.10 R17.3-R17.4 updates progress and renders a dismissible first-unlock toast without consuming Scene events', async () => {
    const { store } = createHarness();
    const user = userEvent.setup();
    const unlockEvent = {
      id: 'achievement-unlocked:director-master:2025-06-01T00:00:00.000Z',
      type: 'achievement-unlocked',
      occurredAt: '2025-06-01T00:00:00.000Z',
      payload: {
        achievementId: 'director-master',
        name: 'Christopher Nolan 마스터',
        description: 'Christopher Nolan 감독의 작품 10편을 기록하세요.',
      },
    } as const;
    act(() => {
      store.setState((state) => ({
        persisted: {
          ...state.persisted,
          stars: Array.from({ length: 10 }, (_, index) => createStar(index + 20, {
            title: `Nolan Work ${index + 1}`,
            director: 'Christopher Nolan',
            normalizedDirector: 'christopher nolan',
            createdAt: new Date(Date.UTC(2025, 0, 1, 0, 0, index)).toISOString(),
          })),
          achievements: state.persisted.achievements.map((achievement) =>
            achievement.id === 'director-master'
              ? {
                  ...achievement,
                  progress: 10,
                  unlocked: true,
                  unlockedAt: unlockEvent.occurredAt,
                }
              : achievement,
          ),
        },
        runtime: {
          ...state.runtime,
          completionEvents: [unlockEvent],
          toastEvents: [unlockEvent],
        },
      }));
    });

    render(<><HUD store={store} /><AchievementPanel store={store} /><ToastRegion store={store} /></>);

    expect(screen.getByRole('button', { name: '업적 1/6' })).toBeInTheDocument();
    expect(screen.getByText('업적 해금: Christopher Nolan 마스터')).toBeInTheDocument();
    expect(screen.getByText(unlockEvent.payload.description)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '업적 1/6' }));
    expect(screen.getByText('10/10')).toBeInTheDocument();
    expect(screen.getByText('해금')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '알림 닫기' }));
    expect(screen.queryByText('업적 해금: Christopher Nolan 마스터')).not.toBeInTheDocument();
    expect(store.getState().runtime.toastEvents).toEqual([]);
    expect(store.getState().runtime.completionEvents).toEqual([unlockEvent]);
  });

  it('R6.1 R6.8-R6.10 keeps a multi-select Set and exposes selected styles', async () => {
    const { store } = createHarness();
    const user = userEvent.setup();
    render(<GenreFilter store={store} />);

    const sfButton = screen.getByRole('button', { name: 'SF' });
    const dramaButton = screen.getByRole('button', { name: '드라마' });
    await user.click(sfButton);
    await user.click(dramaButton);

    expect(store.getState().runtime.selectedGenres).toEqual(new Set(['SF', '드라마']));
    expect(sfButton).toHaveAttribute('aria-pressed', 'true');
    expect(sfButton).toHaveClass('is-selected');
    expect(dramaButton).toHaveAttribute('aria-pressed', 'true');

    await user.click(sfButton);
    expect(store.getState().runtime.selectedGenres).toEqual(new Set(['드라마']));
    expect(sfButton).toHaveAttribute('aria-pressed', 'false');
    expect(dramaButton).toHaveAttribute('aria-pressed', 'true');
  });

  it('R7.1-R7.10 R10.6-R10.8 R12.7-R12.8 shelves everything, filters immediately, and dispatches camera requests', async () => {
    const { drama, store } = createHarness();
    const user = userEvent.setup();
    render(<ArchivePanel store={store} />);

    const works = () => screen.getByRole('tabpanel', { name: /^별/ });
    expect(screen.getByRole('heading', { name: '하늘의 별 (2)' })).toBeInTheDocument();

    await user.click(within(works()).getByRole('button', { name: '드라마' }));
    expect(screen.getByRole('heading', { name: '하늘의 별 (1)' })).toBeInTheDocument();
    expect(screen.queryByText('SF Low')).not.toBeInTheDocument();

    await user.click(within(works()).getByRole('button', { name: /Drama High/ }));
    expect(store.getState().runtime.pendingCameraRequest).toEqual({
      type: 'star',
      starId: drama.id,
    });

    await user.type(screen.getByLabelText('검색'), 'missing');
    expect(screen.getByText('그런 별은 아직 하늘에 없어요')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '별자리 1' }));
    await user.click(screen.getByRole('button', { name: '둘의 별자리 (2)' }));
    expect(store.getState().runtime.pendingCameraRequest).toEqual({
      type: 'constellation',
      constellationId: '00000000-0000-4000-8000-000000000100',
    });

    await user.click(screen.getByRole('tab', { name: '블랙홀 1' }));
    const fallen = screen.getByRole('tabpanel', { name: /^블랙홀/ });
    expect(within(fallen).getByRole('heading', { name: 'Archived Work' })).toBeInTheDocument();
    expect(within(fallen).getByText('기억할 장면')).toBeInTheDocument();
    act(() => {
      store.setState((state) => ({
        persisted: { ...state.persisted, blackholeArchive: [] },
      }));
    });
    expect(within(fallen).getByText('블랙홀은 아직 비어 있어요')).toBeInTheDocument();
  });

  it('R7.9 supports shelves, search, ordering, and work focus by keyboard', async () => {
    const { drama, store } = createHarness();
    const user = userEvent.setup();
    render(<ArchivePanel store={store} />);

    await user.tab();
    expect(screen.getByRole('tab', { name: '별 2' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: '별자리 1' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: '별자리 1' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Home}');

    await user.tab();
    const search = screen.getByRole('searchbox', { name: '검색' });
    expect(search).toHaveFocus();
    await user.type(search, 'missing');
    expect(screen.getByRole('status')).toHaveTextContent('그런 별은 아직 하늘에 없어요');

    await user.clear(search);
    await user.tab();
    expect(screen.getByRole('radio', { name: '날짜' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: '별점' })).toBeChecked();
    expect(screen.getByRole('heading', { name: '별 5개 1편' })).toBeInTheDocument();

    const firstWork = screen.getByRole('button', { name: /Drama High/ });
    firstWork.focus();
    await user.keyboard('{Enter}');
    expect(store.getState().runtime.pendingCameraRequest).toEqual({
      type: 'star',
      starId: drama.id,
    });
  });

  it('opens at the month that was tapped, however far down it is', () => {
    const { store } = createHarness();
    act(() => {
      store.setState((state) => ({
        persisted: {
          ...state.persisted,
          stars: Array.from({ length: 40 }, (_, index) => createStar(index + 10, {
            title: `Night ${index}`,
            watchedDate: `2025-${String((index % 10) + 1).padStart(2, '0')}-15`,
          })),
        },
      }));
      store.getState().commands.showArchive({ shelf: 'stars', index: 'date', jumpTo: '2025-02' });
    });
    render(<ArchivePanel store={store} />);
    // February is the ninth month down; it has to have been unfolded to exist.
    expect(screen.getByRole('heading', { name: '2월 4편' })).toBeInTheDocument();
  });

  it('pages a long archive instead of rendering every row at once', async () => {
    // Forty-two works rendered in full made the panel roughly six screens
    // tall, which put 별자리 만들기 and 보고 싶은 작품 — the sections after the
    // list — about 2,500px below anything a thumb would reach for.
    const { store } = createHarness();
    const many = Array.from({ length: 42 }, (_, index) =>
      createStar(index + 10, { title: `Long Work ${index + 10}` }),
    );
    act(() => {
      store.setState((state) => ({
        ...state,
        persisted: { ...state.persisted, stars: many },
      }));
    });
    const user = userEvent.setup();
    render(<ListView store={store} />);

    const rows = () => screen.getAllByRole('button', { name: /Long Work/ });

    expect(rows()).toHaveLength(12);
    const more = screen.getByRole('button', { name: '30편 더 보기' });

    await user.click(more);
    expect(rows()).toHaveLength(24);
    expect(screen.getByRole('button', { name: '18편 더 보기' })).toBeInTheDocument();
  });

  it('starts a new search from the top of the list', async () => {
    const { store } = createHarness();
    act(() => {
      store.setState((state) => ({
        ...state,
        persisted: {
          ...state.persisted,
          stars: Array.from({ length: 30 }, (_, index) =>
            createStar(index + 10, { title: `Paged Work ${index + 10}` })),
        },
      }));
    });
    const user = userEvent.setup();
    render(<ListView store={store} />);

    await user.click(screen.getByRole('button', { name: '18편 더 보기' }));
    expect(screen.getByRole('button', { name: '6편 더 보기' })).toBeInTheDocument();

    // A different list should not inherit how far the previous one was opened.
    await user.type(screen.getByRole('searchbox', { name: '검색' }), 'Paged');
    expect(screen.getByRole('button', { name: '18편 더 보기' })).toBeInTheDocument();
  });
});
