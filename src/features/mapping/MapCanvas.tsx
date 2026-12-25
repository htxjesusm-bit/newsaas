/// <reference types="geojson" />
import { VERIFICATION, verificationStatus } from '@/core/gis/verification';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, MapLayerMouseEvent, StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { utilityColor } from '@/core/gis/utilityKind';
import { labelAnchor } from '@/core/gis/labels';
import { BASEMAPS, DEFAULT_BASEMAP, IMAGERY, PITCH_3D, TERRAIN, TILES, US_BOUNDS, type BaseMapId, type TileSource } from '@/config/map';
import { imageryTile, imageryUrl, SCHEME } from './imageryTiles';
import proj4 from 'proj4';
import { geometryProblem, pathLengthM, polygonAreaM2 } from '@/core/gis/geo';
import { thinLabels, type LabelSpot } from './labelThinning';
import { CRS_PRESETS } from '@/core/gis/importPlan';
import { tileTemplate, type MapOverlay } from '@/core/gis/overlays';
import { drawsIn3d } from '@/core/gis/stand3d';
import { pipeWidth, publicDash } from '@/core/gis/lineStyle';
import { signedUrl } from '@/core/files/storage';
import type { FieldCapture, Geometry, GisFeature, LatLng } from '@/core/gis/types';
import { CONFIDENCE, CONSTRUCTION, LAYER_BY_ID, QUALITY } from '@/core/gis/meta';
import type { Conflict } from '@/core/gis/conflicts';
import { isUtilityStyleLayer, utilitiesVisible } from '@/config/mapVisibility';
import { ESTIMATE_NOTE, isEstimate, isHomeLine, isPossible } from '@/core/gis/estimatedPipes';
import { keepOnMap, MAX_PITCH, minZoomFor } from './cameraLimits';
import { SCALE_BAR_PX } from '@/config/mapScale';
import { boxRing, freehandRing, MIN_DRAG_PX, type Px } from '@/core/gis/area';

// The worker file is served as its own asset so it loads in development and production builds alike.
maplibregl.setWorkerUrl(workerUrl);
maplibregl.addProtocol(SCHEME, async ({ url }, stop) => ({ data: await imageryTile(url, stop.signal) }));
// All pictures wait in one line, 16 at a time by default. A tilted view needs about 150 imagery and label tiles, and the few
// elevation tiles stood behind them, so the utilities in 3D (which need the ground's height) came last. They come from
// another server, which had nothing to do meanwhile. While the map moves the library still loads only 8 at a time.
maplibregl.setMaxParallelImageRequests(64);

export interface MapHandle {
  flyTo: (c: LatLng, zoom?: number) => void;
  fit: (pts: LatLng[]) => void;
  /** Brings records into view where they are drawn: all of them when they fit at street level, else the one nearest their middle. */
  showRecords: (pts: LatLng[]) => void;
  view: () => { center: LatLng; zoom: number; bearing: number; pitch: number };
  setView: (c: LatLng, zoom: number, bearing?: number, pitch?: number) => void;
  resetNorth: () => void;
  /** The nationwide view: the continental United States, flat and north up, fitted to the map's size. */
  showUnitedStates: (animate?: boolean) => void;
  /** Visible area as [west, south, east, north], or null before the map loads. */
  bounds: () => [number, number, number, number] | null;
  /** Drops (or with null removes) the search result marker, labeled with what was found. */
  placeMarker: (at: LatLng | null, label?: string) => void;
}

export type ColorMode = 'layer' | 'status' | 'quality';
export type Pick = { kind: 'feature' | 'capture' | 'conflict'; id: string };

interface Props {
  features: GisFeature[];
  captures: FieldCapture[];
  conflicts: Conflict[];
  base: BaseMapId;
  colorMode: ColorMode;
  opacity: Record<string, number>;
  selectedId?: string;
  selectedConflictId?: string;
  highlightIds?: Set<string>;
  showProgress: boolean;
  draft: { points: LatLng[]; closed: boolean } | null;
  picking: boolean;
  onPick: (p: Pick | undefined) => void;
  /** 3D: every record at the point clicked (pipes crossing, a manhole over its main), the picked one first. */
  onPickStack?: (hits: UndergroundHit[]) => void;
  onMapClick: (p: LatLng) => void;
  /** When set, draft vertices can be dragged (reshaping an existing record). */
  onDraftMove?: (index: number, p: LatLng) => void;
  onContextMenu: (p: LatLng, screen: { x: number; y: number }) => void;
  onRotate?: (bearing: number, pitch: number) => void;
  /** Visible area and zoom, after every move (used to load public records for the area). */
  onViewChange?: (bounds: [number, number, number, number], zoom: number, street: boolean) => void;
  /** Where the map first opens (read once); without it, the continental United States. Opening there directly, rather
   *  than jumping after load, lets map data start loading while the base map is still loading. */
  initialView?: { c: LatLng; z: number };
  /** Map service layers (WMS, WMTS/XYZ, ArcGIS MapServer), bottom first, drawn over the basemap and under the records. */
  overlays?: MapOverlay[];
  /** Georeferenced drawings (company files), placed by their control-point fit; drawn under the records. */
  drawingImages?: { id: string; file: string; corners: [[number, number], [number, number], [number, number], [number, number]] }[];
  /** Spatial query on screen: its shape and the buffer distance, drawn at true ground size. */
  analysis?: { geometry: Geometry; meters: number } | null;
  /** Research agent results with geometry (numbered like their result cards); the focused one is emphasized. */
  research?: { results: { id: string; title: string; geometry: Geometry }[]; focusId?: string } | null;
  /** A research result was clicked on the map. */
  onResearchPick?: (id: string) => void;
  /** The house, building or land looked at: its outline, and the measured distance to the nearest record of each utility. */
  property?: { at: LatLng; ring?: LatLng[]; links: { from: LatLng; to: LatLng; text: string }[] } | null;
  /** Draw order of layer groups: higher rank is drawn on top. */
  groupRank?: Record<string, number>;
  /** 3D: real ground elevation under the imagery and records, and hill shading. Buildings are never drawn: the imagery stays clear. */
  threeD?: boolean;
  /** 3D cutaway: the ground dimmed and drop lines from the surface, to inspect the pipes beneath it. */
  cutaway?: boolean;
  /** Every loaded record, for finding the structure (manhole, inlet) at a pipe's end even outside the view. */
  structures?: GisFeature[];
  /** The map came close enough for 3D, or moved out of that range (see config/mapScale.ts). */
  onCloseUp?: (close: boolean) => void;
  /** Area selection: while set, pressing and dragging outlines an area instead of moving the map. */
  dragArea?: 'box' | 'free';
  /** The area so far while dragging (square meters), null when the drag ends without one. */
  onAreaDrag?: (m2: number | null) => void;
  onAreaDrawn?: (ring: LatLng[]) => void;
  /** The selected area, drawn until it is cleared. */
  area?: LatLng[] | null;
  /** What the underground layer is drawing (3D, street level). */
  onUnderground?: (s: UndergroundStats | null) => void;
}
export interface UndergroundHit { id: string; name: string; color: string; text: string }
export interface UndergroundStats { pipes: number; segments: number; estimated: number; recorded: number; overhead: number; unplaced: number; waitingForTerrain: number; structures: number }

/** Coordinate readouts: decimal degrees, degrees-minutes-seconds, and the projected systems offered on import. */
const COORD_FORMATS = [{ id: 'dd', label: 'WGS 84' }, { id: 'dms', label: 'WGS 84 DMS' }, ...CRS_PRESETS.filter((p) => p.id !== 'EPSG:4326').map((p) => ({ id: p.id, label: p.label.replace(/\s*\(EPSG:\d+\)/, '') }))];
const dms = (v: number, pos: string, neg: string) => { const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), s2 = ((a - d) * 60 - m) * 60; return `${d}°${String(m).padStart(2, '0')}′${s2.toFixed(2).padStart(5, '0')}″${v >= 0 ? pos : neg}`; };
export function formatCoord(p: LatLng, fmt: string): string {
  if (fmt === 'dd') return `${p[0].toFixed(6)}, ${p[1].toFixed(6)}`;
  if (fmt === 'dms') return `${dms(p[0], 'N', 'S')} ${dms(p[1], 'E', 'W')}`;
  const preset = CRS_PRESETS.find((x) => x.id === fmt);
  if (!preset) return `${p[0].toFixed(6)}, ${p[1].toFixed(6)}`;
  const [x, y] = proj4('EPSG:4326', preset.def, [p[1], p[0]]);
  const unit = /us-ft/.test(preset.def) ? 'ftUS' : 'm';
  return `E ${x.toFixed(2)} N ${y.toFixed(2)} ${unit}`;
}

