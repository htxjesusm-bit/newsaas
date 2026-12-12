import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { BaseMap, FieldCapture, GisFeature, LatLng } from '@/core/gis/types';
import { CONFIDENCE, LAYER_BY_ID } from '@/core/gis/meta';
import { geometryPoints, nearestPointOn, type Conflict } from '@/core/gis/geo';

export interface MapHandle {
  flyTo: (c: LatLng, zoom?: number) => void;
  fit: (pts: LatLng[]) => void;
  view: () => { center: LatLng; zoom: number };
  setView: (c: LatLng, zoom: number) => void;
}

interface Props {
  features: GisFeature[];
  captures: FieldCapture[];
  base: BaseMap;
  selectedId?: string;
  /** Feature ids to emphasize, e.g. a traced fiber path. */
  highlightIds?: Set<string>;
  showProgress: boolean;
  conflicts: Conflict[];
  showConflicts: boolean;
  draft: { points: LatLng[]; closed: boolean } | null;
  picking: boolean;
  onSelect: (id: string | undefined) => void;
  onMapClick: (p: LatLng) => void;
  onMapDblClick: () => void;
}

const SYMBOL: Record<string, string> = { pole: 'P', handhole: 'H', vault: 'V', cabinet: 'C', splice_closure: 'S', captures: '◎' };
const DASH: Record<string, string | undefined> = { proposed: '8 6', estimated: '2 6', outdated: '10 4 2 4', unknown: '1 8' };

const TILES = {
  street: { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '© OpenStreetMap contributors', maxZoom: 19 },
  satellite: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', attribution: 'Imagery © Esri, Maxar, Earthstar Geographics', maxZoom: 19 },
} as const;

const pin = (symbol: string, color: string, ring: string, selected: boolean) =>
  L.divIcon({ className: 'gis-pin-wrap', iconSize: [26, 26], iconAnchor: [13, 13], html: `<span class="gis-pin${selected ? ' is-selected' : ''}" style="--pin:${color};--ring:${ring}">${symbol}</span>` });

