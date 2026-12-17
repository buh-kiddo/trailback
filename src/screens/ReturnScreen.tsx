import type { RerouteStatus } from '../hooks/useReturnNavigation.ts';
import { Icon, turnIconName, type IconName } from '../components/Icon.tsx';
import { Stat } from '../components/Stat.tsx';
import { StopThumb } from '../components/StopsList.tsx';
import { formatDistance, formatDuration } from '../domain/format.ts';
import { compassName } from '../domain/geo.ts';
import { lowerFirst, rejoinAdvice, type Progress } from '../domain/guidance.ts';
import { MODE_PROFILE } from '../domain/modes.ts';
import { arrivalClock, formatEta } from '../domain/eta.ts';
import { turnText, type ReturnRoute, type RouteStop } from '../domain/returnRoute.ts';
import type { LocationError } from '../services/location/LocationSource.ts';

interface BannerContent {
  tone: 'go' | 'off' | 'done' | 'wait';
  icon: IconName;
  /** Rotate the icon to this compass bearing (for the direction arrow). */
  rotate?: number;
  big: string;
  text: string;
  sub?: string;
}

/** What the off-route banner says about re-routing (Drive/Ride). */
const REROUTE_TEXT: Partial<Record<RerouteStatus, string>> = {
  searching: 'Finding a new route…',
  none: 'No route found from here: head back to the path',
  offline: 'No signal for a new route: head back to the path',
};

/** Chooses what the top instruction banner says, like a turn-by-turn navigation app. */
function bannerFor(route: ReturnRoute, progress: Progress | null, error: LocationError | null, rerouting: RerouteStatus = 'idle'): BannerContent {
  const home = route.destination.name;
  if (!progress) {
    return { tone: 'wait', icon: 'locate', big: 'Finding you…', text: error?.message ?? 'Waiting for the first GPS fix' };
  }
  if (progress.hasArrived) {
    return { tone: 'done', icon: 'check', big: route.direction === 'forward' ? "You've arrived" : "You're back", text: `at ${home}` };
  }
  if (progress.isOffRoute && progress.rejoin) {
    return {
      tone: 'off',
      icon: 'compass',
      rotate: progress.headingDeg,
      big: formatDistance(progress.rejoin.distanceM),
      text: 'to the path · you are off route',
      sub: REROUTE_TEXT[rerouting] ?? rejoinAdvice(progress.rejoin, progress.headingDeg),
    };
  }
  const turn = progress.nextTurn;
  const toTurn = turn ? turn.at - progress.alongM : Infinity;
  if (turn && toTurn <= MODE_PROFILE[route.mode].turnPreviewM) {
    return {
      tone: 'go',
      icon: turnIconName(turn.kind, turn.side),
      // At the corner (or just past it, before the turn is confirmed) say "Now", never a distance.
      big: toTurn <= MODE_PROFILE[route.mode].turnNowM ? 'Now' : formatDistance(toTurn),
      text: turn.instruction,
      sub: turn.street ? `onto ${turn.street}` : `Towards ${home}`,
    };
  }
  return {
    tone: 'go',
    icon: 'compass',
    rotate: progress.headingDeg,
    big: formatDistance(turn ? toTurn : progress.remainingM),
    text: progress.street ? `Continue on ${progress.street}` : `Continue ${compassName(progress.headingDeg)}`,
    sub: turn ? `Then ${lowerFirst(turnText(turn))}` : `Straight on to ${home}`,
  };
}

interface NavBannerProps {
  route: ReturnRoute;
  progress: Progress | null;
  error: LocationError | null;
  /** The map's rotation (degrees); the arrow is turned to match, so it agrees with the map. */
  mapBearing?: number;
  rerouting?: RerouteStatus;
  /** The phone's GPS accuracy (m); a note shows under the sign when it is weak for this mode. */
  gpsAccuracyM?: number | null;
}

/** Top-of-screen instruction card shown during the way back. */
export function NavBanner({ route, progress, error, mapBearing = 0, rerouting = 'idle', gpsAccuracyM }: NavBannerProps) {
  const b = bannerFor(route, progress, error, rerouting);
  const rotate = b.rotate === undefined ? undefined : b.rotate - mapBearing;
  const weak = gpsAccuracyM != null && gpsAccuracyM > MODE_PROFILE[route.mode].weakGpsM && !progress?.hasArrived;
  return (
    <>
    <div className={`banner banner--${b.tone}`} role="status" aria-live="polite">
      <div className="banner__icon" style={rotate === undefined ? undefined : { transform: `rotate(${rotate}deg)` }}>
        <Icon name={b.icon} size={34} />
      </div>
      <div>
        <strong className="banner__distance">{b.big}</strong>
        <span className="banner__text">{b.text}</span>
        {b.sub && <span className="banner__sub">{b.sub}</span>}
      </div>
    </div>
    {weak && (
      <p className="gps-warning" role="status">
        Weak GPS (±{Math.round(gpsAccuracyM)} m): directions may come late
      </p>
    )}
    </>
  );
}

