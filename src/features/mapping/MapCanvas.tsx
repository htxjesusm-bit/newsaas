/// <reference types="geojson" />
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, MapLayerMouseEvent, StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { TILES, type BaseMapId } from '@/config/map';
import type { FieldCapture, GisFeature, LatLng } from '@/core/gis/types';
import { CONFIDENCE, CONSTRUCTION, LAYER_BY_ID, QUALITY } from '@/core/gis/meta';
import type { Conflict } from '@/core/gis/conflicts';

// The worker file is served as its own asset so it loads in development and production builds alike.
maplibregl.setWorkerUrl(workerUrl);

export interface MapHandle {
  flyTo: (c: LatLng, zoom?: number) => void;
  fit: (pts: LatLng[]) => void;
  view: () => { center: LatLng; zoom: number; bearing: number; pitch: number };
  setView: (c: LatLng, zoom: number, bearing?: number, pitch?: number) => void;
  setPitch: (p: number) => void;
  resetNorth: () => void;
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
  onMapClick: (p: LatLng) => void;
  onContextMenu: (p: LatLng, screen: { x: number; y: number }) => void;
  onRotate?: (bearing: number, pitch: number) => void;
}

const SEL = '#e5262a';
const HL = '#22d3ee';
const lngLat = (p: LatLng): [number, number] => [p[1], p[0]];
const DASH: Record<string, 'solid' | 'dash' | 'dot' | 'dashdot'> = { recorded: 'solid', field_verified: 'solid', proposed: 'dash', estimated: 'dot', unknown: 'dot', outdated: 'dashdot' };

function colorFor(f: GisFeature, mode: ColorMode): string {
  if (mode === 'status') return f.constructionStatus ? CONSTRUCTION[f.constructionStatus].color : f.thirdParty ? '#52525b' : '#a1a1aa';
  if (mode === 'quality') return f.quality ? QUALITY[f.quality.level].color : '#52525b';
  return LAYER_BY_ID[f.layer]?.color ?? '#a1a1aa';
}

/** Draws pin, warning and cluster images on demand (no external sprite or font server needed). */
function drawImage(id: string): { width: number; height: number; data: Uint8ClampedArray } | null {
  const [kind, a, b, c, d] = id.split('|');
  const ratio = 2;
  const size = (kind === 'cl' ? 40 : kind === 'warn' ? 30 : 26) * ratio;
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
    g.fillStyle = 'rgba(47,111,208,.28)'; g.beginPath(); g.arc(r, r, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#111827'; g.beginPath(); g.arc(r, r, r - 5 * ratio, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2f6fd0'; g.lineWidth = 2 * ratio; g.stroke();
    g.fillStyle = '#fff'; g.font = `700 ${12 * ratio}px Inter, system-ui, sans-serif`; g.fillText(a, r, r + ratio * 0.5);
  } else return null;
  const img = g.getImageData(0, 0, size, size);
  return { width: size, height: size, data: img.data };
}

function baseStyle(base: BaseMapId): StyleSpecification {
  const t = TILES[base];
  return {
    version: 8,
    sources: { base: { type: 'raster', tiles: [t.url.replace('{s}', 'a')], tileSize: t.tileSize ?? 256, maxzoom: t.maxZoom, attribution: t.attribution } },
    layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#0b0b0c' } }, { id: 'base', type: 'raster', source: 'base' }],
  };
}

const EMPTY = { type: 'FeatureCollection' as const, features: [] as GeoJSON.Feature[] };

