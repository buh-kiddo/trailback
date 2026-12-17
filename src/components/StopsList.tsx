import { useEffect, useId, useRef } from 'react';
import type { Stop } from '../domain/types.ts';
import { usePhotoUrl } from '../hooks/usePhotoUrl.ts';
import { Icon } from './Icon.tsx';

interface StopsListProps {
  tripName: string;
  stops: readonly Stop[];
  onEdit: (stop: Stop) => void;
  onClose: () => void;
}

/** The stops of a saved trip with their notes and photos; tap one to edit it. */
export function StopsList({ tripName, stops, onEdit, onClose }: StopsListProps) {
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="dialog-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>Stops on “{tripName}”</h2>
        <p>Add a note or photo to any stop, so you recognise it on the way back.</p>
        <ul className="stops-list">
          {stops.map((stop, i) => (
            <li key={stop.id}>
              <button className="stops-list__item" onClick={() => onEdit(stop)} aria-label={`Edit stop ${stop.label}: ${stop.name}`}>
                <StopThumb stop={stop} start={i === 0} />
                <span className="stops-list__text">
                  <strong>{stop.name === stop.label ? `Stop ${stop.label}` : stop.name}</strong>
                  <span>{stop.note ?? (i === 0 ? 'Start · tap to add a note or photo' : 'Tap to add a note or photo')}</span>
                </span>
                <Icon name="chevronRight" size={20} />
              </button>
            </li>
          ))}
        </ul>
        <div className="dialog__actions">
          <button className="btn btn--primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

/** A stop's photo as a small square, or its letter if it has none. */
export function StopThumb({ stop, start = false, size = 52 }: { stop: Pick<Stop, 'label' | 'photoId'>; start?: boolean; size?: number }) {
  const url = usePhotoUrl(stop.photoId);
  return url ? (
    <img className="stop-thumb" src={url} alt="" width={size} height={size} />
  ) : (
    <span className={`stop-thumb stop-thumb--letter${start ? ' stop-thumb--start' : ''}`} style={{ width: size, height: size }} aria-hidden="true">
      {stop.label}
    </span>
  );
}
