import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { formatDistance } from '../domain/format.ts';
import { applyEdit, EDIT, findGpsNoise, type EditResult } from '../domain/tripEdit.ts';
import type { Trip } from '../domain/types.ts';

interface TripEditorProps {
  trip: Trip;
  /** Called as the edit changes, so the map can show the result (null when closed or invalid). */
  onPreview: (edited: Trip | null) => void;
  onSave: (result: EditResult) => void;
  onCancel: () => void;
}

/**
 * Tidies a saved trip: cut the start and end (where you forgot to stop
 * recording, or started too early), remove GPS spikes, and drop stops you
 * don't need. The map behind shows the result as you go: red is what's kept,
 * grey what's cut.
 */
export function TripEditor({ trip, onPreview, onSave, onCancel }: TripEditorProps) {
  const [trimStartM, setTrimStartM] = useState(0);
  const [trimEndM, setTrimEndM] = useState(0);
  const spikes = useMemo(() => findGpsNoise(trip.points), [trip.points]);
  const [removeSpikes, setRemoveSpikes] = useState(spikes.length > 0);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const titleId = useId();
  const previewRef = useRef(onPreview);
  previewRef.current = onPreview;
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  // Long trips move in bigger steps, so the sliders stay usable.
  const step = trip.distanceM > 20_000 ? 100 : trip.distanceM > 3_000 ? 25 : 5;
  const room = Math.max(0, trip.distanceM - EDIT.minKeptM);

  const result = useMemo(() => {
    try {
      return applyEdit(trip, { trimStartM, trimEndM, removeSpikes, removedStopIds: [...removed] });
    } catch {
      return null;
    }
  }, [trip, trimStartM, trimEndM, removeSpikes, removed]);

  useEffect(() => previewRef.current(result?.trip ?? null), [result]);
  useEffect(() => () => previewRef.current(null), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancelRef.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const changed = trimStartM > 0 || trimEndM > 0 || (removeSpikes && spikes.length > 0) || removed.size > 0;

  const toggleStop = (id: string) =>
    setRemoved((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (result && changed) onSave(result);
  };

  return (
    <div className="dialog-backdrop dialog-backdrop--clear" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <form className="dialog trip-editor" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={onSubmit}>
        <h2 id={titleId}>Edit “{trip.name}”</h2>

        <label className="field range-field">
          <span>
            Cut from the start <strong>{formatDistance(trimStartM)}</strong>
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, room - trimEndM)}
            step={step}
            value={trimStartM}
            onChange={(e) => setTrimStartM(Number(e.target.value))}
          />
        </label>
        <label className="field range-field">
          <span>
            Cut from the end <strong>{formatDistance(trimEndM)}</strong>
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, room - trimStartM)}
            step={step}
            value={trimEndM}
            onChange={(e) => setTrimEndM(Number(e.target.value))}
          />
        </label>

        {spikes.length > 0 ? (
          <label className="check-row">
            <input type="checkbox" checked={removeSpikes} onChange={(e) => setRemoveSpikes(e.target.checked)} />
            Remove {spikes.length} GPS {spikes.length === 1 ? 'glitch' : 'glitches'} (jumps, and zig-zags while standing still)
          </label>
        ) : (
          <p className="trip-editor__hint">No GPS glitches found.</p>
        )}

        <fieldset className="trip-editor__stops">
          <legend>Stops to keep</legend>
          {trip.stops.map((s) => (
            <label key={s.id} className="check-row">
              <input type="checkbox" checked={!removed.has(s.id)} onChange={() => toggleStop(s.id)} />
              <span className="mini-stop">{s.label}</span>
              {s.name}
            </label>
          ))}
          <p className="trip-editor__hint">If the start or end has no stop left, one is added. Stops are re-lettered in order.</p>
        </fieldset>

        <p className="trip-editor__summary" role="status">
          {result
            ? `${formatDistance(trip.distanceM)} → ${formatDistance(result.trip.distanceM)} · ${result.trip.stops.length} stops`
            : 'Too little of the trip would be left.'}
          {result?.pathChanged && trip.matched ? ' · will be snapped to roads again' : ''}
        </p>

        <div className="dialog__actions">
          <button type="button" className="btn btn--plain" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={!result || !changed}>
            Save changes
          </button>
        </div>
      </form>
    </div>
  );
}