const SEL = '#f8fafc'; // selection: white ring (red now means underground fiber)
const HL = '#22d3ee';
const lngLat = (p: LatLng): [number, number] => [p[1], p[0]];
const DASH: Record<string, 'solid' | 'dash' | 'dot' | 'dashdot'> = { recorded: 'solid', field_verified: 'solid', proposed: 'dash', estimated: 'dot', unknown: 'dot', outdated: 'dashdot' };

/** Public fiber records: line style from what the record states. Proposed dashed, abandoned dash-dot, aerial long
 * dashes, underground solid; schematic sources stay dotted (their confidence is "estimated"). Width by stated tier. */
function fiberDash(f: GisFeature): string | undefined {
  const x = f.reference?.fiber;
  if (!x) return undefined;
  if (x.status === 'proposed') return 'dash';
  if (x.status === 'abandoned') return 'dashdot';
  if (f.confidence === 'estimated') return 'dot';
  return x.place === 'aerial' ? 'aerial' : undefined;
}
const TIER_WIDTH = { long_haul: 1.7, middle_mile: 1.35, last_mile: 1, drop: 0.7 } as const;
const fiberWidth = (f: GisFeature) => (f.reference?.fiber?.tier ? TIER_WIDTH[f.reference.fiber.tier] : 1);

