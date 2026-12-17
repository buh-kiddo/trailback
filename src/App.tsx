import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapView, type MapPin } from './components/MapView.tsx';
import { Dialog, type DialogAction, type DialogSpec } from './components/Dialog.tsx';
import { GpsBadge } from './components/GpsBadge.tsx';
import { Brand } from './components/Brand.tsx';
import { Icon } from './components/Icon.tsx';
import { Dock } from './components/Dock.tsx';
import { StopEditor } from './components/StopEditor.tsx';
import { StopsList } from './components/StopsList.tsx';
import { TripEditor } from './components/TripEditor.tsx';
import { deletePhotos } from './services/storage/photoStore.ts';
import { stopLabel } from './domain/recorder.ts';
import { HomeScreen } from './screens/HomeScreen.tsx';
import { RecordingPill, RecordingScreen } from './screens/RecordingScreen.tsx';
import { NavBanner, ReturnScreen } from './screens/ReturnScreen.tsx';
import { useRecording } from './hooks/useRecording.ts';
import { useReturnNavigation } from './hooks/useReturnNavigation.ts';
import { useLocationPreview } from './hooks/useLocationPreview.ts';
import { useHeading } from './hooks/useHeading.ts';
import { requestCompassPermission } from './services/compass.ts';
import { currentTheme, onThemeChange, setThemeChoice, THEME_LABEL, themeChoice, type ThemeChoice } from './services/theme.ts';
import { buildRoute, usesWayBack, type RouteDirection } from './domain/returnRoute.ts';
import { isOutdatedWayBack, needsLegalReturn } from './domain/legalReturn.ts';
import { splitAtGaps } from './domain/gaps.ts';
import { cleanPath, type EditResult } from './domain/tripEdit.ts';
import { planWayBack } from './services/matching/osrmRouter.ts';
import { resample } from './domain/route.ts';
import { jitter, sampleTrack } from './domain/sampleRoute.ts';
import { gpxToTrip, tripToGpx } from './domain/gpx.ts';
import { tripFromSharedPayload } from './domain/sharedTrip.ts';
import { shareLink, shareLinkFor } from './services/share.ts';
import { sharedDataIn, unpackSharedData } from './services/shareLink.ts';
import { formatDateTime, formatDistance } from './domain/format.ts';
import { tripPath, type LatLng, type Stop, type StopDetails, type Trip, type TravelMode } from './domain/types.ts';
import { inferTravelMode, pathLength, TRAVEL_MODE_LABEL } from './domain/mapMatching.ts';
import { previewLocationSource, tripLocationSource } from './services/location/index.ts';
import { openAppSettings } from './services/location/nativeLocationSource.ts';
import { isNativeApp } from './services/platform.ts';
import { MatchingError, MATCH_PROVIDER, snapToRoads } from './services/matching/osrmMatcher.ts';
import {
  clearOfflineMaps,
  forgetOfflineRecord,
  offlineRecords,
  offlineSupported,
  saveRouteOffline,
} from './services/maps/offlineMaps.ts';
import { createSimulatedLocationSource } from './services/location/simulatedLocationSource.ts';
import { locationHelp } from './services/location/locationHelp.ts';
import type { LocationError } from './services/location/LocationSource.ts';
import type { TripRepository } from './services/storage/tripRepository.ts';
import { downloadText, newId, safeFileName } from './services/device.ts';

type Mode = 'home' | 'recording' | 'returning';

/** How much of the bottom panel stays visible when pulled down: enough for the key line of each screen. */
const PANEL_PEEK: Record<Mode, number> = { home: 200, recording: 120, returning: 100 };

/** `repo` is opened before the first render (see main.tsx), so trips are ready at once. */
/** Same line, point for point (trips are re-read from storage, so not the same object). */
function samePath(a: readonly LatLng[], b: readonly LatLng[]): boolean {
  return a.length === b.length && a.every((p, i) => p.lat === b[i]!.lat && p.lng === b[i]!.lng);
}

