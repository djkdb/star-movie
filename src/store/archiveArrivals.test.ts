import { describe, expect, it } from 'vitest';

import { UNKNOWN_DIRECTOR } from '../domain/director';
import type { PersistedStateV2 } from '../domain/models';
import { PersistenceService } from '../persistence/persistenceService';
import { FakeClock, FakeLocalStorageAdapter, IncrementingUuidProvider } from '../test/providers';
import { createArchiveStore, type ImportedWork } from './archiveStore';
import { groupArchive, matchesSearch } from './archiveIndex';

const NOW = '2026-04-05T06:07:08.000Z';

function createHarness(uuid = new IncrementingUuidProvider(), failWrites = false) {
  const persistence = new PersistenceService({
    storage: new FakeLocalStorageAdapter({ failWrites }),
    scheduler: new FakeClock(),
    nowIso: () => NOW,
  });
  return createArchiveStore({
    persistence,
    providers: { nextUuid: () => uuid.next(), nowIso: () => NOW },
  });
}

const film = (title: string, more: Partial<ImportedWork> = {}): ImportedWork => ({
  title, genre: '드라마', rating: 4, review: '', watchedDate: '2025-04-01', director: '이창동', ...more,
});

describe('many works at once', () => {
  it('arrive in one save, each with a star of its own', () => {
    const store = createHarness();
    const works = Array.from({ length: 120 }, (_, index) => film(`영화 ${index}`));
    const result = store.getState().commands.addWorks(works);

    expect(result.ok).toBe(true);
    const { persisted, runtime } = store.getState();
    expect(persisted.stars).toHaveLength(120);
    expect(new Set(persisted.stars.map(({ id }) => id)).size).toBe(120);
    expect(persisted.planetCollection.lifetimeStarsAdded).toBe(120);
    expect(persisted.milestoneUnlocks.hundred.unlocked).toBe(true);
    // One celebration for the arrival, not a queue of a hundred and twenty.
    expect(runtime.completionEvents.filter(({ type }) => type === 'work-added')).toHaveLength(0);
    expect(runtime.completionEvents.filter(({ type }) => type === 'fireworks-festival')).toHaveLength(1);
  });

  it('remember the other days a film was watched', () => {
    const store = createHarness();
    store.getState().commands.addWorks([film('시', { rewatchedOn: ['2025-05-01', '2025-06-01'] })]);
    expect(store.getState().persisted.stars[0]).toMatchObject({
      rewatchCount: 2,
      rewatchedOn: ['2025-05-01', '2025-06-01'],
    });
  });

  it('stay out altogether when one of them cannot be saved', () => {
    const store = createHarness();
    expect(store.getState().commands.addWorks([film('시'), film('', {})]).ok).toBe(false);
    expect(store.getState().commands.addWorks([]).ok).toBe(false);
    expect(store.getState().persisted.stars).toEqual([]);
  });
});

describe('a director nobody wrote down', () => {
  it('is saved as a readable name and never treated as a person', () => {
    const store = createHarness();
    const works = Array.from({ length: 12 }, (_, index) => film(`드라마 ${index}`, { director: ' ' }));
    store.getState().commands.addWorks([...works, film('시')]);
    const { stars, achievements } = store.getState().persisted;

    expect(stars[0]!.director).toBe(UNKNOWN_DIRECTOR);
    expect(achievements.find(({ ruleId }) => ruleId === 'director-master')).toMatchObject({
      progress: 1, unlocked: false,
    });
    const shelves = groupArchive(stars, 'director');
    expect(shelves[0]!.title).toBe('이창동');
    expect(shelves.at(-1)!.title).toBe('감독을 적지 않은 작품');
    expect(matchesSearch(stars[0]!, '미상')).toBe(false);
  });
});

describe('two halves of one archive', () => {
  function halves(): [ReturnType<typeof createHarness>, PersistedStateV2] {
    const uuid = new IncrementingUuidProvider();
    const phone = createHarness(uuid);
    phone.getState().commands.addWorks([film('시'), film('밀양'), film('버닝'), film('오아시스'), film('박하사탕')]);
    const laptop = createHarness(uuid);
    laptop.getState().commands.addWorks([film('기생충'), film('마더'), film('시')]);
    const [first, second] = laptop.getState().persisted.stars;
    laptop.getState().commands.createConstellation({ name: '봉준호', starIds: [first!.id, second!.id] });
    laptop.getState().commands.addToWatchlist({ title: '옥자', genre: 'SF' });
    return [phone, laptop.getState().persisted];
  }

  it('are joined without losing or doubling an evening', () => {
    const [phone, backup] = halves();
    const result = phone.getState().commands.mergeArchive(backup);
    expect(result.ok && result.value.addedCount).toBe(2);
    const { stars, constellations, watchlist } = phone.getState().persisted;
    expect(stars.map(({ title }) => title)).toEqual([
      '시', '밀양', '버닝', '오아시스', '박하사탕', '기생충', '마더',
    ]);
    expect(constellations.map(({ name }) => name)).toEqual(['봉준호']);
    expect(watchlist.map(({ title }) => title)).toEqual(['옥자']);
    // Doing it again changes nothing.
    const again = phone.getState().commands.mergeArchive(backup);
    expect(again.ok && again.value.addedCount).toBe(0);
    expect(phone.getState().persisted.stars).toHaveLength(7);
    expect(phone.getState().persisted.constellations).toHaveLength(1);
  });
});

describe('finding something again', () => {
  it('looks through titles, people and what was written', () => {
    const store = createHarness();
    store.getState().commands.addWorks([
      film('헤어질 결심', { director: '박찬욱', watchedWith: '지은', review: '안개처럼 남는 말들' }),
    ]);
    const [star] = store.getState().persisted.stars;
    for (const query of ['헤어질결심', 'ㅎㅇㅈ', '박찬욱', '지은', '안개', '']) {
      expect(matchesSearch(star!, query), query).toBe(true);
    }
    expect(matchesSearch(star!, '여름')).toBe(false);
  });

  it('opens the card and sends the camera with it', () => {
    const store = createHarness();
    store.getState().commands.addWorks([film('시')]);
    const { id } = store.getState().persisted.stars[0]!;
    store.getState().commands.openStar(id);
    expect(store.getState().runtime).toMatchObject({
      selectedStarId: id,
      pendingCameraRequest: { type: 'star', starId: id },
    });
  });
});
