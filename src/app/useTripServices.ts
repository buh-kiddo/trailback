import { useCallback, useState } from 'react';
import { needsLegalReturn } from '../domain/legalReturn.ts';
import { splitAtGaps } from '../domain/gaps.ts';
import { cleanPath } from '../domain/tripEdit.ts';
import { inferTravelMode } from '../domain/mapMatching.ts';
import { tripPath, type LatLng, type TravelMode, type Trip } from '../domain/types.ts';
import { planWayBack } from '../services/matching/osrmRouter.ts';
import { MatchingError, snapToRoads } from '../services/matching/osrmMatcher.ts';
import { offlineRecords, offlineSupported, saveRouteOffline } from '../services/maps/offlineMaps.ts';
import type { TripRepository } from '../services/storage/tripRepository.ts';

/** Same line, point for point (trips are re-read from storage, so not the same object). */
function samePath(a: readonly LatLng[], b: readonly LatLng[]): boolean {
  return a.length === b.length && a.every((p, i) => p.lat === b[i]!.lat && p.lng === b[i]!.lng);
}

/**
 * Work on saved trips that runs in the background and needs the network:
 * snapping to roads, planning the way back by road, saving the map offline.
 * Tracks which trips are busy (shown on their cards).
 */
export function useTripServices({
  repo,
  guarded,
  notify,
  refreshTrips,
}: {
  repo: TripRepository;
  guarded: <T>(action: () => T) => T | undefined;
  notify: (message: string) => void;
  refreshTrips: () => void;
}) {
  /** Background work per trip id ("Snapping to roads…", "Saving map… 40%"). */
  const [busy, setBusy] = useState<Record<string, string>>({});
  const [offlineIds, setOfflineIds] = useState<Set<string>>(() => new Set(Object.keys(offlineRecords())));
  const setBusyFor = useCallback((tripId: string, label: string | null) => {
    setBusy((current) => {
      const next = { ...current };
      if (label) next[tripId] = label;
      else delete next[tripId];
      return next;
    });
  }, []);

  /**
   * Plans the legal way back by road for Drive and Ride (domain/legalReturn.ts) and saves it with
   * the trip. Quiet: without signal the way back simply retraces the line, and it can be planned later.
   */
  const planTripWayBack = useCallback(
    async (tripId: string) => {
      const trip = repo.list().find((t) => t.id === tripId);
      const mode = trip ? (trip.travelMode ?? inferTravelMode(trip.points)) : 'walk';
      if (!trip || !needsLegalReturn(mode)) return;
      setBusyFor(trip.id, 'Planning the way back by road…');
      try {
        // Checkpoints only on stretches the phone recorded, not across GPS gaps.
        const recorded = splitAtGaps(trip.points).filter((run) => run.length >= 2);
        const wayBack = await planWayBack(cleanPath(tripPath(trip)), mode, recorded);
        const latest = repo.list().find((t) => t.id === tripId);
        // Edited (trimmed, cut, snapped again) while planning: this plan is for the old line.
        // The edit starts its own planning.
        const unchanged = latest && samePath(tripPath(latest), tripPath(trip));
        if (wayBack && latest && unchanged) {
          guarded(() => repo.save({ ...latest, wayBack }));
          refreshTrips();
        }
      } catch {
        /* offline: the way back retraces the line until it can be planned */
      } finally {
        setBusyFor(tripId, null);
      }
    },
    [repo, guarded, refreshTrips, setBusyFor],
  );

  /** Snaps a trip's track to roads/paths and saves the result. `quiet` hides failures (used right after saving). */
  const snapTrip = useCallback(
    async (trip: Trip, quiet = false, mode: TravelMode = trip.travelMode ?? inferTravelMode(trip.points)) => {
      setBusyFor(trip.id, 'Snapping to roads…');
      try {
        const matched = await snapToRoads(trip.points, mode, {
          onProgress: (done, total) => total > 1 && setBusyFor(trip.id, `Snapping to roads… ${Math.round((done / total) * 100)}%`),
        });
        const latest = repo.list().find((t) => t.id === trip.id);
        if (!latest) return;
        guarded(() => repo.save({ ...latest, travelMode: mode, matched, useRawPath: false }));
        refreshTrips();
        const gaps = matched.filledGaps ? ` · ${matched.filledGaps} GPS ${matched.filledGaps === 1 ? 'gap' : 'gaps'} filled by road` : '';
        notify(`${matched.coverage < 0.99 ? `Snapped ${Math.round(matched.coverage * 100)}% of the trip to roads` : 'Snapped to roads'}${gaps}`);
        void planTripWayBack(trip.id);
      } catch (e) {
        const latest = repo.list().find((t) => t.id === trip.id);
        if (latest && latest.travelMode !== mode) guarded(() => repo.save({ ...latest, travelMode: mode }));
        refreshTrips();
        // Matching failed, but a way back by road may still be possible (not when offline).
        if (!(e instanceof MatchingError && e.reason === 'offline')) void planTripWayBack(trip.id);
        if (!quiet) notify(e instanceof MatchingError ? e.message : 'Could not snap this trip to roads.');
      } finally {
        setBusyFor(trip.id, null);
      }
    },
    [repo, guarded, notify, refreshTrips, setBusyFor, planTripWayBack],
  );

  const saveMapOffline = async (trip: Trip) => {
    if (!offlineSupported()) {
      notify('This browser cannot store maps for offline use.');
      return;
    }
    setBusyFor(trip.id, 'Saving map… 0%');
    try {
      // Cover both the outbound line and the way back by road (they can be on different roads).
      const record = await saveRouteOffline(trip.id, [...tripPath(trip), ...(trip.wayBack?.path ?? []), ...(trip.wayBack?.shortest?.path ?? [])], ({ done, total }) =>
        setBusyFor(trip.id, `Saving map… ${Math.round((done / total) * 100)}%`),
      );
      setOfflineIds(new Set(Object.keys(offlineRecords())));
      notify(`Map saved for offline use (${(record.bytes / 1_048_576).toFixed(1)} MB)`);
    } catch (e) {
      // A TypeError from fetch means no connection; anything else carries its own explanation.
      notify(
        e instanceof TypeError || !(e instanceof Error)
          ? 'Could not download the map. Check your connection and try again.'
          : e.message,
      );
    } finally {
      setBusyFor(trip.id, null);
    }
  };

  return { busy, offlineIds, setOfflineIds, planTripWayBack, snapTrip, saveMapOffline };
}
