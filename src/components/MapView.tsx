import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { LatLng } from '../domain/types.ts';

export interface MapPin {
  key: string;
  label: string;
  title: string;
  /** The trip's start (A) is drawn in green: it is where the way back ends. */
  variant?: 'stop' | 'destination';
  position: LatLng;
}

export interface MapViewProps {
  /** Recorded or previewed track. */
  track?: readonly LatLng[];
  /** Return route still ahead. */
  route?: readonly LatLng[];
  /** Part of the return route already covered. */
  walked?: readonly LatLng[];
  pins?: readonly MapPin[];
  me?: { position: LatLng; accuracy: number } | null;
  /** Keep the map centred on `me`. */
  follow: boolean;
  /** Called when the user drags the map, so the parent can switch following off. */
  onUserPan?: () => void;
  /** Whenever this value changes the map zooms to fit the track or route. */
  fitKey?: string;
  /** Extra space (px) to keep clear at the bottom when fitting, for the bottom sheet. */
  bottomInset?: number;
}

/**
 * Basemaps from CARTO, built on OpenStreetMap data: a clean light style by day
 * and a dark style at night, following the phone's appearance setting.
 */
const TILES = {
  light: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
  dark: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
};
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>';

const NAIROBI: L.LatLngTuple = [-1.2864, 36.8172];
const toTuple = (p: LatLng): L.LatLngTuple => [p.lat, p.lng];
const cssVar = (name: string, fallback: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

interface Layers {
  trackCasing: L.Polyline;
  track: L.Polyline;
  routeCasing: L.Polyline;
  route: L.Polyline;
  walked: L.Polyline;
  pins: L.LayerGroup;
  me: L.Marker;
  accuracy: L.Circle;
}

/**
 * Leaflet wrapped as a React component. Leaflet is imperative, so the map and
 * its layers are created once and updated from props in small effects, rather
 * than re-created on every render.
 */
export function MapView({ track, route, walked, pins, me, follow, onUserPan, fitKey, bottomInset = 0 }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<Layers | null>(null);
  const panHandler = useRef(onUserPan);
  panHandler.current = onUserPan;

  // Create the map once.
  useEffect(() => {
    if (!containerRef.current) return;
    const map = L.map(containerRef.current, { zoomControl: false, attributionControl: true }).setView(NAIROBI, 15);

    const scheme = window.matchMedia('(prefers-color-scheme: dark)');
    const tiles = L.tileLayer(scheme.matches ? TILES.dark : TILES.light, {
      maxZoom: 20,
      subdomains: 'abcd',
      attribution: ATTRIBUTION,
    }).addTo(map);
    const onSchemeChange = () => tiles.setUrl(scheme.matches ? TILES.dark : TILES.light);
    scheme.addEventListener('change', onSchemeChange);

    const red = cssVar('--record', '#f0443a');
    const blue = cssVar('--route', '#2f6bff');
    const casing = { color: '#ffffff', opacity: 0.95, lineCap: 'round' as const, lineJoin: 'round' as const };
    const line = { lineCap: 'round' as const, lineJoin: 'round' as const };

    const meIcon = L.divIcon({
      className: '',
      html: '<div class="me-marker"><span class="me-marker__pulse"></span><span class="me-marker__dot"></span></div>',
      iconSize: [44, 44],
      iconAnchor: [22, 22],
    });

    layersRef.current = {
      routeCasing: L.polyline([], { ...casing, weight: 12 }).addTo(map),
      route: L.polyline([], { ...line, color: blue, weight: 7 }).addTo(map),
      walked: L.polyline([], { ...line, color: '#9aa4b5', weight: 7, opacity: 0.95 }).addTo(map),
      trackCasing: L.polyline([], { ...casing, weight: 11 }).addTo(map),
      track: L.polyline([], { ...line, color: red, weight: 6 }).addTo(map),
      pins: L.layerGroup().addTo(map),
      accuracy: L.circle(NAIROBI, { radius: 0, color: blue, weight: 0, fillOpacity: 0.12 }),
      me: L.marker(NAIROBI, { icon: meIcon, keyboard: false, interactive: false, zIndexOffset: 1000 }),
    };
    map.on('dragstart', () => panHandler.current?.());
    mapRef.current = map;
    return () => {
      scheme.removeEventListener('change', onSchemeChange);
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const layers = layersRef.current;
    if (!layers) return;
    const latlngs = (track ?? []).map(toTuple);
    layers.track.setLatLngs(latlngs);
    layers.trackCasing.setLatLngs(latlngs);
  }, [track]);

  useEffect(() => {
    const layers = layersRef.current;
    if (!layers) return;
    const latlngs = (route ?? []).map(toTuple);
    layers.route.setLatLngs(latlngs);
    layers.routeCasing.setLatLngs(latlngs);
  }, [route]);

  useEffect(() => {
    layersRef.current?.walked.setLatLngs((walked ?? []).map(toTuple));
  }, [walked]);

  useEffect(() => {
    const group = layersRef.current?.pins;
    if (!group) return;
    group.clearLayers();
    for (const pin of pins ?? []) {
      const el = document.createElement('div');
      el.className = `map-pin${pin.variant === 'destination' ? ' map-pin--destination' : ''}`;
      el.textContent = pin.label; // textContent: user-entered names are never parsed as HTML
      L.marker(toTuple(pin.position), {
        icon: L.divIcon({ html: el, className: '', iconSize: [32, 32], iconAnchor: [16, 16] }),
        title: pin.title,
        keyboard: false,
      }).addTo(group);
    }
  }, [pins]);

  useEffect(() => {
    const map = mapRef.current;
    const layers = layersRef.current;
    if (!map || !layers) return;
    if (!me) {
      layers.me.remove();
      layers.accuracy.remove();
      return;
    }
    const at = toTuple(me.position);
    layers.accuracy.setLatLng(at).setRadius(me.accuracy).addTo(map);
    layers.me.setLatLng(at).addTo(map);
    if (follow) map.panTo(at, { animate: true });
  }, [me, follow]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fitKey) return;
    const points = route?.length ? route : track;
    if (points && points.length > 1) {
      map.fitBounds(L.latLngBounds(points.map(toTuple)), {
        paddingTopLeft: [40, 150], // clear of the top bar / navigation banner
        paddingBottomRight: [40, bottomInset + 40],
      });
    }
    // Only refit when the key changes, not on every new point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  return <div ref={containerRef} className="map" role="application" aria-label="Map" />;
}