export const MapCanvas = forwardRef<MapHandle, Props>(function MapCanvas(props, ref) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const tile = useRef<L.TileLayer | null>(null);
  const data = useRef<L.LayerGroup | null>(null);
  const draw = useRef<L.LayerGroup | null>(null);
  const cb = useRef(props);
  cb.current = props;

  useImperativeHandle(ref, () => ({
    flyTo: (c, zoom) => map.current?.flyTo(c, zoom ?? Math.max(map.current.getZoom(), 17), { duration: 0.6 }),
    fit: (pts) => { if (pts.length) map.current?.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 17 }); },
    view: () => { const m = map.current!; const c = m.getCenter(); return { center: [c.lat, c.lng], zoom: m.getZoom() }; },
    setView: (c, z) => map.current?.setView(c, z),
  }), []);

  useEffect(() => {
    const m = L.map(el.current!, { center: [30.0, -95.6], zoom: 9, zoomControl: false, doubleClickZoom: false });
    L.control.zoom({ position: 'topright' }).addTo(m);
    L.control.scale({ position: 'bottomleft', imperial: true, metric: true }).addTo(m);
    data.current = L.layerGroup().addTo(m);
    draw.current = L.layerGroup().addTo(m);
    m.on('click', (e) => cb.current.onMapClick([e.latlng.lat, e.latlng.lng]));
    m.on('dblclick', () => cb.current.onMapDblClick());
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current!);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current!;
    tile.current?.remove();
    const t = TILES[props.base];
    tile.current = L.tileLayer(t.url, { attribution: t.attribution, maxZoom: t.maxZoom }).addTo(m);
    tile.current.bringToBack();
  }, [props.base]);

  useEffect(() => { el.current?.classList.toggle('is-crosshair', props.picking || !!props.draft); }, [props.picking, props.draft]);

  useEffect(() => {
    const g = data.current!;
    g.clearLayers();
    const { features, captures, selectedId, onSelect } = cb.current;
    const select = (id: string) => (e: L.LeafletMouseEvent) => {
      L.DomEvent.stopPropagation(e);
      // While drawing, measuring or picking a location, clicks on objects add points instead of selecting.
      if (cb.current.draft || cb.current.picking) cb.current.onMapClick([e.latlng.lat, e.latlng.lng]);
      else onSelect(id);
    };

    for (const f of features) {
      const layer = LAYER_BY_ID[f.layer];
      const conf = CONFIDENCE[f.confidence];
      const sel = f.id === selectedId;
      const g0 = f.geometry;
      if (g0.kind === 'point') {
        if (cb.current.highlightIds?.has(f.id)) L.circleMarker(g0.at, { radius: 22, color: '#06b6d4', weight: 4, fillColor: '#06b6d4', fillOpacity: 0.15 }).addTo(g);
        L.marker(g0.at, { icon: pin(SYMBOL[f.layer] ?? '•', layer.color, conf.color, sel), keyboard: true, title: `${f.name} (${conf.label})` }).on('click', select(f.id)).addTo(g);
      } else if (g0.kind === 'polygon') {
        L.polygon(g0.ring, { color: layer.color, weight: sel ? 4 : 2, fillOpacity: 0.05, dashArray: DASH[f.confidence] }).on('click', select(f.id)).addTo(g);
      } else {
        const hasActual = !!f.actual && cb.current.showProgress;
        const opacity = f.confidence === 'outdated' || f.confidence === 'unknown' ? 0.6 : hasActual ? 0.55 : 0.95;
        if (sel) L.polyline(g0.path, { color: '#facc15', weight: 11, opacity: 0.55 }).addTo(g);
        if (cb.current.highlightIds?.has(f.id)) L.polyline(g0.path, { color: '#06b6d4', weight: 12, opacity: 0.6 }).addTo(g);
        L.polyline(g0.path, { color: layer.color, weight: f.layer === 'utility' ? 3 : 4, opacity, dashArray: DASH[f.confidence] }).addTo(g);
        if (hasActual) L.polyline(f.actual!, { color: LAYER_BY_ID.progress.color, weight: 5, opacity: 0.95 }).on('click', select(f.id)).addTo(g);
        L.polyline(g0.path, { color: '#000', weight: 16, opacity: 0, className: 'gis-hit' }).on('click', select(f.id)).bindTooltip(`${f.name} · ${conf.label}`, { sticky: true }).addTo(g);
      }
    }
    for (const c of captures) {
      if (!c.position) continue;
      L.marker(c.position, { icon: pin('◎', '#0f172a', c.type === 'discovery' ? '#d97706' : '#64748b', false), title: `Field capture: ${c.type}` })
        .bindTooltip(`${c.type === 'discovery' ? 'Unverified discovery' : 'Field capture'} (session only)`).addTo(g);
    }
    if (cb.current.showConflicts) {
      for (const c of cb.current.conflicts) {
        if (!features.some((f) => f.id === c.design.id) || !features.some((f) => f.id === c.utility.id)) continue;
        const at = nearestPointOn(geometryPoints(c.design.geometry), geometryPoints(c.utility.geometry));
        const color = c.level === 'high' ? '#dc2626' : c.level === 'medium' ? '#ea580c' : '#ca8a04';
        L.marker(at, { icon: L.divIcon({ className: 'gis-pin-wrap', iconSize: [30, 30], iconAnchor: [15, 15], html: `<span class="gis-warn" style="--w:${color}">!</span>` }), title: `Possible conflict: ${c.design.name} and ${c.utility.name}` })
          .on('click', select(c.design.id)).addTo(g);
      }
    }
  }, [props.features, props.captures, props.selectedId, props.showProgress, props.conflicts, props.showConflicts, props.highlightIds]);

  useEffect(() => {
    const g = draw.current!;
    g.clearLayers();
    const d = props.draft;
    if (!d || d.points.length === 0) return;
    if (d.closed && d.points.length >= 3) L.polygon(d.points, { color: '#2563eb', weight: 3, dashArray: '6 6', fillOpacity: 0.12 }).addTo(g);
    else if (d.points.length > 1) L.polyline(d.points, { color: '#2563eb', weight: 3, dashArray: '6 6' }).addTo(g);
    d.points.forEach((p) => L.circleMarker(p, { radius: 5, color: '#2563eb', fillColor: '#fff', fillOpacity: 1, weight: 2 }).addTo(g));
  }, [props.draft]);

  return <div ref={el} className="map-canvas" role="application" aria-label="Interactive map" />;
});
