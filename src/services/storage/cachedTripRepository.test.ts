import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createCachedTripRepository, type TripBackend } from './cachedTripRepository.ts';
import type { Recording } from '../../domain/recorder.ts';
import type { Trip } from '../../domain/types.ts';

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
const draft = (startedAt: number): Recording => ({ startedAt, points: [], stops: [], distanceM: 0 });

/** An in-memory backend that records every write and can be told to fail or to be slow. */
function fakeBackend() {
  const log: string[] = [];
  const stored = new Map<string, Trip>();
  let storedDraft: Recording | null = null;
  let failNext = false;
  const step = async (entry: string, apply: () => void) => {
    await new Promise((r) => setTimeout(r, 2)); // like IndexedDB: always asynchronous
    if (failNext) {
      failNext = false;
      throw new Error('QuotaExceededError');
    }
    apply();
    log.push(entry);
  };
  const backend: TripBackend = {
    putTrips: (trips) => step(`put ${trips.map((t) => t.id).join(',')}`, () => trips.forEach((t) => stored.set(t.id, t))),
    deleteTrip: (id) => step(`delete ${id}`, () => stored.delete(id)),
    putDraft: (d) => step(`draft ${d?.startedAt ?? 'cleared'}`, () => (storedDraft = d)),
  };
  return { backend, log, stored, draft: () => storedDraft, failNext: () => (failNext = true) };
}

describe('createCachedTripRepository', () => {
  it('answers from memory at once and writes to the backend in order', async () => {
    const fake = fakeBackend();
    const repo = createCachedTripRepository({ trips: [trip('a', 1)], draft: null }, fake.backend);
    repo.save(trip('b', 2));
    repo.remove('a');
    assert.deepEqual(repo.list().map((t) => t.id), ['b'], 'reads see changes before they are written');
    await repo.flush();
    assert.deepEqual(fake.log, ['put b', 'delete a']);
    assert.deepEqual([...fake.stored.keys()], ['b']);
  });

  it('writes only the newest draft when several arrive quickly', async () => {
    const fake = fakeBackend();
    const repo = createCachedTripRepository({ trips: [], draft: null }, fake.backend);
    for (let i = 1; i <= 50; i++) repo.saveDraft(draft(i));
    await repo.flush();
    assert.deepEqual(fake.log, ['draft 50']);
    repo.saveDraft(draft(51));
    repo.clearDraft();
    assert.equal(repo.loadDraft(), null);
    await repo.flush();
    assert.equal(fake.draft(), null, 'a clear after a save wins');
  });

  it('imports only valid, new trips', async () => {
    const fake = fakeBackend();
    const repo = createCachedTripRepository({ trips: [trip('a', 1)], draft: null }, fake.backend);
    assert.equal(repo.importTrips([trip('a', 1), trip('c', 3), { junk: true }]), 1);
    await repo.flush();
    assert.deepEqual(fake.log, ['put c']);
  });

  it('reports a failed save and keeps going', async () => {
    const fake = fakeBackend();
    const repo = createCachedTripRepository({ trips: [], draft: null }, fake.backend);
    const errors: string[] = [];
    const stop = repo.onError((m) => errors.push(m));
    fake.failNext();
    repo.save(trip('a', 1));
    repo.save(trip('b', 2));
    await repo.flush();
    assert.equal(errors.length, 1);
    assert.match(errors[0]!, /Storage may be full/);
    assert.deepEqual(fake.log, ['put b'], 'the next save still happens');
    stop();
  });
});
