import { Icon } from '../components/Icon.tsx';
import { RouteThumbnail } from '../components/RouteThumbnail.tsx';
import { formatDay, formatDistance } from '../domain/format.ts';
import { tripPath, type Trip } from '../domain/types.ts';
import { findRecordingGaps } from '../domain/gaps.ts';
import { usesWayBack } from '../domain/returnRoute.ts';

interface HomeScreenProps {
  trips: readonly Trip[];
  /** Work in progress per trip id, e.g. "Saving map… 40%". */
  busy: Readonly<Record<string, string>>;
  /** Trip ids whose map is saved for offline use. */
  offlineIds: ReadonlySet<string>;
  selectedId: string | null;
  onSelect: (trip: Trip) => void;
  onRecord: () => void;
  onDemo: () => void;
  onTakeBack: (trip: Trip) => void;
  onMore: (trip: Trip) => void;
  onBackup: () => void;
  /** Light or dark, shown on the Appearance button. */
  theme: 'light' | 'dark';
  onAppearance: () => void;
}

const MAX_STOP_BADGES = 6;

export function HomeScreen({ trips, busy, offlineIds, selectedId, onSelect, onRecord, onDemo, onTakeBack, onMore, onBackup, theme, onAppearance }: HomeScreenProps) {
  return (
    <section className="sheet glass" aria-label="Trips">
      <div>
        <h2 className="sheet__title">Going somewhere?</h2>
        <p className="sheet__lead">Record the way there. Trailback leads you back the same way.</p>
      </div>

      <button className="btn btn--record btn--hero" onClick={onRecord}>
        <Icon name="record" /> Start recording
      </button>

      <div className="tools">
        <button className="tool" onClick={onDemo}>
          <Icon name="play" size={20} />
          Try the demo
        </button>
        <button className="tool" onClick={onBackup}>
          <Icon name="download" size={20} />
          Backup & import
        </button>
        <button className="tool" onClick={onAppearance}>
          <Icon name={theme === 'dark' ? 'moon' : 'sun'} size={20} />
          Appearance
        </button>
      </div>

      <div className="section-head">
        <h3>Saved trips</h3>
        {trips.length > 0 && <span className="count">{trips.length}</span>}
      </div>

      {trips.length === 0 ? (
        <div className="empty">
          <Icon name="flag" size={26} />
          Your trips will appear here.
          <br />
          Record one, or try the demo to see the way back in action.
        </div>
      ) : (
        <ul className="trips">
          {trips.map((trip) => (
            <li key={trip.id} className={`trip${trip.id === selectedId ? ' trip--selected' : ''}`}>
              <div className="trip__top">
                <button className="trip__main" onClick={() => onSelect(trip)} aria-pressed={trip.id === selectedId}>
                  <RouteThumbnail points={tripPath(trip)} size={64} />
                  <span className="trip__text">
                    <strong>{trip.name}</strong>
                    <span className="trip__meta">
                      {formatDistance(trip.distanceM)}, {trip.stops.length} stops, {formatDay(trip.receivedAt ?? trip.startedAt)}
                    </span>
                    <TripTags trip={trip} busy={busy[trip.id]} offline={offlineIds.has(trip.id)} />
                  </span>
                </button>
                <button className="icon-btn" onClick={() => onMore(trip)} aria-label={`More options for ${trip.name}`}>
                  <Icon name="more" />
                </button>
              </div>
              <div className="trip__bottom">
                <span className="trip__stops" aria-label={`Stops ${trip.stops.map((s) => s.label).join(', ')}`}>
                  {trip.stops.slice(0, MAX_STOP_BADGES).map((s, i) => (
                    <span key={s.id} className={`mini-stop${i === 0 ? ' mini-stop--start' : ''}`} title={s.name}>
                      {s.label}
                    </span>
                  ))}
                  {trip.stops.length > MAX_STOP_BADGES && <span className="trip__meta">+{trip.stops.length - MAX_STOP_BADGES}</span>}
                </span>
                {/* Someone else's trip is followed from its start; your own is retraced back. */}
                <button className="btn btn--route btn--sm" onClick={() => onTakeBack(trip)}>
                  {trip.receivedAt ? (
                    <>
                      <Icon name="play" size={18} /> Follow trip
                    </>
                  ) : (
                    <>
                      <Icon name="back" size={18} /> Take me back
                    </>
                  )}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TripTags({ trip, busy, offline }: { trip: Trip; busy?: string; offline: boolean }) {
  const snapped = Boolean(trip.matched && !trip.useRawPath);
  const shared = Boolean(trip.receivedAt);
  const byRoad = usesWayBack(trip);
  // GPS lost while recording (e.g. the website with the screen off). Received trips have no times to tell.
  const lostM = shared ? 0 : findRecordingGaps(trip.points).reduce((m, g) => m + g.lengthM, 0);
  const filled = Boolean(trip.matched?.filledGaps) && !trip.useRawPath;
  if (!busy && !snapped && !offline && !shared && !byRoad && !lostM) return null;
  return (
    <span className="tags">
      {shared && <span className="tag tag--shared">Shared with you</span>}
      {lostM > 0 && (
        <span className={`tag ${filled ? 'tag--good' : 'tag--warn'}`} title="GPS stopped recording for part of the trip">
          {filled ? `GPS gaps filled by road` : `GPS lost for ${formatDistance(lostM)}`}
        </span>
      )}
      {byRoad && (
        <span className="tag tag--good">
          <Icon name="route" size={12} /> Way back by road
        </span>
      )}
      {busy && <span className="tag tag--busy">{busy}</span>}
      {snapped && (
        <span className="tag tag--good">
          <Icon name="check" size={12} /> On roads
        </span>
      )}
      {offline && (
        <span className="tag tag--good">
          <Icon name="download" size={12} /> Offline map
        </span>
      )}
    </span>
  );
}
