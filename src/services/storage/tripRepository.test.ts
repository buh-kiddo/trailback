import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createTripRepository, type KeyValueStore } from './tripRepository.ts';
import type { Trip } from '../../domain/types.ts';

const memoryStore = (): KeyValueStore => {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
};

const trip = (id: string, startedAt: number): Trip => ({
  schemaVersion: 1,
  id,
  name: `Trip ${id}`,
  startedAt,
  endedAt: startedAt + 1,
  distanceM: 10,
  points: [
    { lat: 0, lng: 0, t: 0, accuracy: 5 },
    { lat: 0, lng: 0.0001, t: 1, accuracy: 5 },
  ],
  stops: [],
});

describe('tripRepository', () => {
  it('saves, lists newest first, and removes', () => {
    const repo = createTripRepository(memoryStore());
    repo.save(trip('a', 1));
    repo.save(trip('b', 2));
    assert.deepEqual(repo.list().map((t) => t.id), ['b', 'a']);
    repo.remove('b');
    assert.deepEqual(repo.list().map((t) => t.id), ['a']);
  });

  it('imports only valid, new trips from a backup', () => {
    const repo = createTripRepository(memoryStore());
    repo.save(trip('a', 1));
    const added = repo.importTrips([trip('a', 1), trip('c', 3), { junk: true }, null]);
    assert.equal(added, 1);
    assert.equal(repo.list().length, 2);
  });

  it('survives corrupt stored data', () => {
    const store = memoryStore();
    store.setItem('trailback.trips.v1', '{not json');
    assert.deepEqual(createTripRepository(store).list(), []);
  });

  it('keeps and clears the recording draft', () => {
    const repo = createTripRepository(memoryStore());
    repo.saveDraft({ startedAt: 1, points: [], stops: [], distanceM: 0 });
    assert.equal(repo.loadDraft()?.startedAt, 1);
    repo.clearDraft();
    assert.equal(repo.loadDraft(), null);
  });
});