export function App({ repo }: { repo: TripRepository }) {
  const [trips, setTrips] = useState<Trip[]>(() => repo.list());
  const [selectedId, setSelectedId] = useState<string | null>(() => repo.list()[0]?.id ?? null);
  const [mode, setMode] = useState<Mode>('home');
  const [isDemo, setIsDemo] = useState(false);
  const [follow, setFollow] = useState(true);
  /** Light or dark, as currently shown (follows the phone when the choice is Match phone). */
  const [theme, setTheme] = useState(currentTheme);
  useEffect(() => onThemeChange(setTheme), []);
  /** Compass mode: the map turns so the way you face or go points up. */
  const [compassMode, setCompassMode] = useState(() => readFlag(COMPASS_KEY));
  const [dialog, setDialog] = useState<DialogSpec | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [returnTrip, setReturnTrip] = useState<Trip | null>(null);
  /** The stop editor: for a new stop while recording, or an existing stop of a saved trip. */
  const [stopEditor, setStopEditor] = useState<
    { kind: 'new'; message?: string } | { kind: 'edit'; tripId: string; stop: Stop } | null
  >(null);
  /** Saved trip whose stops list is open. */
  const [stopsListTripId, setStopsListTripId] = useState<string | null>(null);
  /** Saved trip being edited, and the edited version shown on the map. */
  const [editTripId, setEditTripId] = useState<string | null>(null);
  const [editPreview, setEditPreview] = useState<Trip | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const recorder = useRecording(repo);
  const nav = useReturnNavigation();
  const preview = useLocationPreview(previewLocationSource);
  /** Background work per trip id ("Snapping to roads…", "Saving map… 40%"). */
  const [busy, setBusy] = useState<Record<string, string>>({});
  const [offlineIds, setOfflineIds] = useState<Set<string>>(() => new Set(Object.keys(offlineRecords())));

  const closeDialog = useCallback(() => setDialog(null), []);
  const notify = useCallback((message: string) => setToast(message), []);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  const refreshTrips = useCallback(() => setTrips(repo.list()), [repo]);
  // Saves to IndexedDB finish in the background; tell the user if one fails.
  useEffect(() => repo.onError(notify), [repo, notify]);

  /** Runs a storage operation and shows a message instead of crashing if it fails. */
  const guarded = useCallback(
    <T,>(action: () => T): T | undefined => {
      try {
        return action();
      } catch (e) {
        notify(e instanceof Error ? e.message : 'Something went wrong');
        return undefined;
      }
    },
    [notify],
  );

  /** Explains how to switch location on, for errors the user has to fix themselves. */
  const showLocationHelp = useCallback((error: LocationError) => {
    if (error.kind === 'timeout') return;
    const help = locationHelp(error);
    const canOpenSettings = isNativeApp() && error.kind === 'permission-denied';
    setDialog({
      title: help.title,
      message: help.message,
      actions: canOpenSettings
        ? [{ label: 'Not now' }, { label: 'Open settings', tone: 'primary', onSelect: openAppSettings }]
        : [{ label: 'OK', tone: 'primary' }],
    });
  }, []);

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
      const record = await saveRouteOffline(trip.id, [...tripPath(trip), ...(trip.wayBack?.path ?? [])], ({ done, total }) =>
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

  const turnOnGps = () => {
    setFollow(true);
    preview.start(showLocationHelp);
  };

  // A blocked permission while recording or navigating gets the same help.
  const liveError = recorder.error ?? nav.error;
  useEffect(() => {
    if (liveError) showLocationHelp(liveError);
  }, [liveError, showLocationHelp]);


  // Offer to recover a recording that was interrupted (tab closed, phone restarted).
  useEffect(() => {
    const draft = repo.loadDraft();
    if (!draft || draft.points.length < 2) return;
    setDialog({
      title: 'Unfinished recording found',
      message: `The app closed while recording ${formatDistance(draft.distanceM)}. Save what was captured?`,
      actions: [
        { label: 'Discard', onSelect: () => repo.clearDraft() },
        {
          label: 'Save it',
          tone: 'primary',
          onSelect: () =>
            guarded(() => {
              const id = `recovered-${draft.startedAt}`;
              const last = draft.points[draft.points.length - 1]!;
              repo.save({
                schemaVersion: 1,
                id,
                name: 'Recovered trip',
                startedAt: draft.startedAt,
                endedAt: last.t,
                distanceM: Math.round(draft.distanceM),
                points: draft.points,
                stops: draft.stops,
              });
              repo.clearDraft();
              refreshTrips();
              setSelectedId(id);
            }),
        },
      ],
    });
  }, [repo, guarded, refreshTrips]);

  /* ---------- recording ---------- */

  const completeRecording = useCallback(
    (name: string) => {
      const trip = guarded(() => recorder.finish(name));
      if (!trip) return;
      refreshTrips();
      setSelectedId(trip.id);
      setMode('home');
      notify(`Saved “${trip.name}”`);
      // Snap to roads in the background; if offline, the user can do it later from the trip menu.
      void snapTrip(trip, true);
    },
    [guarded, recorder, refreshTrips, notify, snapTrip],
  );

  const startLiveRecording = () => {
    preview.stop();
    setIsDemo(false);
    setFollow(true);
    setMode('recording');
    recorder.start(tripLocationSource);
    // Android app, first recording: some phones' battery savers stop background apps even with
    // location permission. Point the user to the one setting that prevents gaps. Shown once.
    if (isNativeApp() && !readFlag(BATTERY_TIP_KEY)) {
      writeFlag(BATTERY_TIP_KEY, true);
      setDialog({
        title: 'Keep recording with the screen off',
        message:
          'Trailback records in your pocket, but some phones (Tecno, Infinix, Xiaomi, Samsung and others) stop apps in the background to save battery. ' +
          'In Settings, open Battery and set Trailback to Unrestricted (or "No restrictions") to avoid gaps.',
        actions: [{ label: 'Not now' }, { label: 'Open settings', tone: 'primary', onSelect: openAppSettings }],
      });
    }
  };

  // Website: phones stop GPS for web pages while the screen is off. If that happened during a
  // recording, say so once, and point to the Android app (the gap is filled by road when saved).
  const screenOffWarned = useRef(false);
  useEffect(() => {
    if (mode !== 'recording' || isDemo || isNativeApp()) {
      screenOffWarned.current = false;
      return;
    }
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt > 10_000 && !screenOffWarned.current) {
        screenOffWarned.current = true;
        setDialog({
          title: 'Recording paused while the screen was off',
          message:
            'Phones stop GPS for websites when the screen is off or you switch app, so part of this trip was not recorded. ' +
            'When you save, Trailback fills the gap with the road route. To record with the screen off, use the Trailback Android app.',
          actions: [{ label: 'OK', tone: 'primary' }],
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [mode, isDemo]);

  const startDemoRecording = () => {
    preview.stop();
    const demo = sampleTrack();
    setIsDemo(true);
    setFollow(true);
    setMode('recording');
    recorder.start(createSimulatedLocationSource(demo.points), {
      autoStopAtFix: demo.stopIndices,
      onSourceEnd: () => completeRecording('Demo: Nairobi CBD walk'),
    });
  };

  const askStopName = () => {
    const minutes = recorder.suggestion?.minutes;
    setStopEditor({ kind: 'new', message: minutes ? `You’ve been here ${minutes} minutes.` : undefined });
  };

  const saveNewStop = (details: StopDetails) => {
    const label = stopLabel(recorder.recording?.stops.length ?? 0);
    setStopEditor(null);
    if (recorder.addStop(details)) notify(`Stop ${label} saved`);
    else notify('Waiting for GPS before a stop can be marked');
  };

  /** Saves edits to a stop of a saved trip, removing a photo that was replaced or removed. */
  const saveEditedStop = (tripId: string, stop: Stop, details: StopDetails) => {
    setStopEditor(null);
    const trip = repo.list().find((t) => t.id === tripId);
    if (!trip) return;
    const updated: Stop = { ...stop, name: details.name || stop.label, note: details.note, photoId: details.photoId };
    if (!updated.note) delete updated.note;
    if (!updated.photoId) delete updated.photoId;
    guarded(() => {
      repo.save({ ...trip, stops: trip.stops.map((s) => (s.id === stop.id ? updated : s)) });
      refreshTrips();
      notify(`Stop ${stop.label} updated`);
    });
    if (stop.photoId && stop.photoId !== details.photoId) void deletePhotos([stop.photoId]).catch(() => undefined);
  };

  /** Photos belonging to stops, for clean-up when their trip goes. */
  const photoIdsOf = (stops: readonly Stop[]) => stops.flatMap((s) => (s.photoId ? [s.photoId] : []));

  const askFinish = () => {
    if ((recorder.recording?.points.length ?? 0) < 2) {
      setDialog({
        title: 'Nothing recorded yet',
        message: 'There are no usable GPS points yet. Keep going, or discard this recording?',
        actions: [
          {
            label: 'Discard',
            tone: 'danger',
            onSelect: () => {
              void deletePhotos(photoIdsOf(recorder.recording?.stops ?? [])).catch(() => undefined);
              recorder.discard();
              setMode('home');
            },
          },
          { label: 'Keep going', tone: 'primary' },
        ],
      });
      return;
    }
    const now = new Date();
    setDialog({
      title: 'Finish this trip?',
      message: 'Give it a name so you can find it later.',
      input: {
        label: 'Trip name',
        initialValue: `Trip ${now.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      },
      actions: [{ label: 'Keep recording' }, { label: 'Save trip', tone: 'primary', onSelect: completeRecording }],
    });
  };

  /* ---------- the way back ---------- */

  const startReturn = (trip: Trip, simulate: boolean, direction: RouteDirection) => {
    guarded(() => {
      const source = simulate
        ? createSimulatedLocationSource(jitter(resample(buildRoute(trip, direction).path, 6)))
        : tripLocationSource;
      preview.stop();
      nav.start(trip, source, direction);
      setReturnTrip(trip);
      setIsDemo(simulate);
      setFollow(true);
      setMode('returning');
    });
  };

  /**
   * 'back' retraces a trip from its last stop to its first; 'forward' follows it
   * as recorded. The main button does 'back' for your own trips and 'forward'
   * for trips shared with you; the trip menu offers the other one.
   */
  const askTakeBack = (trip: Trip, direction: RouteDirection = trip.receivedAt ? 'forward' : 'back') => {
    setSelectedId(trip.id);
    const first = trip.stops[0]?.name ?? 'the start';
    const last = trip.stops[trip.stops.length - 1]?.name ?? 'the end';
    const forward = direction === 'forward';
    setDialog({
      title: forward ? 'Follow this trip' : 'Take me back',
      message:
        (forward
          ? `Follow “${trip.name}” from ${first} to ${last}, the way it was recorded (${formatDistance(trip.distanceM)}). Start at ${first}.`
          : usesWayBack(trip)
            ? `Back from ${last} to ${first} by road (${formatDistance(pathLength(trip.wayBack!.path))}), keeping to the roads you used, on the correct side for one-way streets and divided roads.`
            : `Retrace “${trip.name}” from ${last} to ${first}, the way you came (${formatDistance(trip.distanceM)}).`) +
        ` Directions are set for ${TRAVEL_MODE_LABEL[trip.travelMode ?? inferTravelMode(trip.points)].toLowerCase()}; change it in the trip menu.`,
      actions: [
        { label: 'Cancel' },
        { label: 'Simulate', onSelect: () => startReturn(trip, true, direction) },
        { label: 'Start', tone: 'primary', onSelect: () => startReturn(trip, false, direction) },
      ],
    });
  };

  const endReturn = () => {
    nav.stop();
    setReturnTrip(null);
    setMode('home');
  };

  /* ---------- trip management ---------- */

  const openTripMenu = (trip: Trip) => {
    setSelectedId(trip.id);
    const mode = trip.travelMode ?? inferTravelMode(trip.points);
    const working = Boolean(busy[trip.id]);
    const roadAction: DialogAction = !trip.matched
      ? { label: 'Snap to roads', icon: 'road', groupStart: true, onSelect: () => void snapTrip(trip) }
      : !trip.matched.streets && !trip.useRawPath
        ? { label: 'Snap again to add street names', icon: 'road', groupStart: true, onSelect: () => void snapTrip(trip) }
        : trip.useRawPath
          ? { label: 'Follow the route snapped to roads', icon: 'road', groupStart: true, onSelect: () => setRawPath(trip, false) }
          : { label: 'Follow the raw GPS line instead', icon: 'road', groupStart: true, onSelect: () => setRawPath(trip, true) };
    const first = trip.stops[0]?.label ?? 'start';
    const last = trip.stops[trip.stops.length - 1]?.label ?? 'end';
    // Drive/Ride: the way back by road (the legal way, other side of divided roads) or the exact line.
    const wayBackAction: DialogAction[] = !needsLegalReturn(mode) || working
      ? []
      : !trip.wayBack || trip.wayBack.mode !== mode
        ? [{ label: 'Plan the way back by road', icon: 'route', onSelect: () => void planTripWayBack(trip.id) }]
        : isOutdatedWayBack(trip.wayBack)
          ? [{ label: 'Plan the way back again (shorter routes)', icon: 'route', onSelect: () => void planTripWayBack(trip.id) }]
          : trip.retraceExactly
            ? [{ label: 'Way back: use the roads (one-way rules)', icon: 'route', onSelect: () => setRetrace(trip, false) }]
            : [{ label: 'Way back: retrace my exact line instead', icon: 'route', onSelect: () => setRetrace(trip, true) }];
    const credits = trip.matched
      ? ` Roads matched by ${MATCH_PROVIDER.name}. Map data © OpenStreetMap contributors; spot a mistake? openstreetmap.org/fixthemap`
      : '';
    setDialog({
      title: trip.name,
      message: `${formatDistance(trip.distanceM)}, ${trip.stops.length} stops, ${TRAVEL_MODE_LABEL[mode].toLowerCase()}. ${trip.receivedAt ? 'Received' : 'Recorded'} ${formatDateTime(trip.receivedAt ?? trip.startedAt)}.${credits}`,
      layout: 'list',
      // Grouped by what you want to do: go, tidy up, roads and maps, files. Close is quiet.
      actions: [
        trip.receivedAt
          ? { label: `Way back (${last} to ${first})`, icon: 'back', onSelect: () => askTakeBack(trip, 'back') }
          : { label: `Follow from the start (${first} to ${last})`, icon: 'play', onSelect: () => askTakeBack(trip, 'forward') },
        { label: 'Share trip', icon: 'share', onSelect: () => askShare(trip) },
        { label: 'Stops, notes & photos', icon: 'pin', groupStart: true, onSelect: () => setStopsListTripId(trip.id) },
        { label: 'Trim ends, clean up GPS', icon: 'scissors', onSelect: () => setEditTripId(trip.id) },
        { label: 'Rename', icon: 'pencil', onSelect: () => askRename(trip) },
        ...(working
          ? []
          : [
              roadAction,
              ...wayBackAction,
              { label: `Travel mode: ${TRAVEL_MODE_LABEL[mode]}`, icon: 'mode', onSelect: () => askTravelMode(trip) } satisfies DialogAction,
              { label: offlineIds.has(trip.id) ? 'Update offline map' : 'Save map for offline use', icon: 'map', onSelect: () => void saveMapOffline(trip) } satisfies DialogAction,
            ]),
        { label: 'Export GPX file', icon: 'file', groupStart: true, onSelect: () => downloadText(`${safeFileName(trip.name)}.gpx`, tripToGpx(trip), 'application/gpx+xml') },
        { label: 'Delete trip', icon: 'trash', tone: 'danger', onSelect: () => confirmDelete(trip) },
        { label: 'Close', tone: 'quiet', groupStart: true },
      ],
    });
  };

  /* ---------- sharing ---------- */

  const askShare = (trip: Trip) =>
    setDialog({
      title: `Share “${trip.name}”`,
      message:
        'Send a link: whoever opens it can add this trip to Trailback and follow it from the start. ' +
        'The link carries the path, stop names and notes, so anyone you send it to can see where you went. Photos stay on your phone.',
      actions: [
        { label: 'Cancel' },
        { label: 'GPX file', onSelect: () => downloadText(`${safeFileName(trip.name)}.gpx`, tripToGpx(trip), 'application/gpx+xml') },
        { label: 'Send link', tone: 'primary', onSelect: () => void sendTripLink(trip) },
      ],
    });

  const sendTripLink = async (trip: Trip) => {
    const link = await shareLinkFor(trip);
    const outcome = await shareLink(link, trip.name);
    if (outcome === 'copied') notify('Link copied. Paste it into WhatsApp, SMS or email.');
    if (outcome === 'failed') {
      // No share sheet and no clipboard: show the link so it can be copied by hand.
      setDialog({
        title: 'Copy this link',
        message: 'Select the link, copy it, and send it in any message.',
        input: { label: 'Link', initialValue: link, maxLength: link.length },
        actions: [{ label: 'Done', tone: 'primary' }],
      });
    }
  };

  /** A trip that arrived by link, waiting to be offered once nothing else is on screen. */
  const [incoming, setIncoming] = useState<Trip | null>(null);

  /** Reads a share link (or a message containing one) and offers the trip. */
  const receiveShared = useCallback(
    async (text: string) => {
      const data = sharedDataIn(text);
      if (!data) return false;
      try {
        setIncoming(tripFromSharedPayload(await unpackSharedData(data), newId(), Date.now()));
      } catch (e) {
        notify(e instanceof Error ? e.message : 'That link could not be read.');
      }
      return true;
    },
    [notify],
  );

  // Opened from a share link: read the trip, then take it out of the address bar so a reload doesn't offer it again.
  useEffect(() => {
    const check = () => {
      if (!sharedDataIn(location.hash)) return;
      void receiveShared(location.hash);
      history.replaceState(null, '', location.pathname + location.search);
    };
    check();
    window.addEventListener('hashchange', check);
    return () => window.removeEventListener('hashchange', check);
  }, [receiveShared]);

  useEffect(() => {
    if (!incoming || dialog || mode !== 'home') return;
    const trip = incoming;
    setIncoming(null);
    const first = trip.stops[0];
    const last = trip.stops[trip.stops.length - 1];
    setDialog({
      title: 'A trip was shared with you',
      message: `“${trip.name}”: ${formatDistance(trip.distanceM)}, ${trip.stops.length} stops${first && last ? `, from ${first.name} to ${last.name}` : ''}. Add it to your trips? You can then follow it from the start.`,
      actions: [
        { label: 'Not now' },
        {
          label: 'Add trip',
          tone: 'primary',
          onSelect: () =>
            guarded(() => {
              repo.save(trip);
              refreshTrips();
              setSelectedId(trip.id);
              notify(`Added “${trip.name}”. Tap Follow trip when you're at ${first?.name ?? 'the start'}.`);
              // Match it to roads here too, for street names in the directions (quietly; it works without).
              void snapTrip(trip, true);
            }),
        },
      ],
    });
  }, [incoming, dialog, mode, guarded, repo, refreshTrips, notify]);

  const askPasteLink = () =>
    setDialog({
      title: 'Add a shared trip',
      message: 'Paste the Trailback link (or the whole message it came in).',
      input: { label: 'Link', initialValue: '', maxLength: 20_000, placeholder: 'https://…#trip=…' },
      actions: [
        { label: 'Cancel' },
        {
          label: 'Add',
          tone: 'primary',
          onSelect: (text) => void receiveShared(text).then((found) => found || notify('That is not a Trailback trip link.')),
        },
      ],
    });

  const saveTripEdit = (original: Trip, result: EditResult) => {
    setEditTripId(null);
    guarded(() => {
      repo.save(result.trip);
      refreshTrips();
      notify('Trip updated');
      const photos = result.droppedStops.flatMap((s) => (s.photoId ? [s.photoId] : []));
      if (photos.length) void deletePhotos(photos).catch(() => undefined);
      // The line changed, so match it to roads again (quietly; the GPS line works meanwhile).
      if (result.pathChanged && original.matched) void snapTrip(result.trip, true);
    });
  };

  const setRetrace = (trip: Trip, retraceExactly: boolean) =>
    guarded(() => {
      repo.save({ ...trip, retraceExactly });
      refreshTrips();
      notify(retraceExactly ? 'The way back retraces your exact line' : 'The way back uses the roads, the legal way');
    });

  const setRawPath = (trip: Trip, useRawPath: boolean) =>
    guarded(() => {
      repo.save({ ...trip, useRawPath });
      refreshTrips();
      notify(useRawPath ? 'Following the raw GPS line' : 'Following the route snapped to roads');
    });

  const askTravelMode = (trip: Trip) =>
    setDialog({
      title: 'How did you travel?',
      message: 'This picks which roads and paths the trip is matched to. Changing it snaps the trip again.',
      actions: (['walk', 'ride', 'drive'] as const).map((m) => ({
        label: TRAVEL_MODE_LABEL[m],
        tone: m === (trip.travelMode ?? inferTravelMode(trip.points)) ? ('primary' as const) : ('plain' as const),
        onSelect: () => void snapTrip(trip, false, m),
      })),
    });

  const askRename = (trip: Trip) =>
    setDialog({
      title: 'Rename trip',
      input: { label: 'Trip name', initialValue: trip.name },
      actions: [
        { label: 'Cancel' },
        {
          label: 'Save',
          tone: 'primary',
          onSelect: (name) => name && guarded(() => { repo.save({ ...trip, name }); refreshTrips(); }),
        },
      ],
    });

  const confirmDelete = (trip: Trip) =>
    setDialog({
      title: `Delete “${trip.name}”?`,
      message: 'This cannot be undone.',
      actions: [
        { label: 'Cancel' },
        {
          label: 'Delete',
          tone: 'danger',
          onSelect: () =>
            guarded(() => {
              repo.remove(trip.id);
              void deletePhotos(photoIdsOf(trip.stops)).catch(() => undefined);
              forgetOfflineRecord(trip.id);
              setOfflineIds(new Set(Object.keys(offlineRecords())));
              refreshTrips();
              setSelectedId(null);
            }),
        },
      ],
    });

  const openBackup = () =>
    setDialog({
      title: 'Backup & import',
      message:
        'Trips are stored on this phone only. Save a backup file to keep them safe or move them to another phone (it includes stop notes but not photos). You can also add a trip someone shared with you, or open a GPX file from another app.',
      layout: 'list',
      actions: [
        {
          label: 'Save backup',
          icon: 'download',
          tone: 'primary',
          onSelect: () => downloadText('trailback-backup.json', JSON.stringify(repo.list(), null, 1), 'application/json'),
        },
        { label: 'Restore or open GPX', icon: 'file', onSelect: () => fileInputRef.current?.click() },
        { label: 'Paste a shared link', icon: 'link', onSelect: askPasteLink },
        {
          label: 'Clear offline maps',
          icon: 'layers',
          groupStart: true,
          onSelect: () =>
            void clearOfflineMaps().then(() => {
              setOfflineIds(new Set());
              notify('Offline maps cleared');
            }),
        },
        { label: 'Close', tone: 'quiet', groupStart: true },
      ],
    });

  const askAppearance = () => {
    const chosen = themeChoice();
    setDialog({
      title: 'Appearance',
      message: 'Light or dark screens and map. “Match phone” follows your phone’s dark mode setting.',
      layout: 'list',
      actions: (['system', 'light', 'dark'] as const satisfies readonly ThemeChoice[]).map((choice) => ({
        label: `${THEME_LABEL[choice]}${choice === chosen ? ' ✓' : ''}`,
        icon: choice === 'light' ? ('sun' as const) : choice === 'dark' ? ('moon' as const) : ('layers' as const),
        tone: choice === chosen ? ('primary' as const) : ('plain' as const),
        onSelect: () => setThemeChoice(choice),
      })),
    });
  };

  const onRestoreFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    // A GPX file (from Trailback or another app) becomes one trip to follow.
    if (/\.gpx$/i.test(file.name) || text.trimStart().startsWith('<')) {
      try {
        const trip = gpxToTrip(text, newId(), Date.now(), file.name.replace(/\.gpx$/i, ''));
        guarded(() => {
          repo.save(trip);
          refreshTrips();
          setSelectedId(trip.id);
          notify(`Added “${trip.name}”`);
        });
      } catch (e) {
        notify(e instanceof Error ? e.message : 'That GPX file could not be read.');
      }
      return;
    }
    try {
      const added = repo.importTrips(JSON.parse(text));
      refreshTrips();
      notify(added ? `Restored ${added} trip${added === 1 ? '' : 's'}` : 'No new trips in that file');
    } catch {
      notify('That file is not a Trailback backup');
    }
  };

  /* ---------- map data ---------- */

  const selectedTrip = trips.find((t) => t.id === selectedId) ?? null;
  const stopsListTrip = stopsListTripId ? trips.find((t) => t.id === stopsListTripId) : undefined;
  const editTrip = editTripId ? trips.find((t) => t.id === editTripId) : undefined;
  /** Map pins; the stop you are heading for is green (A on the way back, the last stop when following forward). */
  const pinsFor = (stops: readonly Stop[], destination: 'first' | 'last' = 'first'): MapPin[] => {
    const target = destination === 'first' ? 0 : stops.length - 1;
    return stops.map((s, i) => ({ key: s.id, label: s.label, title: s.name, position: s, variant: i === target ? 'destination' : 'stop' }));
  };

  const map = useMemo(() => {
    if (editPreview && selectedTrip) {
      // Editing: the kept part in red over the original in grey.
      return { track: tripPath(editPreview), walked: tripPath(selectedTrip), pins: pinsFor(editPreview.stops), fitKey: `edit-${selectedTrip.id}` };
    }
    if (mode === 'recording' && recorder.recording) {
      return { track: recorder.recording.points, pins: pinsFor(recorder.recording.stops), fitKey: undefined };
    }
    if (mode === 'returning' && nav.route && returnTrip) {
      const p = nav.progress;
      const walked: LatLng[] = p ? [...nav.route.path.slice(0, p.segmentIndex + 1), p.snapped] : [];
      return { route: nav.route.path, walked, pins: pinsFor(returnTrip.stops, nav.route.direction === 'forward' ? 'last' : 'first'), fitKey: `return-${returnTrip.id}` };
    }
    if (selectedTrip) return { track: tripPath(selectedTrip), pins: pinsFor(selectedTrip.stops), fitKey: `trip-${selectedTrip.id}` };
    return { fitKey: undefined };
  }, [mode, recorder.recording, nav.route, nav.progress, returnTrip, selectedTrip, editPreview]);

  const activeFix =
    mode === 'recording' ? recorder.lastFix : mode === 'returning' ? nav.lastFix : preview.active ? preview.fix : null;
  const activeError = mode === 'recording' ? recorder.error : mode === 'returning' ? nav.error : preview.error;
  const heading = useHeading(activeFix, compassMode && mode !== 'home');
  const me = useMemo(
    () =>
      activeFix ? { position: { lat: activeFix.lat, lng: activeFix.lng }, accuracy: activeFix.accuracy, heading } : null,
    [activeFix, heading],
  );
  // In compass mode, keep the last known direction while it is briefly unknown, rather than snapping back to north.
  const lastBearing = useRef(0);
  const compassActive = compassMode && mode !== 'home';
  if (compassActive && heading !== undefined) lastBearing.current = heading;
  const mapBearing = compassActive ? lastBearing.current : 0;
  const rejoin = useMemo(
    () =>
      mode === 'returning' && nav.progress?.rejoin && nav.lastFix
        ? { from: { lat: nav.lastFix.lat, lng: nav.lastFix.lng }, to: nav.progress.rejoin.point }
        : null,
    [mode, nav.progress, nav.lastFix],
  );

  const toggleCompass = async () => {
    if (compassMode) {
      setCompassMode(false);
      writeFlag(COMPASS_KEY, false);
      return;
    }
    // iPhone asks for permission here; without it the map still turns with the direction of travel.
    await requestCompassPermission();
    setCompassMode(true);
    setFollow(true);
    writeFlag(COMPASS_KEY, true);
  };

  return (
    <div className="app">
      <MapView {...map} me={me} bearing={mapBearing} rejoin={rejoin} follow={follow} onUserPan={() => setFollow(false)} bottomInset={editTrip ? Math.round(window.innerHeight * 0.58) : mode === 'home' ? 360 : 260} />

      <header className={`topbar${mode === 'returning' ? ' topbar--nav' : ''}`}>
        {mode === 'home' && <Brand />}
        {mode === 'recording' && recorder.recording && <RecordingPill startedAt={recorder.recording.startedAt} />}
        {mode === 'returning' && nav.route ? (
          <NavBanner route={nav.route} progress={nav.progress} error={nav.error} mapBearing={mapBearing} />
        ) : (
          <GpsBadge
            fix={activeFix}
            error={activeError}
            active={mode !== 'home' || preview.active}
            onTurnOn={mode === 'home' ? turnOnGps : undefined}
          />
        )}
      </header>

      {/* key: each screen starts with the panel fully open. */}
      <Dock
        key={mode}
        peek={PANEL_PEEK[mode]}
        fabs={
          mode !== 'home' && (
            <div className="fabs">
              <button
                className="fab glass"
                onClick={() => void toggleCompass()}
                aria-pressed={compassMode}
                aria-label={compassMode ? 'Compass mode on: map turns with you. Tap for north up' : 'Turn the map with you (compass mode)'}
                title={compassMode ? 'Map turns with you' : 'North up'}
              >
                <span className="fab__north" style={{ transform: `rotate(${-mapBearing}deg)` }}>
                  <Icon name="north" />
                </span>
              </button>
              <button
                className="fab glass"
                onClick={() => setFollow((f) => !f)}
                aria-pressed={follow}
                aria-label={follow ? 'Following your position' : 'Centre on my position'}
              >
                <Icon name="locate" />
              </button>
            </div>
          )
        }
      >
        {mode === 'home' && (
          <HomeScreen
            trips={trips}
            busy={busy}
            offlineIds={offlineIds}
            selectedId={selectedId}
            onSelect={(t) => setSelectedId(t.id)}
            onRecord={startLiveRecording}
            onDemo={startDemoRecording}
            onTakeBack={askTakeBack}
            onMore={openTripMenu}
            onBackup={openBackup}
            theme={theme}
            onAppearance={askAppearance}
          />
        )}
        {mode === 'recording' && recorder.recording && (
          <RecordingScreen
            recording={recorder.recording}
            error={recorder.error}
            isDemo={isDemo}
            backgroundCapable={isNativeApp()}
            suggestion={recorder.suggestion}
            onMarkStop={askStopName}
            onDismissSuggestion={recorder.dismissSuggestion}
            onModeChange={recorder.setMode}
            onFinish={askFinish}
          />
        )}
        {mode === 'returning' && nav.route && (
          <ReturnScreen
            route={nav.route}
            progress={nav.progress}
            startedAt={nav.startedAt}
            voiceOn={nav.voiceOn}
            vibrationOn={nav.vibrationOn}
            isDemo={isDemo}
            onToggleVoice={nav.toggleVoice}
            onToggleVibration={nav.toggleVibration}
            onEnd={endReturn}
          />
        )}
      </Dock>

      {editTrip && (
        <TripEditor
          trip={editTrip}
          onPreview={setEditPreview}
          onSave={(result) => saveTripEdit(editTrip, result)}
          onCancel={() => setEditTripId(null)}
        />
      )}
      {stopsListTrip && !stopEditor && (
        <StopsList
          tripName={stopsListTrip.name}
          stops={stopsListTrip.stops}
          onEdit={(stop) => setStopEditor({ kind: 'edit', tripId: stopsListTrip.id, stop })}
          onClose={() => setStopsListTripId(null)}
        />
      )}
      {stopEditor?.kind === 'new' && (
        <StopEditor
          title="Mark this stop"
          label={stopLabel(recorder.recording?.stops.length ?? 0)}
          message={stopEditor.message}
          initial={{}}
          onSave={saveNewStop}
          onCancel={() => setStopEditor(null)}
          onError={notify}
        />
      )}
      {stopEditor?.kind === 'edit' && (
        <StopEditor
          title="Edit stop"
          label={stopEditor.stop.label}
          initial={stopEditor.stop}
          saveLabel="Save"
          onSave={(details) => saveEditedStop(stopEditor.tripId, stopEditor.stop, details)}
          onCancel={() => setStopEditor(null)}
          onError={notify}
        />
      )}
      {dialog && <Dialog key={dialog.title} spec={dialog} onClose={closeDialog} />}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json,.gpx,application/gpx+xml"
        hidden
        onChange={(e) => {
          void onRestoreFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}

const COMPASS_KEY = 'trailback.compass';
const BATTERY_TIP_KEY = 'trailback.batteryTip';

/** Reads an on/off setting; off by default. */
function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === 'on';
  } catch {
    return false;
  }
}

function writeFlag(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    /* the setting just won't be remembered */
  }
}
