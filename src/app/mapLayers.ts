import type { MapPin } from '../components/MapView.tsx';
import type { Stop } from '../domain/types.ts';

/** Map pins; the stop you are heading for is green (A on the way back, the last stop when following forward). */
export function pinsFor(stops: readonly Stop[], destination: 'first' | 'last' = 'first'): MapPin[] {
  const target = destination === 'first' ? 0 : stops.length - 1;
  return stops.map((s, i) => ({ key: s.id, label: s.label, title: s.name, position: s, variant: i === target ? 'destination' : 'stop' }));
}
