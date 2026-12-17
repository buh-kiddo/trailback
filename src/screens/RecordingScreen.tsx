import { Fragment } from 'react';
import { Icon } from '../components/Icon.tsx';
import { Stat } from '../components/Stat.tsx';
import { formatDistance, formatDuration } from '../domain/format.ts';
import { stopLabel, type Recording } from '../domain/recorder.ts';
import { useNow } from '../hooks/useNow.ts';
import type { DwellSuggestion } from '../domain/stopDetector.ts';
import type { LocationError } from '../services/location/LocationSource.ts';

/** Floating pill (top-left) showing that recording is live, with elapsed time. */
export function RecordingPill({ startedAt }: { startedAt: number }) {
  const now = useNow();
  return (
    <div className="rec-pill glass" role="timer" aria-label="Recording time">
      <span className="rec-pill__dot" aria-hidden="true" />
      {formatDuration(now - startedAt)}
      <small>REC</small>
    </div>
  );
}

interface RecordingScreenProps {
  recording: Recording;
  error: LocationError | null;
  isDemo: boolean;
  /** True in the Android app, where recording continues with the screen locked. */
  backgroundCapable: boolean;
  /** Set when the user has stayed in one place for a few minutes. */
  suggestion: DwellSuggestion | null;
  onMarkStop: () => void;
  onDismissSuggestion: () => void;
  onFinish: () => void;
}

export function RecordingScreen({ recording, error, isDemo, backgroundCapable, suggestion, onMarkStop, onDismissSuggestion, onFinish }: RecordingScreenProps) {
  const now = useNow();
  const { stops } = recording;

  return (
    <section className="sheet glass" aria-label="Recording">
      {error && <p className="alert">{error.message}</p>}

      {suggestion && (
        <div className="suggestion" role="status">
          <Icon name="pin" />
          <p>
            <strong>You’ve been here {suggestion.minutes} min.</strong> Mark it as stop {stopLabel(stops.length)}?
          </p>
          <div className="suggestion__actions">
            <button className="btn btn--sm" onClick={onDismissSuggestion}>
              Not now
            </button>
            <button className="btn btn--sm btn--record" onClick={onMarkStop}>
              Mark stop
            </button>
          </div>
        </div>
      )}

      <div className="stats">
        <Stat value={formatDistance(recording.distanceM)} label="Distance" />
        <Stat value={formatDuration(now - recording.startedAt)} label="Time" />
        <Stat value={String(stops.length)} label={stops.length === 1 ? 'Stop' : 'Stops'} />
      </div>

      {stops.length > 0 ? (
        <div className="timeline" aria-label="Stops so far">
          {stops.map((s) => (
            <Fragment key={s.id}>
              <div className="timeline__stop">
                <span className="timeline__dot">{s.label}</span>
                <span className="timeline__name">{s.name === s.label ? (s.label === 'A' ? 'Start' : 'Stop') : s.name}</span>
              </div>
              <span className="timeline__line" aria-hidden="true" />
            </Fragment>
          ))}
          <div className="timeline__stop timeline__next">
            <span className="timeline__dot">{stopLabel(stops.length)}</span>
            <span className="timeline__name">Next</span>
          </div>
        </div>
      ) : (
        <p className="note">Waiting for GPS. Your starting point will be saved as stop A.</p>
      )}

      <div className="row">
        <button className="btn" onClick={onMarkStop} disabled={recording.points.length === 0}>
          <Icon name="pin" /> Mark stop
        </button>
        <button className="btn btn--record" onClick={onFinish}>
          <Icon name="stop" /> Finish
        </button>
      </div>

      <p className="note">
        {isDemo
          ? 'Demo: replaying a walk through Nairobi CBD. Some stops are marked for you, and it pauses at one corner to show stop suggestions.'
          : backgroundCapable
            ? 'Recording continues with the screen locked. You’ll see a Trailback notification while it runs.'
            : 'Keep the screen on. Phones pause location for web apps when locked.'}
      </p>
    </section>
  );
}
