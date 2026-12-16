import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapView, type MapPin } from './components/MapView.tsx';
import { Dialog, type DialogSpec } from './components/Dialog.tsx';
import { GpsBadge } from './components/GpsBadge.tsx';
import { Brand } from './components/Brand.tsx';
import { Icon } from './components/Icon.tsx';
import { HomeScreen } from './screens/HomeScreen.tsx';
import { RecordingPill, RecordingScreen } from './screens/RecordingScreen.tsx';
import { NavBanner, ReturnScreen } from './screens/ReturnScreen.tsx';
import { useRecording } from './hooks/useRecording.ts';
import { useReturnNavigation } from './hooks/useReturnNavigation.ts';
import { useLocationPreview } from './hooks/useLocationPreview.ts';
import { buildReturnRoute } from './domain/returnRoute.ts';
import { resample } from './domain/route.ts';
import { jitter, sampleTrack } from './domain/sampleRoute.ts';
import { tripToGpx } from './domain/gpx.ts';
import { formatDistance } from './domain/format.ts';
import type { LatLng, Stop, Trip } from './domain/types.ts';
import { browserLocationSource } from './services/location/browserLocationSource.ts';
import { createSimulatedLocationSource } from './services/location/simulatedLocationSource.ts';
import { locationHelp } from './services/location/locationHelp.ts';
import type { LocationError } from './services/location/LocationSource.ts';
import { createTripRepository, type KeyValueStore } from './services/storage/tripRepository.ts';
import { downloadText, safeFileName } from './services/device.ts';

type Mode = 'home' | 'recording' | 'returning';

export function App() {
  const repo = useMemo(() => createTripRepository(browserStorage()), []);
  const [trips, setTrips] = useState<Trip[]>(() => repo.list());
  const [selectedId, setSelectedId] = useState<string | null>(() => repo.list()[0]?.id ?? null);
  const [mode, setMode] = useState<Mode>('home');
  const [isDemo, setIsDemo] = useState(false);
  const [follow, setFollow] = useState(true);
  const [dialog, setDialog] = useState<DialogSpec | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [returnTrip, setReturnTrip] = useState<Trip | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const recorder = useRecording(repo);
  const nav = useReturnNavigation();
  const preview = useLocationPreview(browserLocationSource);

  const closeDialog = useCallback(() => setDialog(null), []);
  const notify = useCallback((message: string) => setToast(message), []);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  const refreshTrips = useCallback(() => setTrips(repo.list()), [repo]);

  /** Explains how to switch location on, for errors the user has to fix themselves. */
  const showLocationHelp = useCallback((error: LocationError) => {
    if (error.kind === 'timeout') return;
    const help = locationHelp(error);
    setDialog({ title: help.title, message: help.message, actions: [{ label: 'OK', tone: 'primary' }] });
  }, []);

  const turnOnGps = () => {
    setFollow(true);
    preview.start(showLocationHelp);
  };

  // A blocked permission while recording or navigating gets the same help.
  const liveError = recorder.error ?? nav.error;
  useEffect(() => {
    if (liveError) showLocationHelp(liveError);
  }, [liveError, showLocationHelp]);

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
    },
    [guarded, recorder, refreshTrips, notify],
  );

  const startLiveRecording = () => {
    preview.stop();
    setIsDemo(false);
    setFollow(true);
    setMode('recording');
    recorder.start(browserLocationSource);
  };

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
    const next = recorder.recording?.stops.length ?? 0;
    const label = String.fromCharCode(65 + (next % 26));
    setDialog({
      title: `Mark stop ${label}`,
      message: 'Name it so you recognise it on the way back.',
      input: { label: 'Stop name', initialValue: label },
      actions: [
        { label: 'Cancel' },
        { label: 'Save stop', tone: 'primary', onSelect: (name) => recorder.addStop(name) && notify(`Stop ${label} saved`) },
      ],
    });
  };

  const askFinish = () => {
    if ((recorder.recording?.points.length ?? 0) < 2) {
      setDialog({
        title: 'Nothing recorded yet',
        message: 'There are no usable GPS points yet. Keep going, or discard this recording?',
        actions: [
          { label: 'Discard', tone: 'danger', onSelect: () => { recorder.discard(); setMode('home'); } },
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

  const startReturn = (trip: Trip, simulate: boolean) => {
    guarded(() => {
      const source = simulate
        ? createSimulatedLocationSource(jitter(resample(buildReturnRoute(trip).path, 6)))
        : browserLocationSource;
      preview.stop();
      nav.start(trip, source);
      setReturnTrip(trip);
      setIsDemo(simulate);
      setFollow(true);
      setMode('returning');
    });
  };

  const askTakeBack = (trip: Trip) => {
    setSelectedId(trip.id);
    const from = trip.stops[trip.stops.length - 1]?.name ?? 'the end';
    const to = trip.stops[0]?.name ?? 'the start';
    setDialog({
      title: 'Take me back',
      message: `Retrace “${trip.name}” from ${from} to ${to}, the way you came (${formatDistance(trip.distanceM)}).`,
      actions: [
        { label: 'Cancel' },
        { label: 'Simulate', onSelect: () => startReturn(trip, true) },
        { label: 'Start', tone: 'primary', onSelect: () => startReturn(trip, false) },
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
    setDialog({
      title: trip.name,
      message: `${formatDistance(trip.distanceM)} · ${trip.stops.length} stops · recorded ${new Date(trip.startedAt).toLocaleString()}`,
      actions: [
        { label: 'Delete', tone: 'danger', onSelect: () => confirmDelete(trip) },
        { label: 'Export GPX', onSelect: () => downloadText(`${safeFileName(trip.name)}.gpx`, tripToGpx(trip), 'application/gpx+xml') },
        { label: 'Rename', tone: 'primary', onSelect: () => askRename(trip) },
      ],
    });
  };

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
          onSelect: () => guarded(() => { repo.remove(trip.id); refreshTrips(); setSelectedId(null); }),
        },
      ],
    });

  const openBackup = () =>
    setDialog({
      title: 'Backup / restore',
      message: 'Trips are stored on this phone only. Save a backup file to keep them safe or move them to another phone.',
      actions: [
        { label: 'Close' },
        { label: 'Restore', onSelect: () => fileInputRef.current?.click() },
        {
          label: 'Save backup',
          tone: 'primary',
          onSelect: () => downloadText('trailback-backup.json', JSON.stringify(repo.list(), null, 1), 'application/json'),
        },
      ],
    });

  const onRestoreFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const added = repo.importTrips(JSON.parse(await file.text()));
      refreshTrips();
      notify(added ? `Restored ${added} trip${added === 1 ? '' : 's'}` : 'No new trips in that file');
    } catch {
      notify('That file is not a Trailback backup');
    }
  };

  /* ---------- map data ---------- */

  const selectedTrip = trips.find((t) => t.id === selectedId) ?? null;
  const pinsFor = (stops: readonly Stop[]): MapPin[] =>
    stops.map((s, i) => ({ key: s.id, label: s.label, title: s.name, position: s, variant: i === 0 ? 'destination' : 'stop' }));

  const map = useMemo(() => {
    if (mode === 'recording' && recorder.recording) {
      return { track: recorder.recording.points, pins: pinsFor(recorder.recording.stops), fitKey: undefined };
    }
    if (mode === 'returning' && nav.route && returnTrip) {
      const p = nav.progress;
      const walked: LatLng[] = p ? [...nav.route.path.slice(0, p.segmentIndex + 1), p.snapped] : [];
      return { route: nav.route.path, walked, pins: pinsFor(returnTrip.stops), fitKey: `return-${returnTrip.id}` };
    }
    if (selectedTrip) return { track: selectedTrip.points, pins: pinsFor(selectedTrip.stops), fitKey: `trip-${selectedTrip.id}` };
    return { fitKey: undefined };
  }, [mode, recorder.recording, nav.route, nav.progress, returnTrip, selectedTrip]);

  const activeFix =
    mode === 'recording' ? recorder.lastFix : mode === 'returning' ? nav.lastFix : preview.active ? preview.fix : null;
  const activeError = mode === 'recording' ? recorder.error : mode === 'returning' ? nav.error : preview.error;
  const me = useMemo(
    () => (activeFix ? { position: { lat: activeFix.lat, lng: activeFix.lng }, accuracy: activeFix.accuracy } : null),
    [activeFix],
  );

  return (
    <div className="app">
      <MapView {...map} me={me} follow={follow} onUserPan={() => setFollow(false)} bottomInset={mode === 'home' ? 360 : 260} />

      <header className={`topbar${mode === 'returning' ? ' topbar--nav' : ''}`}>
        {mode === 'home' && <Brand />}
        {mode === 'recording' && recorder.recording && <RecordingPill startedAt={recorder.recording.startedAt} />}
        {mode === 'returning' && nav.route ? (
          <NavBanner route={nav.route} progress={nav.progress} error={nav.error} />
        ) : (
          <GpsBadge
            fix={activeFix}
            error={activeError}
            active={mode !== 'home' || preview.active}
            onTurnOn={mode === 'home' ? turnOnGps : undefined}
          />
        )}
      </header>

      <div className="dock">
        {mode !== 'home' && (
          <div className="fabs">
            <button
              className="fab glass"
              onClick={() => setFollow((f) => !f)}
              aria-pressed={follow}
              aria-label={follow ? 'Following your position' : 'Centre on my position'}
            >
              <Icon name="locate" />
            </button>
          </div>
        )}

        {mode === 'home' && (
          <HomeScreen
            trips={trips}
            selectedId={selectedId}
            onSelect={(t) => setSelectedId(t.id)}
            onRecord={startLiveRecording}
            onDemo={startDemoRecording}
            onTakeBack={askTakeBack}
            onMore={openTripMenu}
            onBackup={openBackup}
          />
        )}
        {mode === 'recording' && recorder.recording && (
          <RecordingScreen
            recording={recorder.recording}
            error={recorder.error}
            isDemo={isDemo}
            onMarkStop={askStopName}
            onFinish={askFinish}
          />
        )}
        {mode === 'returning' && nav.route && (
          <ReturnScreen
            route={nav.route}
            progress={nav.progress}
            startedAt={nav.startedAt}
            voiceOn={nav.voiceOn}
            isDemo={isDemo}
            onToggleVoice={nav.toggleVoice}
            onEnd={endReturn}
          />
        )}
      </div>

      {dialog && <Dialog key={dialog.title} spec={dialog} onClose={closeDialog} />}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          void onRestoreFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}

/** localStorage when available; an in-memory fallback (e.g. private browsing) otherwise. */
function browserStorage(): KeyValueStore {
  try {
    const probe = '__trailback_probe__';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    const memory = new Map<string, string>();
    return {
      getItem: (k) => memory.get(k) ?? null,
      setItem: (k, v) => void memory.set(k, v),
      removeItem: (k) => void memory.delete(k),
    };
  }
}
