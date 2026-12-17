import { Icon } from '../components/Icon.tsx';
import { RouteThumbnail } from '../components/RouteThumbnail.tsx';
import { formatDistance } from '../domain/format.ts';
import { tripPath, type Trip } from '../domain/types.ts';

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

      <div className="chips">
        <button className="btn btn--pill" onClick={onDemo}>
          <Icon name="play" size={18} /> Try the demo
        </button>
        <button className="btn btn--pill" onClick={onBackup}>
          <Icon name="download" size={18} /> Backup
        </button>
        <button className="btn btn--pill" onClick={onAppearance} aria-label="Appearance: light or dark">
          <Icon name={theme === 'dark' ? 'moon' : 'sun'} size={18} /> Appearance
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
                  <RouteThumbnail points={tripPath(trip)} />
                  <span className="trip__text">
                    <strong>{trip.name}</strong>
                    <span className="trip__meta">
                      {formatDistance(trip.distanceM)} · {trip.stops.length} stops ·{' '}
                      {new Date(trip.startedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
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
  if (!busy && !snapped && !offline && !shared) return null;
  return (
    <span className="tags">
      {shared && <span className="tag tag--shared">Shared with you</span>}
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