/** The name written along a utility line: its record name, or else its descriptive label. */
function lineName(f: GisFeature): string | undefined {
  const t = (f.name?.trim() || f.label?.trim() || '').replace(GLYPH_OK, '').replace(/\s+/g, ' ').trim();
  return t ? (t.length > 48 ? `${t.slice(0, 47)}…` : t) : undefined;
}
/** Mixes two #rrggbb colors (t = share of b). */
function mix(a: string, b: string, t: number): string {
  const p = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return a;
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

function colorFor(f: GisFeature, mode: ColorMode): string {
  if (mode === 'status') return f.constructionStatus ? CONSTRUCTION[f.constructionStatus].color : f.thirdParty ? '#52525b' : '#a1a1aa';
  if (mode === 'quality') return f.quality ? QUALITY[f.quality.level].color : '#52525b';
  return utilityColor(f) ?? LAYER_BY_ID[f.layer]?.color ?? '#a1a1aa';
}

/** Draws pin, warning and cluster images on demand (no external sprite or font server needed). */
function drawImage(id: string): { width: number; height: number; data: Uint8ClampedArray } | null {
  const [kind, a, b, c, d] = id.split('|');
  const ratio = 2;
  const size = (kind === 'cl' ? 30 : kind === 'warn' ? 30 : 26) * ratio;
  const cv = document.createElement('canvas'); cv.width = size; cv.height = size;
  const g = cv.getContext('2d'); if (!g) return null;
  const r = size / 2;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (kind === 'pin') {
    // a = fill, b = ring, c = letter, d = '1' when selected
    if (d === '1') { g.fillStyle = SEL; g.beginPath(); g.arc(r, r, r, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = b; g.beginPath(); g.arc(r, r, r - 2 * ratio, 0, Math.PI * 2); g.fill();
    g.fillStyle = a; g.beginPath(); g.arc(r, r, r - 5 * ratio, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.font = `700 ${11 * ratio}px Inter, system-ui, sans-serif`; g.fillText(c, r, r + ratio * 0.5);
  } else if (kind === 'warn') {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(r, r, r - ratio, 0, Math.PI * 2); g.fill();
    g.fillStyle = a; g.beginPath(); g.arc(r, r, r - 3 * ratio, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.font = `800 ${14 * ratio}px Inter, system-ui, sans-serif`; g.fillText(b === 'i' ? 'i' : '!', r, r + ratio);
  } else if (kind === 'cl') {
    // Light, small count bubble: says "several assets here" without covering the land.
    g.fillStyle = 'rgba(255,255,255,.88)'; g.beginPath(); g.arc(r, r, r - 3 * ratio, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(24,24,27,.55)'; g.lineWidth = 1.2 * ratio; g.stroke();
    g.fillStyle = '#27272a'; g.font = `600 ${11 * ratio}px Inter, system-ui, sans-serif`; g.fillText(a, r, r + ratio * 0.5);
  } else return null;
  const img = g.getImageData(0, 0, size, size);
  return { width: size, height: size, data: img.data };
}

/** Raster basemap sources and layers: the base tiles, then any transparent label/road overlays. */
function baseParts(id: BaseMapId) {
  const t: TileSource = TILES[id], url = id !== DEFAULT_BASEMAP && IMAGERY.some((i) => i.id === id) ? imageryUrl(id) : t.url;
  const sources: StyleSpecification['sources'] = {
    base: { type: 'raster', tiles: [url.replace('{s}', 'a')], tileSize: t.tileSize ?? 256, maxzoom: t.maxZoom, attribution: t.attribution },
  };
  const layers: maplibregl.LayerSpecification[] = [{ id: 'base', type: 'raster', source: 'base' }];
  (t.overlays ?? []).forEach((o, i) => {
    sources[`base-ov${i}`] = { type: 'raster', tiles: [o.url], tileSize: 256, maxzoom: o.maxZoom };
    layers.push({ id: `base-ov${i}`, type: 'raster', source: `base-ov${i}` });
  });
  return { sources, layers };
}
/**
 * Fonts for utility names along lines: Noto Sans Medium (SIL Open Font License, public/fonts/OFL.txt), served from
 * this site so a third-party outage can never stop line tiles from drawing. Only the ranges in public/fonts exist,
 * so names are limited to those characters (lineName).
 */
const GLYPHS = `${window.location.origin}/fonts/{fontstack}/{range}.pbf`;
/** Characters with glyphs served (U+0000–U+04FF Latin, Greek, Cyrillic; U+2000–U+20FF punctuation). */
const GLYPH_OK = /[^\u0000-\u04ff\u2000-\u20ff]/g;
/** Utility names appear from this zoom (street level), where there is room to read them along the line. */
export const LABEL_MIN_ZOOM = 16;
/** From this zoom published structures are lettered pins instead of dots. */
const STRUCT_PIN_ZOOM = 19.5;

/** Room around the United States when the map shows all of it. */
const US_PADDING = 24;

function baseStyle(base: BaseMapId): StyleSpecification {
  const { sources, layers } = baseParts(base);
  return { version: 8, glyphs: GLYPHS, sources, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e8e6e1' } }, ...layers] };
}

/** Tooltip for a public record (built on hover). */
function refTip(f: GisFeature): string {
  const r = f.reference!;
  return `<b>${esc(f.name)}</b><br>${esc(f.label || r.noun)}<br><span style="opacity:.75">${esc(r.provider)} · ${VERIFICATION[verificationStatus(f).status].label}, not field verified${r.simplified ? ' · simplified for this zoom' : ''}</span>`;
}
/** Outline color: a soft dark halo on light basemaps (lines stand apart from roads and land); on dark and satellite
 * basemaps light lines get a dark outline and the rest a white one. */
function casingFor(hex: string, darkBase = true): string {
  if (!darkBase) return '#18181b';
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return '#ffffff';
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? '#18181b' : '#ffffff';
}
/** Draw order: other owners' utilities at the bottom, then construction, then the company network on top. */
const ORDER: Record<string, number> = { utility: 0, construction: 1, fiber: 2, field: 3 };

// Thin, zoom-scaled lines: hairlines over a city, a few pixels at street level, so the land stays readable.
const STOPS: [number, number, number][] = [[4, 1.1, 1.2], [10, 1.4, 1.6], [13, 1.5, 1.9], [16, 1.8, 2.4], [18, 2.4, 3.3], [20, 3.4, 4.6]]; // zoom, utility width, own width
/** Zoom-scaled line width; `pad` widens it for outlines and halos (zoom must stay the top-level input). */
const widthExpr = (pad = 0, scale = 1): maplibregl.ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], ...STOPS.flatMap(([z, u, o]) => [z, ['+', ['*', ['coalesce', ['get', 'wm'], 1], ['case', ['get', 'util'], u * scale, o * scale]], pad]])] as maplibregl.ExpressionSpecification;
const W = widthExpr();
const W_CASE = widthExpr(1.4);

/** 3D source and layer ids. */
const DEM = 'dem', DEM_HILL = 'dem-hill-src', HILL = 'dem-hill';


const EMPTY = { type: 'FeatureCollection' as const, features: [] as GeoJSON.Feature[] };

export const MapCanvas = forwardRef<MapHandle, Props>(function MapCanvas(props, ref) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  /** Public records on the map, by id: their tooltips are built on hover rather than stored on every line. */
  const refById = useRef(new Map<string, GisFeature>());
  const [cursor, setCursor] = useState<LatLng | null>(null);
  const [fmt, setFmt] = useState(() => { try { return localStorage.getItem('gis.coordFormat') ?? 'dd'; } catch { return 'dd'; } });
  const cb = useRef(props);
  cb.current = props;

  const searchMarker = useRef<maplibregl.Marker | null>(null);
  /** The 3D pipe layer (loaded with three.js only when 3D is turned on). */
  const ug = useRef<InstanceType<typeof import("./underground3d")['UndergroundLayer']> | null>(null);
  const [ugReady, setUgReady] = useState(0);
  /** Whether the map is at street level, the only place utilities are drawn (config/mapVisibility.ts). */
  const [street, setStreet] = useState(() => { const v = cb.current.initialView; return !!v && utilitiesVisible(v.c[0], v.z); });
  /** The tilt the user asked for; the map shows as much of it as fits (cameraLimits.ts), more again on zooming in. */
  const tilt = useRef({ want: 0, seen: 0, shown: 0 });
  /** The most tilt the map may show now: none in 2D. Falls smoothly to 0 when 3D ends (the map may be zooming then). */
  const tiltCap = useRef(0);
  /** An area drag in progress: the screen points it passed. */
  const areaDrag = useRef<{ trail: Px[]; ring: Px[] | null } | null>(null);
  const closeUp = useRef(false);
  useImperativeHandle(ref, () => ({
    placeMarker: (at, label) => {
      searchMarker.current?.remove();
      searchMarker.current = null;
      if (!at || !map.current) return;
      const el = document.createElement('div');
      el.className = 'gsearch-marker';
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', label ? `Search result: ${label}` : 'Search result');
      el.title = label ?? '';
      searchMarker.current = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(lngLat(at)).addTo(map.current);
    },
    flyTo: (c, zoom) => map.current?.flyTo({ center: lngLat(c), zoom: zoom ?? Math.max(map.current.getZoom(), 17.5), duration: 700 }),
    fit: (pts) => {
      if (!pts.length || !map.current) return;
      const b = new maplibregl.LngLatBounds(lngLat(pts[0]), lngLat(pts[0]));
      pts.forEach((p) => b.extend(lngLat(p)));
      map.current.fitBounds(b, { padding: 60, maxZoom: 17.5, duration: 600 });
    },
    showRecords: (pts) => {
      const m = map.current;
      if (!pts.length || !m) return;
      const b = new maplibregl.LngLatBounds(lngLat(pts[0]), lngLat(pts[0]));
      pts.forEach((p) => b.extend(lngLat(p)));
      const cam = m.cameraForBounds(b, { padding: 60, maxZoom: 17.5 }), c = b.getCenter();
      if (cam?.zoom !== undefined && utilitiesVisible(c.lat, cam.zoom)) { m.fitBounds(b, { padding: 60, maxZoom: 17.5, duration: 600 }); return; }
      const k = Math.cos((c.lat * Math.PI) / 180), far = (p: LatLng) => Math.hypot(p[0] - c.lat, (p[1] - c.lng) * k);
      m.flyTo({ center: lngLat(pts.reduce((a, p) => (far(p) < far(a) ? p : a))), zoom: 17.5, duration: 700 });
    },
    view: () => { const m = map.current!; const c = m.getCenter(); return { center: [c.lat, c.lng], zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch() }; },
    setView: (c, zoom, bearing = 0, pitch = 0) => { tilt.current.want = pitch; map.current?.jumpTo({ center: lngLat(c), zoom, bearing, pitch }); },
    resetNorth: () => { tilt.current.want = 0; map.current?.easeTo({ bearing: 0, pitch: 0, duration: 500 }); },
    showUnitedStates: (animate = true) => { tilt.current.want = 0; map.current?.fitBounds(US_BOUNDS, { padding: US_PADDING, bearing: 0, pitch: 0, duration: animate ? 900 : 0 }); },
    bounds: () => { const b = map.current?.getBounds(); return b ? [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] : null; },
  }), []);

  // Create the map once.
  useEffect(() => {
    const box = el.current!;
    const size = () => ({ width: box.clientWidth, height: box.clientHeight });
    const start = cb.current.initialView;
    const m = new maplibregl.Map({
      container: box, style: baseStyle(cb.current.base), maxPitch: MAX_PITCH, minZoom: minZoomFor(size()),
      ...(start ? { center: lngLat(start.c), zoom: start.z } : { bounds: US_BOUNDS, fitBoundsOptions: { padding: US_PADDING } }),
      attributionControl: { compact: true }, doubleClickZoom: false, dragRotate: true, touchPitch: true,
      // Every camera move (drag, wheel, touch, fly-to) is held to views that show only map, never past its edge.
      transformCameraUpdate: ({ center, zoom, pitch, bearing }) => {
        const t = tilt.current;
        if (Math.abs(pitch - t.seen) > 0.01 && Math.abs(pitch - t.shown) > 0.01) t.want = pitch; // tilted by the user or a fly-to
        t.seen = pitch;
        if (!cb.current.threeD) t.want = Math.min(t.want, tiltCap.current); // 2D is flat
        const r = keepOnMap({ lat: center.lat, zoom, pitch: t.want, bearing }, size());
        t.shown = r.pitch;
        return { pitch: r.pitch, ...(r.lat !== center.lat ? { center: new maplibregl.LngLat(center.lng, r.lat) } : {}) };
      },
    });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true }), 'top-right');
    m.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true, showAccuracyCircle: true }), 'top-right');
    m.addControl(new maplibregl.FullscreenControl({ container: box.closest<HTMLElement>('.gisx') ?? undefined }), 'top-right');
    m.addControl(new maplibregl.ScaleControl({ unit: 'imperial', maxWidth: SCALE_BAR_PX }), 'bottom-left');
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: SCALE_BAR_PX }), 'bottom-left');
    m.setMissingStyleImageResolver((id) => { const img = drawImage(id); if (img && !m.hasImage(id)) m.addImage(id, img, { pixelRatio: 2 }); });
    // Hidden and shown in the same frame the scale is crossed, so nothing flashes on loading or while zooming.
    const showUtilities = (on: boolean) => { for (const l of m.getStyle()?.layers ?? []) if (isUtilityStyleLayer(l.id)) m.setLayoutProperty(l.id, 'visibility', on ? 'visible' : 'none'); };
    m.on('load', () => {
      m.addSource('polys', { type: 'geojson', data: EMPTY });
      m.addSource('lines', { type: 'geojson', data: EMPTY, attribution: '© OpenStreetMap contributors' }); // the streets the estimated pipes follow
      m.addSource('labels', { type: 'geojson', data: EMPTY });
      m.addSource('actual', { type: 'geojson', data: EMPTY });
      m.addSource('points', { type: 'geojson', data: EMPTY, cluster: true, clusterRadius: 52, clusterMaxZoom: 16 });
      m.addSource('structs', { type: 'geojson', data: EMPTY });
      m.addSource('warn', { type: 'geojson', data: EMPTY });
      m.addSource('draft', { type: 'geojson', data: EMPTY });
      m.addSource('area', { type: 'geojson', data: EMPTY });
      m.addLayer({ id: 'poly-fill', type: 'fill', source: 'polys', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['*', 0.08, ['get', 'op']] } });
      m.addLayer({ id: 'poly-case', type: 'line', source: 'polys', paint: { 'line-color': ['get', 'casing'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.6, 18, 3], 'line-opacity': ['*', 0.4, ['get', 'op']] } });
      m.addLayer({ id: 'poly-line', type: 'line', source: 'polys', paint: { 'line-color': ['case', ['get', 'sel'], SEL, ['get', 'color']], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, ['case', ['get', 'sel'], 2.2, 1], 18, ['case', ['get', 'sel'], 3.5, 1.8]], 'line-opacity': ['get', 'op'], 'line-dasharray': [3, 2] } });
      const sortKey: maplibregl.DataDrivenPropertyValueSpecification<number> = ['get', 'z'];
      // Pipes come first: published manholes, hydrants, valves and poles are small dots under them, and lettered pins only very close in.
      m.addLayer({ id: 'structs', type: 'circle', source: 'structs', maxzoom: STRUCT_PIN_ZOOM, paint: { 'circle-color': ['get', 'color'], 'circle-radius': ['interpolate', ['linear'], ['zoom'], 15, 1.8, 19, 3.6], 'circle-opacity': ['*', 0.7, ['get', 'op']], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 0.7, 'circle-stroke-opacity': ['*', 0.7, ['get', 'op']] } });
      m.addLayer({ id: 'line-hl', type: 'line', source: 'lines', filter: ['==', ['get', 'hl'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': HL, 'line-width': widthExpr(6), 'line-opacity': 0.5 } });
      // Selection: dark outer and white inner halo, visible on light, dark and imagery basemaps alike.
      m.addLayer({ id: 'line-sel', type: 'line', source: 'lines', filter: ['==', ['get', 'sel'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#111114', 'line-width': widthExpr(8), 'line-opacity': 0.65 } });
      m.addLayer({ id: 'line-sel2', type: 'line', source: 'lines', filter: ['==', ['get', 'sel'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': widthExpr(5), 'line-opacity': 1 } });
      m.addLayer({ id: 'line-casing', type: 'line', source: 'lines', layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': sortKey }, paint: { 'line-color': ['get', 'casing'], 'line-width': W_CASE, 'line-opacity': ['*', 0.32, ['get', 'op']], 'line-blur': 0.6 } });
      for (const [k, dash] of [['solid', undefined], ['dash', [4, 2.5]], ['dot', [1.6, 2]], ['dashdot', [5, 2, 1.6, 2]], ['aerial', [7, 1.2]]] as const) {
        m.addLayer({ id: `line-${k}`, type: 'line', source: 'lines', filter: ['==', ['get', 'dash'], k], layout: { 'line-cap': dash ? 'butt' : 'round', 'line-join': 'round', 'line-sort-key': sortKey }, paint: { 'line-color': ['get', 'color'], 'line-width': W, 'line-opacity': ['get', 'op'], ...(dash ? { 'line-dasharray': [...dash] } : {}) } });
      }
      // Other owners' utilities carry a thin light center stripe so they read apart from the company's own lines.
      m.addLayer({ id: 'line-util', type: 'line', source: 'lines', minzoom: 17, filter: ['all', ['==', ['get', 'util'], true], ['==', ['get', 'dash'], 'solid']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 17, 0.5, 20, 1.2], 'line-opacity': ['*', 0.75, ['get', 'op']] } });
      m.addLayer({ id: 'line-hit', type: 'line', source: 'lines', paint: { 'line-color': '#000', 'line-width': 18, 'line-opacity': 0 } });
      m.addLayer({ id: 'actual', type: 'line', source: 'actual', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2db35a', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.4, 18, 3.4], 'line-opacity': 0.95 } });
      m.addLayer({ id: 'struct-pins', type: 'symbol', source: 'structs', minzoom: STRUCT_PIN_ZOOM, layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-size': 0.62 }, paint: { 'icon-opacity': ['get', 'op'] } });
      m.addLayer({ id: 'clusters', type: 'symbol', source: 'points', filter: ['has', 'point_count'], layout: { 'icon-image': ['concat', 'cl|', ['get', 'point_count_abbreviated']], 'icon-allow-overlap': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.62, 16, 0.75] } });
      m.addLayer({ id: 'pins', type: 'symbol', source: 'points', filter: ['!', ['has', 'point_count']], layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-ignore-placement': false, 'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 16, 0.66, 19, 0.85], 'symbol-sort-key': ['case', ['get', 'sel'], 1, 0] }, paint: { 'icon-opacity': ['get', 'op'] } });
      // Utility names: once per line, at the middle of its length, turned along the line there and kept upright. Names
      // that would collide with another name, a structure pin or a warning are left out (MapLibre collision), so
      // crowded areas stay readable; they appear as the user zooms in and room opens up.
      m.addLayer({ id: 'line-label', type: 'symbol', source: 'labels', minzoom: LABEL_MIN_ZOOM,
        layout: { 'text-field': ['get', 'lbl'], 'text-font': ['Noto Sans Medium'], 'text-size': ['interpolate', ['linear'], ['zoom'], 16, 10.5, 19, 12.5],
          'text-rotate': ['get', 'rot'], 'text-rotation-alignment': 'map', 'text-pitch-alignment': 'viewport', 'text-padding': 6, 'text-letter-spacing': 0.02,
          'text-offset': [0, -0.85], 'symbol-sort-key': ['-', 0, ['get', 'z']], 'text-max-width': 30 },
        paint: { 'text-color': ['get', 'lcolor'], 'text-halo-color': ['get', 'lhalo'], 'text-halo-width': 1.6, 'text-halo-blur': 0.3, 'text-opacity': ['get', 'op'] } });
      m.addLayer({ id: 'warn', type: 'symbol', source: 'warn', layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': 0.72 } });
      // Spatial query: buffer (width/radius set from meters per zoom) and the query outline.
      m.addSource('qbuf', { type: 'geojson', data: EMPTY });
      m.addLayer({ id: 'qbuf-fill', type: 'fill', source: 'qbuf', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.14 } });
      m.addLayer({ id: 'qbuf-line', type: 'line', source: 'qbuf', filter: ['!=', ['geometry-type'], 'Point'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#f59e0b', 'line-opacity': 0.16, 'line-width': 0 } });
      m.addLayer({ id: 'qbuf-pt', type: 'circle', source: 'qbuf', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': '#f59e0b', 'circle-opacity': 0.16, 'circle-radius': 0, 'circle-pitch-alignment': 'map' } });
      m.addLayer({ id: 'qshape', type: 'line', source: 'qbuf', filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': '#f59e0b', 'line-width': 2, 'line-dasharray': [2, 1.2] } });
      m.addLayer({ id: 'qshape-pt', type: 'circle', source: 'qbuf', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': '#f59e0b', 'circle-radius': 4, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
      // Research agent results: near-black with a white edge, numbered like the result cards; the focused result is wider.
      m.addSource('research', { type: 'geojson', data: EMPTY });
      const rsFocus = ['boolean', ['get', 'focus'], false] as maplibregl.ExpressionSpecification;
      m.addLayer({ id: 'rs-fill', type: 'fill', source: 'research', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#17171a', 'fill-opacity': ['case', rsFocus, 0.2, 0.1] } });
      m.addLayer({ id: 'rs-edge', type: 'line', source: 'research', filter: ['!=', ['geometry-type'], 'Point'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['case', rsFocus, 10, 7] } });
      m.addLayer({ id: 'rs-line', type: 'line', source: 'research', filter: ['!=', ['geometry-type'], 'Point'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#17171a', 'line-width': ['case', rsFocus, 6, 3.5], 'line-opacity': 0.9 } });
      m.addLayer({ id: 'rs-pt', type: 'circle', source: 'research', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': '#17171a', 'circle-radius': ['case', rsFocus, 11, 8], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'rs-num', type: 'symbol', source: 'research', filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': ['get', 'n'], 'text-size': 11, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
      // The property looked at: outline, and dashed white distance lines (measurements, never drawn like a pipe).
      m.addSource('prop', { type: 'geojson', data: EMPTY });
      m.addLayer({ id: 'prop-fill', type: 'fill', source: 'prop', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#22d3ee', 'fill-opacity': 0.22 } });
      m.addLayer({ id: 'prop-line', type: 'line', source: 'prop', filter: ['==', ['geometry-type'], 'Polygon'], layout: { 'line-join': 'round' }, paint: { 'line-color': '#22d3ee', 'line-width': 3 } });
      m.addLayer({ id: 'prop-link', type: 'line', source: 'prop', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#ffffff', 'line-width': 1.6, 'line-dasharray': [1.5, 2] } });
      m.addLayer({ id: 'prop-pt', type: 'circle', source: 'prop', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': '#22d3ee', 'circle-radius': 6, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'prop-text', type: 'symbol', source: 'prop', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'symbol-placement': 'line-center', 'text-field': ['get', 'text'], 'text-size': 11, 'text-offset': [0, -0.8] }, paint: { 'text-color': '#fff', 'text-halo-color': '#111827', 'text-halo-width': 1.6 } });
      m.addLayer({ id: 'draft-fill', type: 'fill', source: 'draft', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#2f6fd0', 'fill-opacity': 0.15 } });
      m.addLayer({ id: 'draft-line', type: 'line', source: 'draft', filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': '#60a5fa', 'line-width': 3, 'line-dasharray': [2, 1.5] } });
      m.addLayer({ id: 'draft-pts', type: 'circle', source: 'draft', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': ['case', ['boolean', ['get', 'edit'], false], 7, 5], 'circle-color': '#fff', 'circle-stroke-color': '#2f6fd0', 'circle-stroke-width': 2 } });
      // The selected area: the logo's red over a white edge, readable on imagery and street maps alike.
      m.addLayer({ id: 'area-fill', type: 'fill', source: 'area', paint: { 'fill-color': '#e5111c', 'fill-opacity': 0.16 } });
      m.addLayer({ id: 'area-edge', type: 'line', source: 'area', layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 5, 'line-opacity': 0.85 } });
      m.addLayer({ id: 'area-line', type: 'line', source: 'area', layout: { 'line-join': 'round' }, paint: { 'line-color': '#e5111c', 'line-width': 2.6 } });
      showUtilities(closeUp.current);
      setReady(true);
    });

    const hover = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'gis-tip', offset: 12 });
    const interactive = ['pins', 'struct-pins', 'structs', 'line-hit', 'poly-fill', 'warn', 'clusters', 'actual', 'rs-pt', 'rs-line', 'rs-fill'];
    // A finger covers more of the map than a mouse pointer does.
    const reach = window.matchMedia?.('(pointer: coarse)').matches ? 16 : 6;
    /** 3D: surface records at the point (manhole, hydrant and valve markers stand over the pipes), then the pipes. */
    const at3D = (pt: maplibregl.Point): UndergroundHit[] => {
      if (!ug.current) return [];
      const below = ug.current.pickAll(pt, reach);
      const above: UndergroundHit[] = [];
      for (const h of m.getLayer('pins') ? m.queryRenderedFeatures(pt, { layers: ['pins', 'struct-pins', 'structs'] }) : []) {
        const own = h.properties?.pick ? JSON.parse(String(h.properties.pick)) as Pick : undefined;
        const id = own ? (own.kind === 'feature' ? own.id : '') : String(h.properties?.id);
        const f = refById.current.get(id) ?? (id ? cb.current.features.find((x) => x.id === id) : undefined);
        if (!f || above.some((x) => x.id === f.id)) continue;
        above.push(below.find((x) => x.id === f.id) ?? { id: f.id, name: f.name, color: utilityColor(f) ?? LAYER_BY_ID[f.layer]?.color ?? '#a1a1aa', text: 'Shown at the surface · no depth on record' });
      }
      return [...above, ...below.filter((x) => !above.some((y) => y.id === x.id))];
    };
    m.on('mousemove', (e) => {
      setCursor([e.lngLat.lat, e.lngLat.lng]);
      const busy = cb.current.draft || cb.current.picking || cb.current.dragArea;
      const under = busy ? [] : at3D(e.point);
      if (under.length) {
        m.getCanvas().style.cursor = 'pointer';
        hover.setLngLat(e.lngLat).setHTML(`<b>${esc(under[0].name)}</b><br>${esc(under[0].text)}${under.length > 1 ? `<br>${under.length - 1} more here: click to choose` : ''}`).addTo(m);
        return;
      }
      const hit = m.getLayer('pins') ? m.queryRenderedFeatures(e.point, { layers: interactive }) : [];
      m.getCanvas().style.cursor = busy ? 'crosshair' : hit.length ? 'pointer' : '';
      // Public records carry no tooltip text on the map (tens of thousands of lines); it is built on hover.
      const f = hit.find((h) => h.properties?.tip || refById.current.has(String(h.properties?.id)));
      const tip = f && (f.properties.tip ? String(f.properties.tip) : refTip(refById.current.get(String(f.properties.id))!));
      if (tip && !busy) hover.setLngLat(e.lngLat).setHTML(tip).addTo(m); else hover.remove();
    });
    m.on('mouseout', () => { hover.remove(); setCursor(null); });
    let dragging = -1;
    let suppressClick = false;
    m.on('click', async (e: MapLayerMouseEvent) => {
      const p: LatLng = [e.lngLat.lat, e.lngLat.lng];
      if (suppressClick || cb.current.dragArea) return;
      if (cb.current.draft || cb.current.picking) {
        // While reshaping, clicking a vertex only grabs it; it does not add a point.
        if (cb.current.onDraftMove && m.queryRenderedFeatures(e.point, { layers: ['draft-pts'] }).length) return;
        cb.current.onMapClick(p); return;
      }
      // 3D pipes first: they are drawn over everything at street level.
      const under = at3D(e.point);
      cb.current.onPickStack?.(under);
      if (under.length) { cb.current.onPick({ kind: 'feature', id: under[0].id }); return; }
      const hits = m.queryRenderedFeatures(e.point, { layers: interactive });
      const cl = hits.find((h) => h.layer.id === 'clusters');
      if (cl) {
        const z = await (m.getSource('points') as GeoJSONSource).getClusterExpansionZoom(Number(cl.properties.cluster_id));
        m.easeTo({ center: (cl.geometry as GeoJSON.Point).coordinates as [number, number], zoom: z + 0.5 });
        return;
      }
      const order = ['rs-pt', 'rs-line', 'warn', 'pins', 'struct-pins', 'structs', 'line-hit', 'actual', 'rs-fill', 'poly-fill'];
      const h = hits.sort((a, b) => order.indexOf(a.layer.id) - order.indexOf(b.layer.id))[0];
      if (h?.layer.id.startsWith('rs-')) cb.current.onResearchPick?.(String(h.properties.rid));
      else if (h?.properties?.pick) cb.current.onPick(JSON.parse(String(h.properties.pick)));
      else if (h && refById.current.has(String(h.properties?.id))) cb.current.onPick({ kind: 'feature', id: String(h.properties.id) });
      else { cb.current.onPick(undefined); cb.current.onMapClick(p); }
    });
    // Vertex dragging for the draft (edit shape / move).
    m.on('mousedown', 'draft-pts', (e) => {
      if (!cb.current.onDraftMove) return;
      e.preventDefault();
      dragging = Number(e.features?.[0]?.properties?.i ?? -1);
      m.getCanvas().style.cursor = 'grabbing';
    });
    m.on('touchstart', 'draft-pts', (e) => {
      if (!cb.current.onDraftMove || e.points.length !== 1) return;
      e.preventDefault();
      dragging = Number(e.features?.[0]?.properties?.i ?? -1);
    });
    const moveV = (e: { lngLat: maplibregl.LngLat }) => { if (dragging >= 0) cb.current.onDraftMove?.(dragging, [e.lngLat.lat, e.lngLat.lng]); };
    const endV = () => { if (dragging >= 0) { dragging = -1; m.getCanvas().style.cursor = ''; suppressClick = true; setTimeout(() => { suppressClick = false; }, 50); } };
    m.on('mousemove', moveV); m.on('touchmove', moveV); m.on('mouseup', endV); m.on('touchend', endV);
    // Area selection: press, drag, let go. The outline is drawn straight to the map while dragging.
    const toLatLng = ([x, y]: Px): LatLng => { const l = m.unproject([x, y]); return [l.lat, l.lng]; };
    const startArea = (e: maplibregl.MapMouseEvent | maplibregl.MapTouchEvent) => { e.preventDefault(); hover.remove(); areaDrag.current = { trail: [[e.point.x, e.point.y]], ring: null }; };
    const dragTo = (x: number, y: number) => {
      const d = areaDrag.current;
      if (!d) return;
      const at: Px = [Math.max(0, Math.min(box.clientWidth, x)), Math.max(0, Math.min(box.clientHeight, y))];
      if (cb.current.dragArea === 'free') {
        const last = d.trail[d.trail.length - 1];
        if (Math.hypot(at[0] - last[0], at[1] - last[1]) < 3) return;
        d.trail.push(at);
        d.ring = d.trail.length > 2 ? d.trail : null;
      } else d.ring = Math.abs(at[0] - d.trail[0][0]) >= MIN_DRAG_PX && Math.abs(at[1] - d.trail[0][1]) >= MIN_DRAG_PX ? boxRing(d.trail[0], at) : null;
      const ring = d.ring?.map(toLatLng) ?? null;
      paintArea(m, ring);
      cb.current.onAreaDrag?.(ring ? polygonAreaM2(ring) : null);
    };
    const endArea = (keep: boolean) => {
      const d = areaDrag.current;
      if (!d) return;
      areaDrag.current = null;
      const ring = keep && d.ring ? (cb.current.dragArea === 'free' ? freehandRing(d.trail) : d.ring) : null;
      suppressClick = true; setTimeout(() => { suppressClick = false; }, 50);
      if (ring) cb.current.onAreaDrawn?.(ring.map(toLatLng));
      else { paintArea(m, cb.current.area ?? null); cb.current.onAreaDrag?.(null); }
    };
    m.on('mousedown', (e) => { if (cb.current.dragArea && e.originalEvent.button === 0) startArea(e); });
    // One finger selects; a second finger gives the gesture back to the map (pinch to zoom).
    m.on('touchstart', (e) => { if (!cb.current.dragArea) return; if (e.points.length === 1) startArea(e); else endArea(false); });
    m.on('touchmove', (e) => { if (areaDrag.current && e.points.length === 1) { e.preventDefault(); dragTo(e.point.x, e.point.y); } });
    m.on('touchend', () => endArea(true)); m.on('touchcancel', () => endArea(false));
    // On the window, so a drag that leaves the map or the browser still ends properly.
    const winMove = (e: MouseEvent) => { if (areaDrag.current) { const b = box.getBoundingClientRect(); dragTo(e.clientX - b.left, e.clientY - b.top); } };
    const winUp = () => endArea(true);
    window.addEventListener('mousemove', winMove); window.addEventListener('mouseup', winUp);
    m.on('contextmenu', (e) => { e.preventDefault(); cb.current.onContextMenu([e.lngLat.lat, e.lngLat.lng], { x: e.point.x, y: e.point.y }); });
    m.on('rotate', () => cb.current.onRotate?.(m.getBearing(), m.getPitch()));
    m.on('pitch', () => cb.current.onRotate?.(m.getBearing(), m.getPitch()));
    // Utilities hide and show the moment the street-level scale is crossed, while zooming (not only when it ends).
    const gate = () => {
      const close = utilitiesVisible(m.getCenter().lat, m.getZoom(), closeUp.current);
      if (close === closeUp.current) return;
      closeUp.current = close; showUtilities(close); setStreet(close); cb.current.onCloseUp?.(close);
    };
    const report = () => { const b = m.getBounds(); gate(); cb.current.onViewChange?.([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], m.getZoom(), closeUp.current); };
    // Reported on every move (the page's first jump to the saved or default view included) and once the map has loaded.
    m.on('moveend', report); m.on('load', report);
    m.on('zoom', gate); gate();
    if (cb.current.initialView) setTimeout(report, 0); // the opening view is known now: no need to wait for the base map
    map.current = m;
    if (import.meta.env.DEV) (window as unknown as { __ractifyMap?: maplibregl.Map }).__ractifyMap = m; // for browser tests only
    const ro = new ResizeObserver(() => {
      m.resize();
      if (box.clientWidth && box.clientHeight) { m.setMinZoom(minZoomFor(size())); if (!m.isMoving()) m.jumpTo({ center: m.getCenter() }); } // re-check the view against the new size
    });
    ro.observe(box);
    return () => { window.removeEventListener('mousemove', winMove); window.removeEventListener('mouseup', winUp); ro.disconnect(); hover.remove(); m.remove(); map.current = null; };
  }, []);

  // Basemap: swap the raster source only, so data layers stay put.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    for (const l of m.getStyle().layers.filter((x) => x.id === 'base' || x.id.startsWith('base-ov'))) m.removeLayer(l.id);
    for (const id of Object.keys(m.getStyle().sources).filter((x) => x === 'base' || x.startsWith('base-ov'))) m.removeSource(id);
    const { sources, layers } = baseParts(props.base);
    for (const [id, src] of Object.entries(sources)) m.addSource(id, src);
    // Under the 3D hill shading when it is on, so the shading lies over the imagery.
    const before = m.getLayer(HILL) ? HILL : 'poly-fill';
    for (const l of layers) m.addLayer(l, before);
  }, [props.base, ready]);

  // 3D tilts the map; 2D lays it flat again. When the map is zooming out of 3D range the tilt is eased by lowering the
  // cap each frame, because a second camera animation would stop the zoom the user is making.
  const was3D = useRef(false);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || was3D.current === !!props.threeD) return;
    was3D.current = !!props.threeD;
    if (props.threeD) { tiltCap.current = MAX_PITCH; tilt.current.want = PITCH_3D; m.easeTo({ pitch: PITCH_3D, duration: 600 }); return; }
    const from = m.getPitch(), t0 = performance.now();
    let raf = 0;
    const step = () => { const k = Math.min(1, (performance.now() - t0) / 350); tiltCap.current = from * (1 - k) ** 2; if (k < 1) raf = requestAnimationFrame(step); else if (m.getPitch() > 0 && !m.isMoving()) m.jumpTo({ pitch: 0 }); };
    step();
    if (!m.isMoving()) m.easeTo({ pitch: 0, duration: 350 });
    return () => cancelAnimationFrame(raf);
  }, [props.threeD, ready]);

  // The selected area, and the end of selecting (Escape, Cancel) in the middle of a drag.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    if (!props.dragArea) areaDrag.current = null;
    if (!areaDrag.current) paintArea(m, props.area ?? null);
    m.getCanvas().style.cursor = props.dragArea ? 'crosshair' : '';
  }, [ready, props.area, props.dragArea]);

  // 3D: elevation the whole map is drawn on (records and labels follow the ground), hill shading.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const remove = () => {
      if (m.getTerrain()) m.setTerrain(null);
      if (m.getLayer(HILL)) m.removeLayer(HILL);
      for (const id of [DEM, DEM_HILL]) if (m.getSource(id)) m.removeSource(id);
    };
    if (!props.threeD) { remove(); return; }
    const dem = { type: 'raster-dem' as const, tiles: [TERRAIN.tiles], tileSize: TERRAIN.tileSize, maxzoom: TERRAIN.maxZoom, encoding: TERRAIN.encoding, attribution: TERRAIN.attribution };
    if (!m.getSource(DEM)) m.addSource(DEM, dem);
    // A second source for shading, as MapLibre recommends (terrain and hillshade read tiles at different zooms).
    if (!m.getSource(DEM_HILL)) { const { attribution: _a, ...hill } = dem; m.addSource(DEM_HILL, hill); }
    // Shading directly over the basemap (below map services, drawings and records).
    const firstAboveBase = m.getStyle().layers.find((l) => !(l.id === 'bg' || l.id === 'base' || l.id.startsWith('base-ov')))?.id;
    if (!m.getLayer(HILL)) m.addLayer({ id: HILL, type: 'hillshade', source: DEM_HILL, paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#1f2937', 'hillshade-highlight-color': '#ffffff' } }, firstAboveBase);
    m.setTerrain({ source: DEM, exaggeration: TERRAIN.exaggeration });
  }, [props.threeD, ready]);

  // 3D underground pipes: three.js is loaded only now.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !props.threeD) return;
    let live = true;
    void import('./underground3d').then((mod) => {
      if (!live || m.getLayer(mod.UNDERGROUND_LAYER)) return;
      const layer = new mod.UndergroundLayer({ colorOf: (f) => utilityColor(f) ?? LAYER_BY_ID[f.layer]?.color ?? '#a1a1aa' });
      layer.onChange = (st) => cb.current.onUnderground?.({ ...st });
      ug.current = layer;
      // Over the ground picture, under surface records, so nothing underground covers what stands above it.
      m.addLayer(layer, 'poly-fill');
      setUgReady((n) => n + 1);
    });
    return () => {
      live = false;
      if (ug.current && m.getLayer(ug.current.id)) m.removeLayer(ug.current.id);
      ug.current = null;
      cb.current.onUnderground?.(null);
    };
  }, [props.threeD, ready]);
  useEffect(() => { ug.current?.setData(street ? props.features : [], street ? props.structures : []); }, [props.features, props.structures, ugReady, street]);
  useEffect(() => { ug.current?.setSelected(props.selectedId); }, [props.selectedId, ugReady]);

  // 3D dims the surface a little, so pipes read as lying beneath it; the cutaway dims it (imagery, shading)
  // much further to inspect them.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const on = !!props.cutaway && !!props.threeD;
    ug.current?.setCutaway(on);
    for (const l of m.getStyle().layers) {
      if (l.id === 'base' || l.id.startsWith('base-ov')) m.setPaintProperty(l.id, 'raster-opacity', on ? 0.38 : props.threeD ? 0.78 : 1);
    }
    if (m.getLayer('bg')) m.setPaintProperty('bg', 'background-color', props.threeD ? '#0b0b0d' : '#e8e6e1');
    if (m.getLayer(HILL)) m.setPaintProperty(HILL, 'hillshade-exaggeration', on ? 0.15 : 0.35);
  }, [props.cutaway, props.threeD, props.base, ready, ugReady]);

  // Data.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const { colorMode, opacity, selectedId, selectedConflictId, highlightIds, showProgress } = props;
    // Farther out than street level nothing is handed to the map at all (config/mapVisibility.ts).
    const features = street ? props.features : [], captures = street ? props.captures : [], conflicts = street ? props.conflicts : [];
    const op = (layer: string) => opacity[layer] ?? 1;
    const dark = BASEMAPS.find((b) => b.id === props.base)?.dark ?? false;
    const polys: GeoJSON.Feature[] = [], lines: GeoJSON.Feature[] = [], labels: (LabelSpot & { make: () => GeoJSON.Feature })[] = [], pts: GeoJSON.Feature[] = [], structs: GeoJSON.Feature[] = [], actual: GeoJSON.Feature[] = [];
    refById.current = new Map();
    for (const f of features) {
      if (geometryProblem(f.geometry)) continue; // reported in the Layers panel; never drawn at a wrong place
      // 3D: every utility line is drawn by underground3d.ts (below, over or on the ground), so none of their flat
      // shapes (line, outline, label, midpoint mark, as-built path) are drawn on the surface.
      if (props.threeD && drawsIn3d(f)) continue;
      const def = LAYER_BY_ID[f.layer];
      const sel = f.id === selectedId;
      if (f.reference) refById.current.set(f.id, f);
      const guess = isEstimate(f);
      const tip = f.reference ? undefined : guess ? `<b>${esc(f.name)}</b><br>${ESTIMATE_NOTE}` : `<b>${esc(f.name)}</b><br>${esc(def?.noun ?? '')} · ${VERIFICATION[verificationStatus(f).status].label} · ${CONFIDENCE[f.confidence].label}${f.quality ? ` · ${f.quality.level}` : ''}${f.constructionStatus ? ` · ${CONSTRUCTION[f.constructionStatus].label}` : ''}`;
      const color = colorFor(f, colorMode);
      // Public reference records sit under company records, slightly faded, without the white core of owner records.
      const pub = !!f.reference;
      const props0 = { id: f.id, layer: f.layer, color, casing: casingFor(color, dark), z: (props.groupRank?.[def?.group ?? ''] ?? ORDER[def?.category ?? 'fiber'] ?? 2) + (sel ? 100 : 0) - (guess ? 0.8 : pub ? 0.5 : 0), sel, hl: highlightIds?.has(f.id) ?? false, op: op(f.layer) * (guess ? (isPossible(f) ? 0.55 : 0.85) : pub ? 0.82 : 0.95), util: !!def?.thirdParty && !pub && !guess, dash: fiberDash(f) ?? publicDash(f) ?? DASH[f.confidence] ?? 'solid', wm: fiberWidth(f) * pipeWidth(f) * (guess ? (isHomeLine(f) ? 0.55 : 0.9) : 1), tip, pick: pub ? undefined : JSON.stringify({ kind: 'feature', id: f.id }) };
      const g = f.geometry;
      if (g.kind === 'point') {
        const ring = colorMode === 'layer' ? CONFIDENCE[f.confidence].color : '#18181b';
        (pub && !sel && !props0.hl ? structs : pts).push({ type: 'Feature', properties: { ...props0, icon: `pin|${props0.color}|${ring}|${f.symbol ?? def?.symbol ?? '•'}|${sel ? 1 : 0}` }, geometry: { type: 'Point', coordinates: lngLat(g.at) } });
      } else if (g.kind === 'polygon') {
        polys.push({ type: 'Feature', properties: props0, geometry: { type: 'Polygon', coordinates: [[...g.ring, g.ring[0]].map(lngLat)] } });
      } else {
        const lineOp = showProgress && f.actual ? props0.op * 0.55 : props0.op;
        lines.push({ type: 'Feature', properties: { ...props0, op: lineOp }, geometry: { type: 'LineString', coordinates: g.path.map(lngLat) } });
        const lbl = guess && isHomeLine(f) ? undefined : lineName(f);
        const anchor = lbl ? labelAnchor(g.path) : null;
        if (lbl && anchor) labels.push({ at: anchor.at, z: props0.z, lengthM: pathLengthM(g.path), make: () => ({ type: 'Feature', properties: { lbl, rot: anchor.rot, z: props0.z, op: lineOp, lcolor: mix(color, dark ? '#ffffff' : '#000000', dark ? 0.45 : 0.3), lhalo: dark ? '#0b0b0d' : '#ffffff' }, geometry: { type: 'Point', coordinates: lngLat(anchor.at) } }) });
        if (showProgress && f.actual && f.actual.length > 1) actual.push({ type: 'Feature', properties: { tip: `<b>${esc(f.name)}</b><br>As-built path (field recorded)`, pick: props0.pick }, geometry: { type: 'LineString', coordinates: f.actual.map(lngLat) } });
      }
    }
    for (const c of captures) {
      if (!c.position) continue;
      const ring = c.review === 'approved' ? '#2db35a' : c.review === 'rejected' ? '#71717a' : '#f59e0b';
      const fill = c.type === 'discovery' || c.type === 'damage' ? '#e5262a' : '#27272a';
      pts.push({ type: 'Feature', properties: { id: c.id, layer: 'captures', op: op('captures'), sel: c.id === selectedId, icon: `pin|${fill}|${ring}|◎|${c.id === selectedId ? 1 : 0}`, tip: `<b>Field capture</b><br>${esc(c.type)} · ${esc(c.by)} · ${c.review ?? 'pending'} review`, pick: JSON.stringify({ kind: 'capture', id: c.id }) }, geometry: { type: 'Point', coordinates: lngLat(c.position) } });
    }
    const warn = conflicts.map((c) => {
      const color = c.severity === 'high' ? '#e5262a' : c.severity === 'medium' ? '#f97316' : c.severity === 'low' ? '#eab308' : '#2f6fd0';
      return { type: 'Feature' as const, properties: { icon: `warn|${color}|${c.severity === 'info' ? 'i' : '!'}`, tip: `<b>Potential conflict (${c.severity})</b><br>${esc(c.title)}`, pick: JSON.stringify({ kind: 'conflict', id: c.id }), sel: c.id === selectedConflictId }, geometry: { type: 'Point' as const, coordinates: lngLat(c.at) } };
    });
    (m.getSource('polys') as GeoJSONSource).setData({ type: 'FeatureCollection', features: polys });
    (m.getSource('lines') as GeoJSONSource).setData({ type: 'FeatureCollection', features: lines });
    (m.getSource('labels') as GeoJSONSource).setData({ type: 'FeatureCollection', features: thinLabels(labels).map((l) => l.make()) });
    (m.getSource('actual') as GeoJSONSource).setData({ type: 'FeatureCollection', features: actual });
    (m.getSource('points') as GeoJSONSource).setData({ type: 'FeatureCollection', features: pts });
    (m.getSource('structs') as GeoJSONSource).setData({ type: 'FeatureCollection', features: structs });
    (m.getSource('warn') as GeoJSONSource).setData({ type: 'FeatureCollection', features: warn });
  }, [ready, props.features, props.captures, props.conflicts, props.colorMode, props.opacity, props.selectedId, props.selectedConflictId, props.highlightIds, props.showProgress, props.groupRank, props.base, props.threeD, street]);

  // Map service layers: rebuilt in order above the basemap (also after a basemap change, which re-adds the basemap).
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    for (const l of m.getStyle().layers.filter((x) => x.id.startsWith('ov-'))) m.removeLayer(l.id);
    for (const id of Object.keys(m.getStyle().sources).filter((x) => x.startsWith('ov-'))) m.removeSource(id);
    for (const o of props.overlays ?? []) {
      if (!o.visible) continue;
      const id = `ov-${o.id}`;
      m.addSource(id, { type: 'raster', tiles: [tileTemplate(o)], tileSize: 256, attribution: o.attribution || o.title });
      m.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': o.opacity, 'raster-fade-duration': 0 } }, 'poly-fill');
    }
  }, [ready, props.overlays, props.base]);

  // Georeferenced drawings: signed URLs for the private files, then image sources at the fitted corners.
  const dKey = (props.drawingImages ?? []).map((d) => `${d.id}|${d.corners.flat().join(',')}`).join('\n');
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    let live = true;
    void (async () => {
      const items = await Promise.all((props.drawingImages ?? []).map(async (d) => { try { return { ...d, url: await signedUrl(d.file) }; } catch { return null; } }));
      if (!live) return;
      for (const l of m.getStyle().layers.filter((x) => x.id.startsWith('dwg-'))) m.removeLayer(l.id);
      for (const id of Object.keys(m.getStyle().sources).filter((x) => x.startsWith('dwg-'))) m.removeSource(id);
      for (const d of items) {
        if (!d) continue;
        const id = `dwg-${d.id}`;
        m.addSource(id, { type: 'image', url: d.url, coordinates: d.corners });
        m.addLayer({ id, type: 'raster', source: id, layout: { visibility: closeUp.current ? 'visible' : 'none' }, paint: { 'raster-opacity': 0.7, 'raster-fade-duration': 0 } }, 'poly-fill');
      }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, dKey, props.base]);

  // Spatial query buffer: a line/circle as wide as the buffer at every zoom (pixels per meter double per zoom level).
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const a = props.analysis;
    const fs: GeoJSON.Feature[] = [];
    if (a) {
      const g = a.geometry;
      fs.push({ type: 'Feature', properties: {}, geometry: g.kind === 'point' ? { type: 'Point', coordinates: lngLat(g.at) } : g.kind === 'line' ? { type: 'LineString', coordinates: g.path.map(lngLat) } : { type: 'Polygon', coordinates: [[...g.ring, g.ring[0]].map(lngLat)] } });
      const lat = g.kind === 'point' ? g.at[0] : g.kind === 'line' ? g.path[0][0] : g.ring[0][0];
      const px0 = (a.meters * 512) / (40075016.686 * Math.cos((lat * Math.PI) / 180)); // pixels at zoom 0
      const grow = (k: number): maplibregl.ExpressionSpecification => ['interpolate', ['exponential', 2], ['zoom'], 0, px0 * k, 24, px0 * k * 2 ** 24];
      m.setPaintProperty('qbuf-line', 'line-width', a.meters > 0 ? grow(2) : 0);
      m.setPaintProperty('qbuf-pt', 'circle-radius', a.meters > 0 ? grow(1) : 0);
    }
    (m.getSource('qbuf') as GeoJSONSource).setData({ type: 'FeatureCollection', features: fs });
  }, [ready, props.analysis]);

  // Research agent results.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const fs: GeoJSON.Feature[] = (props.research?.results ?? []).map((r) => {
      const g = r.geometry;
      return {
        type: 'Feature', properties: { rid: r.id, n: r.id.slice(1), focus: r.id === props.research?.focusId, tip: `<b>Research result ${esc(r.id.slice(1))}</b><br>${esc(r.title)}` },
        geometry: g.kind === 'point' ? { type: 'Point', coordinates: lngLat(g.at) } : g.kind === 'line' ? { type: 'LineString', coordinates: g.path.map(lngLat) } : { type: 'Polygon', coordinates: [[...g.ring, g.ring[0]].map(lngLat)] },
      };
    });
    (m.getSource('research') as GeoJSONSource).setData({ type: 'FeatureCollection', features: fs });
  }, [ready, props.research]);

  // The property looked at: a flat outline on the imagery, in 2D and 3D alike.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const x = props.property;
    const fs: GeoJSON.Feature[] = [];
    if (x?.ring) fs.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...x.ring, x.ring[0]].map(lngLat)] } });
    else if (x) fs.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: lngLat(x.at) } });
    for (const l of x?.links ?? []) fs.push({ type: 'Feature', properties: { text: l.text }, geometry: { type: 'LineString', coordinates: [lngLat(l.from), lngLat(l.to)] } });
    (m.getSource('prop') as GeoJSONSource).setData({ type: 'FeatureCollection', features: fs });
  }, [ready, props.property]);

  // Drawing / measuring draft.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const d = props.draft;
    const fs: GeoJSON.Feature[] = [];
    if (d && d.points.length) {
      d.points.forEach((p, i) => fs.push({ type: 'Feature', properties: { i, edit: !!props.onDraftMove }, geometry: { type: 'Point', coordinates: lngLat(p) } }));
      if (d.closed && d.points.length >= 3) fs.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...d.points, d.points[0]].map(lngLat)] } });
      else if (d.points.length > 1) fs.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: d.points.map(lngLat) } });
    }
    (m.getSource('draft') as GeoJSONSource).setData({ type: 'FeatureCollection', features: fs });
  }, [ready, props.draft, !!props.onDraftMove]);

  return (
    <>
      <div ref={el} className="map-canvas" role="application" aria-label="Interactive infrastructure map. Use the search box or the panels to find and select records." />
      <button className="map-coords" aria-live="off" title="Coordinate system of this readout. Click to switch." onClick={() => { const i = COORD_FORMATS.findIndex((x) => x.id === fmt); const next = COORD_FORMATS[(i + 1) % COORD_FORMATS.length].id; setFmt(next); try { localStorage.setItem('gis.coordFormat', next); } catch { /* blocked */ } }}>
        <b>{COORD_FORMATS.find((x) => x.id === fmt)?.label ?? 'WGS 84'}</b>{cursor ? ` · ${formatCoord(cursor, fmt)}` : ''}
      </button>
    </>
  );
});

/** Draws the selected (or being dragged) area. */
function paintArea(m: maplibregl.Map, ring: LatLng[] | null) {
  (m.getSource('area') as GeoJSONSource | undefined)?.setData(ring && ring.length > 2 ? { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]].map(lngLat)] } } : EMPTY);
}

function esc(s: string) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }

