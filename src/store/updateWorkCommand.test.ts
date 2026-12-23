import { describe, expect, it } from 'vitest';

import { decodePersistedV2 } from '../persistence/persistedStateCodec';
import { PersistenceService } from '../persistence/persistenceService';
import { FakeClock, FakeLocalStorageAdapter, IncrementingUuidProvider } from '../test/providers';
import { createArchiveStore } from './archiveStore';

const NOW = '2025-06-01T09:00:00.000Z';

function harness() {
  const uuid = new IncrementingUuidProvider();
  const store = createArchiveStore({
    persistence: new PersistenceService({
      storage: new FakeLocalStorageAdapter(),
      scheduler: new FakeClock(),
      nowIso: () => NOW,
    }),
    providers: { nextUuid: () => uuid.next(), nowIso: () => NOW },
  });
  const added = store.getState().commands.addWork({
    title: '기생충',
    genre: '스릴러',
    rating: 4,
    review: '계단 아래의 냄새',
    watchedDate: '2025-03-22',
    director: '봉준호',
    posterPath: '/parasite.jpg',
    tmdbId: 496243,
    watchedWith: '동생',
    emotion: '여운',
  });
  if (!added.ok) throw new Error(added.error.message);
  const { starId } = added.value;
  const find = () => store.getState().persisted.stars.find(({ id }) => id === starId)!;
  return { store, starId, find };
}

const edited = {
  title: '기생충',
  genre: '드라마',
  rating: 5,
  review: '다시 보니 더 슬프다',
  watchedDate: '2025-03-23',
  director: '봉준호',
} as const;

describe('editing a record', () => {
  it('rewrites what was written and leaves the star where it was', () => {
    const { store, starId, find } = harness();
    const before = find();
    expect(store.getState().commands.updateWork(starId, { ...edited, watchedWith: '엄마' }).ok).toBe(true);

    expect(find()).toMatchObject({ ...edited, watchedWith: '엄마' });
    expect(find().position).toEqual(before.position);
    expect(find().createdAt).toBe(before.createdAt);
    // Not on the form, so not the form's to lose.
    expect(find().posterPath).toBe('/parasite.jpg');
    // Emptied on the form, so gone.
    expect(find().emotion).toBeUndefined();
    expect(decodePersistedV2(store.getState().persisted)).toEqual(store.getState().persisted);
  });

  it('does not earn another ticket for a correction', () => {
    const { store, starId } = harness();
    const before = store.getState().persisted.planetCollection.lifetimeStarsAdded;
    store.getState().commands.updateWork(starId, edited);
    expect(store.getState().persisted.planetCollection.lifetimeStarsAdded).toBe(before);
  });

  it('refuses a record that could not have been added, and changes nothing', () => {
    const { store, starId, find } = harness();
    const before = find();
    const result = store.getState().commands.updateWork(starId, { ...edited, title: '  ' });
    expect(result.ok).toBe(false);
    expect(find()).toEqual(before);
  });
});

describe('keeping a memory whole', () => {
  it('writes down the day each time it is watched again', () => {
    const { store, starId, find } = harness();
    store.getState().commands.markRewatched(starId);
    store.getState().commands.markRewatched(starId);
    expect(find().rewatchCount).toBe(2);
    expect(find().rewatchedOn).toHaveLength(2);
    expect(find().rewatchedOn![0]).toMatch(/^2025-06-0[12]$/);
    expect(decodePersistedV2(store.getState().persisted)).toEqual(store.getState().persisted);
  });

  it('brings everything back out of the black hole, not just the title', () => {
    const { store, starId, find } = harness();
    store.getState().commands.markRewatched(starId);
    const before = structuredClone(find());
    store.getState().commands.softDelete(starId);
    store.getState().commands.restoreArchived(starId);
    // The poster, the company, the feeling and the rewatches used to be lost.
    expect(find()).toEqual(before);
  });
});
