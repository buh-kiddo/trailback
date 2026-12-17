import { useEffect, useRef } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { LatLng } from '../domain/types.ts';
import { MapEngine, type EnginePin } from './mapEngine.ts';

export type MapPin = EnginePin;

export interface MapViewProps {
  /** Recorded or previewed track. */
  track?: readonly LatLng[];
  /** Return route still ahead. */
  route?: readonly LatLng[];
  /** Part of the return route already covered. */
  walked?: readonly LatLng[];
  pins?: readonly MapPin[];
  me?: { position: LatLng; accuracy: number; heading?: number } | null;
  /** Map rotation in degrees; 0 keeps north up. */
  bearing?: number;
  /** Dashed line from the user back to the path, when off route. */
  rejoin?: { from: LatLng; to: LatLng } | null;
  /** Keep the map centred on `me`. */
  follow: boolean;
  /** Called when the user drags the map, so the parent can switch following off. */
  onUserPan?: () => void;
  /** Whenever this value changes the map zooms to fit the track or route. */
  fitKey?: string;
  /** Space (px) to keep clear at the bottom when fitting, for the bottom sheet. */
  bottomInset?: number;
}

const cssVar = (name: string, fallback: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/** React wrapper around MapEngine: creates it once, then passes prop changes through. */
export function MapView({ track, route, walked, pins, me, bearing = 0, rejoin, follow, onUserPan, fitKey, bottomInset = 0 }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<MapEngine | null>(null);
  const panHandler = useRef(onUserPan);
  panHandler.current = onUserPan;

  useEffect(() => {
    if (!containerRef.current) return;
    const engine = new MapEngine(
      containerRef.current,
      { record: cssVar('--record', '#d63027'), route: cssVar('--route', '#6a4bf5'), walked: '#9aa4b5', rejoin: cssVar('--record', '#d63027') },
      () => panHandler.current?.(),
    );
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => engineRef.current?.setTrack(track ?? []), [track]);
  useEffect(() => engineRef.current?.setRoute(route ?? []), [route]);
  useEffect(() => engineRef.current?.setWalked(walked ?? []), [walked]);
  useEffect(() => engineRef.current?.setPins(pins ?? []), [pins]);
  useEffect(() => engineRef.current?.setMe(me ?? null, follow), [me, follow]);
  useEffect(() => engineRef.current?.setBearing(bearing), [bearing]);
  useEffect(() => engineRef.current?.setRejoin(rejoin ?? null), [rejoin]);

  useEffect(() => {
    if (!fitKey) return;
    // The route and the grey line with it (the part already travelled, or the other way-back option).
    const points = route?.length ? [...route, ...(walked ?? [])] : track;
    if (points) engineRef.current?.fitTo(points, { top: 150, bottom: bottomInset + 40, left: 40, right: 40 });
    // Only refit when the key changes, not on every new point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  return <div ref={containerRef} className="map" role="application" aria-label="Map" />;
}
