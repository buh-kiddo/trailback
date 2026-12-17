import { addProtocol, LngLatBounds, Map as MapLibreMap, Marker, type GeoJSONSource, type StyleSpecification } from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString, Polygon } from 'geojson';
import type { LatLng } from '../domain/types.ts';
import { loadStyle, mapProtocol, PROTOCOL, type MapScheme } from '../services/maps/mapCache.ts';

/**
 * The map, without React. MapLibre draws OpenFreeMap vector tiles; this class
 * adds Trailback's own layers (track, route, walked part, accuracy circle) and
 * HTML markers (stops, "you are here"), and keeps them across light/dark style
 * switches. MapView.tsx feeds it props.
 */

export interface MapColors {
  record: string;
  route: string;
  walked: string;
  rejoin: string;
}

export interface EnginePin {
  key: string;
  label: string;
  title: string;
  variant?: 'stop' | 'destination';
  position: LatLng;
}

export interface Padding {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const NAIROBI: [number, number] = [36.8172, -1.2864];
const OPENFREEMAP_CREDIT = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>';

/** Plain background shown until the real style has loaded (or if it never can). */
const BLANK_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e7ebf0' } }],
};

const SOURCES = ['tb-accuracy', 'tb-route', 'tb-walked', 'tb-track', 'tb-rejoin'] as const;
type SourceId = (typeof SOURCES)[number];

let protocolRegistered = false;

