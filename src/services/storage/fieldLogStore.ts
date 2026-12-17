/**
 * Field-test logs (domain/fieldLog.ts), kept in IndexedDB by trip id, apart
 * from the trips so the trip list stays small. Every call fails quietly to
 * the caller's catch: a log is a testing aid and must never get in the way.
 */

import { withSession, type FieldLog, type FieldSession } from '../../domain/fieldLog.ts';
import { STORES, transact } from './idb.ts';

export async function getFieldLog(tripId: string): Promise<FieldLog | undefined> {
  return (await transact(STORES.logs, 'readonly', (store) => store.get(tripId) as IDBRequest<FieldLog | undefined>)) ?? undefined;
}

/** Adds a finished session to the trip's log. Sessions with no readings are not kept. */
export async function saveFieldSession(tripId: string, session: FieldSession): Promise<void> {
  if (session.fixes.length === 0) return;
  const log = withSession(await getFieldLog(tripId), tripId, session);
  await transact(STORES.logs, 'readwrite', (store) => store.put(log, tripId));
}

export async function deleteFieldLog(tripId: string): Promise<void> {
  await transact(STORES.logs, 'readwrite', (store) => store.delete(tripId));
}

/** Ids of trips that have a log. */
export async function fieldLogTripIds(): Promise<Set<string>> {
  const keys = await transact(STORES.logs, 'readonly', (store) => store.getAllKeys());
  return new Set((keys ?? []).map(String));
}
