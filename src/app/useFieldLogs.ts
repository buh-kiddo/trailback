import { useCallback, useEffect, useState } from 'react';
import { fieldLogFile, sessionSummary } from '../domain/fieldLog.ts';
import { tripPath, type Trip } from '../domain/types.ts';
import { safeFileName } from '../services/device.ts';
import { shareFile } from '../services/share.ts';
import { deleteFieldLog, fieldLogTripIds, getFieldLog } from '../services/storage/fieldLogStore.ts';
import type { TripRepository } from '../services/storage/tripRepository.ts';

/**
 * Field-test logs (ADR 0018) for the trip menu: which trips have one,
 * exporting one, and removing logs whose trip is gone.
 * The list is checked again when the trips change or `saves` (a count of log
 * saves by recording and guidance) goes up.
 */
export function useFieldLogs(repo: TripRepository, notify: (message: string) => void, trips: readonly Trip[], saves: number) {
  /** Trips with a field-test log (raw GPS readings), which the trip menu can export. */
  const [loggedIds, setLoggedIds] = useState<Set<string>>(() => new Set());
  const refreshLogged = useCallback(() => {
    void fieldLogTripIds()
      .then(setLoggedIds)
      .catch(() => undefined);
  }, []);

  // Which trips have a field-test log: checked again when trips change or guidance ends.
  useEffect(() => refreshLogged(), [trips, saves, refreshLogged]);
  // Logs of recordings that were never saved (the app closed mid-recording) are removed once.
  useEffect(() => {
    void fieldLogTripIds()
      .then((ids) => {
        const known = new Set(repo.list().map((t) => t.id));
        // Not while a recording draft waits to be resumed, nor if trips failed to load.
        if (repo.loadDraft() || known.size === 0) return;
        for (const id of ids) if (!known.has(id)) void deleteFieldLog(id).catch(() => undefined);
      })
      .catch(() => undefined);
  }, [repo]);

  /** Saves or shares the trip's field-test log (every GPS reading and what the app said). */
  const exportFieldLog = async (trip: Trip) => {
    try {
      const log = await getFieldLog(trip.id);
      if (!log) {
        notify('This trip has no field-test log yet.');
        return;
      }
      const text = fieldLogFile(log, {
        name: trip.name,
        ...(trip.travelMode ? { mode: trip.travelMode } : {}),
        path: tripPath(trip),
        stops: trip.stops,
        ...(trip.wayBack ? { wayBack: trip.wayBack.path } : {}),
      });
      const outcome = await shareFile(`${safeFileName(trip.name)}-field-log.json`, text, 'application/json');
      if (outcome === 'downloaded') notify(`Field-test log saved (${log.sessions.map(sessionSummary).join('; ')}).`);
    } catch {
      notify('Could not read the field-test log.');
    }
  };

  /** Removes a deleted trip's log. */
  const forgetLog = useCallback(
    (tripId: string) => void deleteFieldLog(tripId).then(refreshLogged, () => undefined),
    [refreshLogged],
  );

  return { loggedIds, exportFieldLog, forgetLog };
}