interface ReturnScreenProps {
  route: ReturnRoute;
  progress: Progress | null;
  startedAt: number;
  voiceOn: boolean;
  vibrationOn: boolean;
  isDemo: boolean;
  onToggleVoice: () => void;
  onToggleVibration: () => void;
  onEnd: () => void;
}

export function ReturnScreen({ route, progress, startedAt, voiceOn, vibrationOn, isDemo, onToggleVoice, onToggleVibration, onEnd }: ReturnScreenProps) {
  const home = route.destination;

  if (progress?.hasArrived) {
    return (
      <section className="sheet glass" aria-label="Arrived">
        <div className="arrived">
          <div className="arrived__badge">
            <Icon name="check" size={34} />
          </div>
          <h2 className="sheet__title">
            {route.direction === 'forward' ? 'Arrived at' : 'Back at'} {home.name}
          </h2>
          <p className="sheet__lead">{route.direction === 'forward' ? 'You followed the whole trip.' : 'You retraced the whole trip.'}</p>
        </div>
        <div className="stats">
          <Stat value={formatDistance(route.totalM)} label="Distance" />
          <Stat value={formatDuration(Date.now() - startedAt)} label="Time" />
          <Stat value={String(route.stops.length + 1)} label="Stops passed" />
        </div>
        <button className="btn btn--route btn--hero" onClick={onEnd}>
          Done
        </button>
      </section>
    );
  }

  const along = progress?.alongM ?? 0;
  const remaining = progress?.remainingM ?? route.totalM;
  const pct = Math.min(100, Math.round((along / route.totalM) * 100));
  const nextStop = progress?.nextStop;

  return (
    <section className="sheet glass" aria-label="Way back">
      <div className="nav-summary">
        <div className="nav-summary__main">
          <strong>{formatDistance(remaining)}</strong>
          <span>
            to {home.label}
            {home.name !== home.label && ` · ${home.name}`}
          </span>
          <span className="nav-summary__eta" title={formatEta(remaining, route.speedMps)}>
            Arrive about {arrivalClock(remaining, route.speedMps)}
          </span>
        </div>
        <button
          className="icon-btn"
          onClick={onToggleVoice}
          aria-pressed={voiceOn}
          aria-label={voiceOn ? 'Mute voice guidance' : 'Turn on voice guidance'}
        >
          <Icon name={voiceOn ? 'volume' : 'mute'} />
        </button>
        <button
          className="icon-btn"
          onClick={onToggleVibration}
          aria-pressed={vibrationOn}
          aria-label={vibrationOn ? 'Turn off vibration on turns' : 'Vibrate on turns'}
          title="Vibrate on turns: left = 2 pulses, right = 3"
        >
          <Icon name={vibrationOn ? 'vibrate' : 'vibrateOff'} />
        </button>
        <button className="btn btn--danger btn--sm" onClick={onEnd}>
          <Icon name="close" size={18} /> End
        </button>
      </div>

      <div className="progress">
        <div className="progress__bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress back">
          <div className="progress__fill" style={{ width: `${pct}%` }} />
          {route.stops.map((s) => (
            <span
              key={`${s.label}-${s.at}`}
              className={`progress__stop${s.at <= along ? ' progress__stop--passed' : ''}`}
              style={{ left: `${(s.at / route.totalM) * 100}%` }}
              title={s.name}
            >
              {s.label}
            </span>
          ))}
          <span className="progress__stop progress__stop--end" style={{ left: '100%' }} title={home.name}>
            {home.label}
          </span>
        </div>
        <div className="progress__labels">
          <span>{pct}% done</span>
          <span>{nextStop ? `Next: ${nextStop.name} · ${formatDistance(nextStop.at - along)}` : `Next: ${home.name}`}</span>
        </div>
      </div>

      <NextStopCard stop={nextStop ?? home} isDestination={!nextStop} />

      {isDemo && (
        <p className="note">
          {route.direction === 'forward' ? 'Demo: simulating a walk along the trip from its start.' : route.byRoad ? 'Demo: simulating the way back by road.' : 'Demo: simulating the way back along the recorded path.'}
        </p>
      )}
    </section>
  );
}

/** The next place to look out for, with the photo and note saved when it was marked. */
function NextStopCard({ stop, isDestination }: { stop: RouteStop; isDestination: boolean }) {
  if (!stop.note && !stop.photoId) return null;
  return (
    <div className="next-stop">
      <StopThumb stop={stop} start={isDestination} size={64} />
      <div>
        <strong>
          {isDestination ? 'Destination' : 'Next stop'} {stop.label}
          {stop.name !== stop.label && ` · ${stop.name}`}
        </strong>
        {stop.note && <span>{stop.note}</span>}
      </div>
    </div>
  );
}
