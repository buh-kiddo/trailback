import { useMemo } from 'react';
import type { LatLng } from '../domain/types.ts';

interface RouteThumbnailProps {
  points: readonly LatLng[];
  size?: number;
}

const MAX_POINTS = 80;
const PAD = 7;

/**
 * A small drawing of a trip's shape for the trips list. It is not a map: the
 * track is scaled to fit the box, keeping its proportions, with the start
 * (green) and the end (red) marked.
 */
export function RouteThumbnail({ points, size = 56 }: RouteThumbnailProps) {
  const geometry = useMemo(() => {
    if (points.length < 2) return null;
    const step = Math.max(1, Math.ceil(points.length / MAX_POINTS));
    const sampled = points.filter((_, i) => i % step === 0 || i === points.length - 1);
    // Longitude degrees shrink towards the poles; scale x so shapes are not stretched.
    const kx = Math.cos(((sampled[0]?.lat ?? 0) * Math.PI) / 180);
    const xs = sampled.map((p) => p.lng * kx);
    const ys = sampled.map((p) => p.lat);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) || 1;
    const inner = size - PAD * 2;
    const offX = (inner - ((Math.max(...xs) - minX) / span) * inner) / 2;
    const offY = (inner - ((Math.max(...ys) - minY) / span) * inner) / 2;
    const coords = sampled.map((_, i) => [
      PAD + offX + ((xs[i]! - minX) / span) * inner,
      size - PAD - offY - ((ys[i]! - minY) / span) * inner,
    ]);
    return { d: coords.map(([x, y]) => `${x!.toFixed(1)},${y!.toFixed(1)}`).join(' '), start: coords[0]!, end: coords[coords.length - 1]! };
  }, [points, size]);

  return (
    <svg className="thumb" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      {geometry && (
        <>
          <polyline points={geometry.d} fill="none" stroke="var(--route)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx={geometry.start[0]} cy={geometry.start[1]} r="3.6" fill="var(--good)" stroke="var(--surface-solid)" strokeWidth="1.5" />
          <circle cx={geometry.end[0]} cy={geometry.end[1]} r="3.6" fill="var(--record)" stroke="var(--surface-solid)" strokeWidth="1.5" />
        </>
      )}
    </svg>
  );
}