export class MapEngine {
  private readonly map: MapLibreMap;
  private readonly scheme = window.matchMedia('(prefers-color-scheme: dark)');
  private readonly data: Record<SourceId, Feature | FeatureCollection> = {
    'tb-accuracy': empty(),
    'tb-route': empty(),
    'tb-walked': empty(),
    'tb-track': empty(),
    'tb-rejoin': empty(),
  };
  private pinMarkers: Marker[] = [];
  private meMarker: Marker | null = null;
  private me: LatLng | null = null;
  private follow = true;
  /** Map rotation in degrees (0 = north up). */
  private bearing = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    private readonly colors: MapColors,
    onUserPan: () => void,
  ) {
    if (!protocolRegistered) {
      addProtocol(PROTOCOL, mapProtocol);
      protocolRegistered = true;
    }
    this.map = new MapLibreMap({
      container,
      style: BLANK_STYLE,
      center: NAIROBI,
      zoom: 14,
      maxZoom: 19,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: { compact: true, customAttribution: OPENFREEMAP_CREDIT },
    });
    this.map.touchZoomRotate.disableRotation();
    this.map.on('style.load', () => this.addOverlays());
    // Only real gestures (not our own easeTo/fitBounds) switch "follow me" off.
    this.map.on('dragstart', (e) => {
      if (e.originalEvent) onUserPan();
    });
    this.scheme.addEventListener('change', this.applyScheme);
    this.applyScheme();
  }

  /** Loads the light or dark style to match the phone's appearance setting. */
  private readonly applyScheme = () => {
    const scheme: MapScheme = this.scheme.matches ? 'dark' : 'light';
    loadStyle(scheme)
      .then((style) => {
        // diff:false forces a full reload, so 'style.load' fires and our layers are re-added.
        if (!this.disposed) this.map.setStyle(style, { diff: false });
      })
      .catch(() => {
        /* offline with nothing cached: the plain background and our lines still show */
      });
  };

  private addOverlays() {
    if (this.map.getSource('tb-track')) return;
    for (const id of SOURCES) this.map.addSource(id, { type: 'geojson', data: this.data[id] });
    const line = { 'line-cap': 'round', 'line-join': 'round' } as const;
    this.map.addLayer({ id: 'tb-accuracy', type: 'fill', source: 'tb-accuracy', paint: { 'fill-color': this.colors.route, 'fill-opacity': 0.12 } });
    this.map.addLayer({ id: 'tb-route-casing', type: 'line', source: 'tb-route', layout: line, paint: { 'line-color': '#ffffff', 'line-width': 12 } });
    this.map.addLayer({ id: 'tb-route', type: 'line', source: 'tb-route', layout: line, paint: { 'line-color': this.colors.route, 'line-width': 7 } });
    this.map.addLayer({ id: 'tb-walked', type: 'line', source: 'tb-walked', layout: line, paint: { 'line-color': this.colors.walked, 'line-width': 7 } });
    this.map.addLayer({ id: 'tb-track-casing', type: 'line', source: 'tb-track', layout: line, paint: { 'line-color': '#ffffff', 'line-width': 11 } });
    this.map.addLayer({ id: 'tb-track', type: 'line', source: 'tb-track', layout: line, paint: { 'line-color': this.colors.record, 'line-width': 6 } });
    // Dashed line from an off-route user to the point where they should rejoin the path.
    this.map.addLayer({
      id: 'tb-rejoin',
      type: 'line',
      source: 'tb-rejoin',
      layout: line,
      paint: { 'line-color': this.colors.rejoin, 'line-width': 4, 'line-dasharray': [0.5, 2] },
    });
  }

  private setSource(id: SourceId, value: Feature | FeatureCollection) {
    this.data[id] = value;
    const source = this.map.getSource(id) as GeoJSONSource | undefined;
    void source?.setData(value);
  }

  setTrack(points: readonly LatLng[]) {
    this.setSource('tb-track', lineFeature(points));
  }

  setRoute(points: readonly LatLng[]) {
    this.setSource('tb-route', lineFeature(points));
  }

  setWalked(points: readonly LatLng[]) {
    this.setSource('tb-walked', lineFeature(points));
  }

  /** Shows (or with null, hides) the dashed line back to the path. */
  setRejoin(line: { from: LatLng; to: LatLng } | null) {
    this.setSource('tb-rejoin', line ? lineFeature([line.from, line.to]) : empty());
  }

  setPins(pins: readonly EnginePin[]) {
    for (const m of this.pinMarkers) m.remove();
    this.pinMarkers = pins.map((pin) => {
      const el = document.createElement('div');
      el.className = `map-pin${pin.variant === 'destination' ? ' map-pin--destination' : ''}`;
      el.textContent = pin.label; // user-entered names are never parsed as HTML
      el.title = pin.title;
      return new Marker({ element: el }).setLngLat([pin.position.lng, pin.position.lat]).addTo(this.map);
    });
  }

  /**
   * Moves the "you are here" dot. `heading` (degrees from north) shows a cone for the
   * way the user faces or goes; with `follow` the map keeps the dot in the centre.
   */
  setMe(me: { position: LatLng; accuracy: number; heading?: number } | null, follow: boolean) {
    this.follow = follow;
    if (!me) {
      this.meMarker?.remove();
      this.meMarker = null;
      this.me = null;
      this.setSource('tb-accuracy', empty());
      return;
    }
    const at: [number, number] = [me.position.lng, me.position.lat];
    if (!this.meMarker) {
      const el = document.createElement('div');
      el.className = 'me-marker';
      // static markup only
      el.innerHTML = '<span class="me-marker__cone"></span><span class="me-marker__pulse"></span><span class="me-marker__dot"></span>';
      // 'map' alignment: the cone keeps pointing the right way when the map itself is turned.
      this.meMarker = new Marker({ element: el, rotationAlignment: 'map' }).setLngLat(at).addTo(this.map);
    } else {
      this.meMarker.setLngLat(at);
    }
    this.meMarker.getElement().classList.toggle('me-marker--heading', me.heading !== undefined);
    this.meMarker.setRotation(me.heading ?? 0);
    this.me = me.position;
    this.setSource('tb-accuracy', circle(me.position, me.accuracy));
    if (follow) this.moveCamera(600);
  }

  /** Turns the map so `deg` (degrees from north) points up. 0 = north up. */
  setBearing(deg: number) {
    if (Math.abs(deg - this.bearing) < 0.5) return;
    this.bearing = deg;
    this.moveCamera(350);
  }

  private moveCamera(duration: number) {
    this.map.easeTo({
      ...(this.follow && this.me ? { center: [this.me.lng, this.me.lat] as [number, number] } : {}),
      bearing: this.bearing,
      duration,
    });
  }

  /** Zooms to show a line, leaving room for the panels drawn over the map. */
  fitTo(points: readonly LatLng[], padding: Padding) {
    const first = points[0];
    if (!first || points.length < 2) return;
    const bounds = new LngLatBounds([first.lng, first.lat], [first.lng, first.lat]);
    for (const p of points) bounds.extend([p.lng, p.lat]);
    this.map.fitBounds(bounds, { padding, maxZoom: 17, duration: 500 });
  }

  destroy() {
    this.disposed = true;
    this.scheme.removeEventListener('change', this.applyScheme);
    this.map.remove();
  }
}

function empty(): FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

function lineFeature(points: readonly LatLng[]): Feature<LineString> | FeatureCollection {
  if (points.length < 2) return empty();
  return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points.map((p) => [p.lng, p.lat]) } };
}

/** A circle of `radiusM` metres as a 48-sided polygon. */
function circle(center: LatLng, radiusM: number): Feature<Polygon> {
  const steps = 48;
  const dLat = radiusM / 111_320;
  const dLng = dLat / Math.max(0.01, Math.cos((center.lat * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([center.lng + dLng * Math.cos(a), center.lat + dLat * Math.sin(a)]);
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}
