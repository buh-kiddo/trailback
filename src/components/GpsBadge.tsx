import { Icon } from './Icon.tsx';
import type { Fix } from '../domain/types.ts';
import type { LocationError } from '../services/location/LocationSource.ts';

interface GpsBadgeProps {
  fix: Fix | null;
  error: LocationError | null;
  active: boolean;
  /** When given and GPS is not running, the chip becomes a "Turn on GPS" button. */
  onTurnOn?: () => void;
}

/** GPS quality chip: green ≤ 15 m, amber ≤ 40 m, red worse or failing. */
export function GpsBadge({ fix, error, active, onTurnOn }: GpsBadgeProps) {
  if (!active && onTurnOn) {
    return (
      <button className="chip chip--button glass" onClick={onTurnOn}>
        <Icon name="locate" size={18} />
        {error ? 'GPS blocked · fix' : 'Turn on GPS'}
      </button>
    );
  }

  let tone = 'off';
  let text = 'GPS off';
  if (error) {
    tone = 'bad';
    text = error.kind === 'timeout' ? 'Searching…' : 'No GPS';
  } else if (active && !fix) {
    tone = 'wait';
    text = 'Searching…';
  } else if (active && fix) {
    tone = fix.accuracy <= 15 ? 'good' : fix.accuracy <= 40 ? 'fair' : 'bad';
    text = `GPS ±${Math.round(fix.accuracy)} m`;
  }
  return (
    <div className={`chip glass gps--${tone}`} role="status" aria-live="polite">
      <span className="chip__dot" aria-hidden="true" />
      {text}
    </div>
  );
}
