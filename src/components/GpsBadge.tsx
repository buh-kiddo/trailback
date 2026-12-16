import type { Fix } from '../domain/types.ts';
import type { LocationError } from '../services/location/LocationSource.ts';

interface GpsBadgeProps {
  fix: Fix | null;
  error: LocationError | null;
  active: boolean;
}

/** GPS quality chip: green ≤ 15 m, amber ≤ 40 m, red worse or failing. */
export function GpsBadge({ fix, error, active }: GpsBadgeProps) {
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