export const MapCanvas = forwardRef<MapHandle, Props>(function MapCanvas(props, ref) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const [cursor, setCursor] = useState<LatLng | null>(null);
  const cb = useRef(props);
  cb.current = props;

  useImperativeHandle(ref, () => ({
    flyTo: (c, zoom) => map.current?.flyTo({ center: lngLat(c), zoom: zoom ?? Math.max(map.current.getZoom(), 17), duration: 700 }),
    fit: (pts) => {
      if (!pts.length || !map.current) return;
      const b = new maplibregl.LngLatBounds(lngLat(pts[0]), lngLat(pts[0]));
      pts.forEach((p) => b.extend(lngLat(p)));
      map.current.fitBounds(b, { padding: 60, maxZoom: 17, duration: 600 });
    },
    view: () => { const m = map.current!; const c = m.getCenter(); return { center: [c.lat, c.lng], zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch() }; },
    setView: (c, zoom, bearing = 0, pitch = 0) => map.current?.jumpTo({ center: lngLat(c), zoom, bearing, pitch }),
    setPitch: (p) => map.current?.easeTo({ pitch: p, duration: 500 }),
    resetNorth: () => map.current?.easeTo({ bearing: 0, pitch: 0, duration: 500 }),
  }), []);

  // Create the map once.
  useEffect(() => {
    const m = new maplibregl.Map({
      container: el.current!, style: baseStyle(cb.current.base), center: [-95.6, 30.0], zoom: 9, maxPitch: 70,
      attributionControl: { compact: true }, doubleClickZoom: false, dragRotate: true, touchPitch: true,
    });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true }), 'top-right');
    m.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true, showAccuracyCircle: true }), 'top-right');
    m.addControl(new maplibregl.ScaleControl({ unit: 'imperial', maxWidth: 120 }), 'bottom-left');
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 120 }), 'bottom-left');
    m.on('styleimagemissing', (e) => { const img = drawImage(e.id); if (img && !m.hasImage(e.id)) m.addImage(e.id, img, { pixelRatio: 2 }); });
    m.on('load', () => {
      m.addSource('polys', { type: 'geojson', data: EMPTY });
      m.addSource('lines', { type: 'geojson', data: EMPTY });
      m.addSource('actual', { type: 'geojson', data: EMPTY });
      m.addSource('points', { type: 'geojson', data: EMPTY, cluster: true, clusterRadius: 44, clusterMaxZoom: 16 });
      m.addSource('warn', { type: 'geojson', data: EMPTY });
      m.addSource('draft', { type: 'geojson', data: EMPTY });
      m.addLayer({ id: 'poly-fill', type: 'fill', source: 'polys', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['*', 0.12, ['get', 'op']] } });
      m.addLayer({ id: 'poly-line', type: 'line', source: 'polys', paint: { 'line-color': ['case', ['get', 'sel'], SEL, ['get', 'color']], 'line-width': ['case', ['get', 'sel'], 3.5, 2], 'line-opacity': ['get', 'op'], 'line-dasharray': [3, 2] } });
      m.addLayer({ id: 'line-hl', type: 'line', source: 'lines', filter: ['==', ['get', 'hl'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': HL, 'line-width': 12, 'line-opacity': 0.55 } });
      m.addLayer({ id: 'line-sel', type: 'line', source: 'lines', filter: ['==', ['get', 'sel'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': SEL, 'line-width': 10, 'line-opacity': 0.75 } });
      m.addLayer({ id: 'line-casing', type: 'line', source: 'lines', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#000', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 18, 7], 'line-opacity': ['*', 0.35, ['get', 'op']] } });
      const widths: maplibregl.ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 10, ['case', ['get', 'util'], 1.2, 1.6], 18, ['case', ['get', 'util'], 3.5, 4.5]];
      for (const [k, dash] of [['solid', undefined], ['dash', [2.5, 1.6]], ['dot', [0.6, 1.6]], ['dashdot', [3, 1.2, 0.6, 1.2]]] as const) {
        m.addLayer({ id: `line-${k}`, type: 'line', source: 'lines', filter: ['==', ['get', 'dash'], k], layout: { 'line-cap': dash ? 'butt' : 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': widths, 'line-opacity': ['get', 'op'], ...(dash ? { 'line-dasharray': [...dash] } : {}) } });
      }
      m.addLayer({ id: 'line-hit', type: 'line', source: 'lines', paint: { 'line-color': '#000', 'line-width': 16, 'line-opacity': 0 } });
      m.addLayer({ id: 'actual', type: 'line', source: 'actual', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2db35a', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 18, 6], 'line-opacity': 0.95 } });
      m.addLayer({ id: 'clusters', type: 'symbol', source: 'points', filter: ['has', 'point_count'], layout: { 'icon-image': ['concat', 'cl|', ['get', 'point_count_abbreviated']], 'icon-allow-overlap': true } });
      m.addLayer({ id: 'pins', type: 'symbol', source: 'points', filter: ['!', ['has', 'point_count']], layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['case', ['get', 'sel'], 1, 0] }, paint: { 'icon-opacity': ['get', 'op'] } });
      m.addLayer({ id: 'warn', type: 'symbol', source: 'warn', layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
      m.addLayer({ id: 'draft-fill', type: 'fill', source: 'draft', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#2f6fd0', 'fill-opacity': 0.15 } });
      m.addLayer({ id: 'draft-line', type: 'line', source: 'draft', filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': '#60a5fa', 'line-width': 3, 'line-dasharray': [2, 1.5] } });
      m.addLayer({ id: 'draft-pts', type: 'circle', source: 'draft', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#fff', 'circle-stroke-color': '#2f6fd0', 'circle-stroke-width': 2 } });
      setReady(true);
    });

    const hover = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'gis-tip', offset: 12 });
    const interactive = ['pins', 'line-hit', 'poly-fill', 'warn', 'clusters', 'actual'];
    m.on('mousemove', (e) => {
      setCursor([e.lngLat.lat, e.lngLat.lng]);
      const hit = m.getLayer('pins') ? m.queryRenderedFeatures(e.point, { layers: interactive }) : [];
      const busy = cb.current.draft || cb.current.picking;
      m.getCanvas().style.cursor = busy ? 'crosshair' : hit.length ? 'pointer' : '';
      const f = hit.find((h) => h.properties?.tip);
      if (f && !busy) hover.setLngLat(e.lngLat).setHTML(String(f.properties.tip)).addTo(m); else hover.remove();
    });
    m.on('mouseout', () => { hover.remove(); setCursor(null); });
    m.on('click', async (e: MapLayerMouseEvent) => {
      const p: LatLng = [e.lngLat.lat, e.lngLat.lng];
      if (cb.current.draft || cb.current.picking) { cb.current.onMapClick(p); return; }
      const hits = m.queryRenderedFeatures(e.point, { layers: interactive });
      const cl = hits.find((h) => h.layer.id === 'clusters');
      if (cl) {
        const z = await (m.getSource('points') as GeoJSONSource).getClusterExpansionZoom(Number(cl.properties.cluster_id));
        m.easeTo({ center: (cl.geometry as GeoJSON.Point).coordinates as [number, number], zoom: z + 0.5 });
        return;
      }
      const order = ['warn', 'pins', 'line-hit', 'actual', 'poly-fill'];
      const h = hits.sort((a, b) => order.indexOf(a.layer.id) - order.indexOf(b.layer.id))[0];
      if (h?.properties?.pick) cb.current.onPick(JSON.parse(String(h.properties.pick)));
      else { cb.current.onPick(undefined); cb.current.onMapClick(p); }
    });
    m.on('contextmenu', (e) => { e.preventDefault(); cb.current.onContextMenu([e.lngLat.lat, e.lngLat.lng], { x: e.point.x, y: e.point.y }); });
    m.on('rotate', () => cb.current.onRotate?.(m.getBearing(), m.getPitch()));
    m.on('pitch', () => cb.current.onRotate?.(m.getBearing(), m.getPitch()));
    map.current = m;
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current!);
    return () => { ro.disconnect(); hover.remove(); m.remove(); map.current = null; };
  }, []);

  // Basemap: swap the raster source only, so data layers stay put.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const t = TILES[props.base];
    if (m.getLayer('base')) m.removeLayer('base');
    if (m.getSource('base')) m.removeSource('base');
    m.addSource('base', { type: 'raster', tiles: [t.url.replace('{s}', 'a')], tileSize: t.tileSize ?? 256, maxzoom: t.maxZoom, attribution: t.attribution });
    m.addLayer({ id: 'base', type: 'raster', source: 'base' }, 'poly-fill');
  }, [props.base, ready]);

  // Data.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const { features, captures, conflicts, colorMode, opacity, selectedId, selectedConflictId, highlightIds, showProgress } = props;
    const op = (layer: string) => opacity[layer] ?? 1;
    const polys: GeoJSON.Feature[] = [], lines: GeoJSON.Feature[] = [], pts: GeoJSON.Feature[] = [], actual: GeoJSON.Feature[] = [];
    for (const f of features) {
      const def = LAYER_BY_ID[f.layer];
      const sel = f.id === selectedId;
      const tip = `<b>${esc(f.name)}</b><br>${esc(def?.noun ?? '')} · ${CONFIDENCE[f.confidence].label}${f.quality ? ` · ${f.quality.level}` : ''}${f.constructionStatus ? ` · ${CONSTRUCTION[f.constructionStatus].label}` : ''}`;
      const props0 = { id: f.id, layer: f.layer, color: colorFor(f, colorMode), sel, hl: highlightIds?.has(f.id) ?? false, op: op(f.layer), util: !!def?.thirdParty, dash: DASH[f.confidence] ?? 'solid', tip, pick: JSON.stringify({ kind: 'feature', id: f.id }) };
      const g = f.geometry;
      if (g.kind === 'point') {
        const ring = colorMode === 'layer' ? CONFIDENCE[f.confidence].color : '#18181b';
        pts.push({ type: 'Feature', properties: { ...props0, icon: `pin|${props0.color}|${ring}|${def?.symbol ?? '•'}|${sel ? 1 : 0}` }, geometry: { type: 'Point', coordinates: lngLat(g.at) } });
      } else if (g.kind === 'polygon') {
        polys.push({ type: 'Feature', properties: props0, geometry: { type: 'Polygon', coordinates: [[...g.ring, g.ring[0]].map(lngLat)] } });
      } else {
        lines.push({ type: 'Feature', properties: { ...props0, op: showProgress && f.actual ? op(f.layer) * 0.55 : op(f.layer) }, geometry: { type: 'LineString', coordinates: g.path.map(lngLat) } });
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
    (m.getSource('actual') as GeoJSONSource).setData({ type: 'FeatureCollection', features: actual });
    (m.getSource('points') as GeoJSONSource).setData({ type: 'FeatureCollection', features: pts });
    (m.getSource('warn') as GeoJSONSource).setData({ type: 'FeatureCollection', features: warn });
  }, [ready, props.features, props.captures, props.conflicts, props.colorMode, props.opacity, props.selectedId, props.selectedConflictId, props.highlightIds, props.showProgress]);

  // Drawing / measuring draft.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const d = props.draft;
    const fs: GeoJSON.Feature[] = [];
    if (d && d.points.length) {
      d.points.forEach((p) => fs.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: lngLat(p) } }));
      if (d.closed && d.points.length >= 3) fs.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...d.points, d.points[0]].map(lngLat)] } });
      else if (d.points.length > 1) fs.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: d.points.map(lngLat) } });
    }
    (m.getSource('draft') as GeoJSONSource).setData({ type: 'FeatureCollection', features: fs });
  }, [ready, props.draft]);

  return (
    <>
      <div ref={el} className="map-canvas" role="application" aria-label="Interactive infrastructure map. Use the search box or the panels to find and select records." />
      <div className="map-coords" aria-live="off">{cursor ? `${cursor[0].toFixed(6)}, ${cursor[1].toFixed(6)}` : 'WGS 84'}</div>
    </>
  );
});

function esc(s: string) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }
