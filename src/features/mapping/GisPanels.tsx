import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Eye, EyeOff, Plus, Search, Trash2, X } from 'lucide-react';
import { toCSV, toGeoJSON, withinDistance, type QueryHit, type Relation } from '@/core/gis/analysis';
import { recordOrigin } from '@/core/gis/filters';
import { formatLength, M_TO_FT } from '@/core/gis/geo';
import { LAYER_BY_ID } from '@/core/gis/meta';
import { checkServiceUrl, fetchWmsLayers, OverlayError, type MapOverlay, type OverlayKind, type ServiceLayer } from '@/core/gis/overlays';
import type { Geometry, GisFeature, LatLng } from '@/core/gis/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { uid } from '@/core/ids';
import type { AreaControl, Tool } from './ToolsPanel';

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');

const ORIGIN_SHORT: Record<string, { label: string; tone: 'success' | 'info' | 'warning' | 'neutral' }> = {
  field_verified: { label: 'Field verified', tone: 'success' }, asbuilt: { label: 'As-built', tone: 'info' }, customer: { label: 'Owner provided', tone: 'info' },
  inferred: { label: 'Inferred', tone: 'warning' }, company: { label: 'Company record', tone: 'neutral' }, official_record: { label: 'Public record', tone: 'info' }, company_gis: { label: 'GIS Cloud', tone: 'info' },
  regional_dataset: { label: 'Public dataset', tone: 'neutral' }, community: { label: 'OpenStreetMap', tone: 'warning' }, discovered: { label: 'Discovered layer', tone: 'warning' },
};
export const OriginBadge = ({ f }: { f: GisFeature }) => { const o = ORIGIN_SHORT[recordOrigin(f)] ?? { label: recordOrigin(f), tone: 'neutral' as const }; return <Badge tone={o.tone}>{o.label}</Badge>; };

const REL: Record<Relation, string> = { crosses: 'Crosses or touches', inside: 'Inside the area', contains: 'Surrounds it', within: 'Within distance' };

// ---------------------------------------------------------------- Analyze

export function AnalysisPanel({ tool, setTool, selected, shown, loaded, onResult, onSelect, onFit, area, areaRun }: {
  tool: Tool; setTool: (t: Tool) => void;
  /** The selected record, usable as the query shape. */
  selected?: GisFeature;
  /** Records drawn on the map now (layers and filters applied), and everything loaded (incl. hidden layers). */
  shown: GisFeature[]; loaded: GisFeature[];
  onResult: (r: { geometry: Geometry; meters: number; ids: string[] } | null) => void;
  onSelect: (id: string) => void; onFit: (pts: LatLng[]) => void;
  area: AreaControl;
  /** Changes when the user asks, on the map, to find what is in the selected area. */
  areaRun: number;
}) {
  const [dist, setDist] = useState('10');
  const [unit, setUnit] = useState<'ft' | 'm'>('ft');
  const [scope, setScope] = useState<'shown' | 'loaded'>('shown');
  const [run, setRun] = useState<{ geometry: Geometry; meters: number; label: string; exclude?: string; area?: boolean } | null>(null);
  const meters = Math.max(0, Number(dist) || 0) / (unit === 'ft' ? M_TO_FT : 1);
  const drawing = tool.mode === 'query';
  const pts = drawing ? tool.points : [];
  const minPts = drawing ? (tool.shape === 'point' ? 1 : 2) : 0;

  const hits: QueryHit[] = useMemo(() => (run ? withinDistance(run.geometry, scope === 'shown' ? shown : loaded, run.meters, run.exclude) : []), [run, scope, shown, loaded]);
  const byLayer = useMemo(() => { const m = new Map<string, number>(); for (const h of hits) m.set(h.feature.layer, (m.get(h.feature.layer) ?? 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1]); }, [hits]);

  const go = (geometry: Geometry, label: string, exclude?: string) => setRun({ geometry, meters, label, exclude });
  // Everything in the selected area: asked for on the map (areaRun) or here. A new selection updates the results.
  const runArea = () => area.ring && setRun({ geometry: { kind: 'polygon', ring: area.ring }, meters: 0, label: 'the selected area', area: true });
  const asked = useRef(0);
  useEffect(() => { if (areaRun && areaRun !== asked.current) { asked.current = areaRun; runArea(); } }, [areaRun]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (run?.area) { if (area.ring) runArea(); else setRun(null); } }, [area.ring]); // eslint-disable-line react-hooks/exhaustive-deps
  // Keep the map (buffer and highlighted results) in step with the results, also when the scope or loaded records change.
  useEffect(() => { onResult(run ? { geometry: run.geometry, meters: run.meters, ids: hits.map((h) => h.feature.id) } : null); }, [run, hits]); // eslint-disable-line react-hooks/exhaustive-deps
  const finishDrawing = () => {
    if (tool.mode !== 'query' || pts.length < minPts) return;
    const g: Geometry = tool.shape === 'point' ? { kind: 'point', at: pts[pts.length - 1] } : { kind: 'line', path: pts };
    setTool({ mode: 'none' });
    go(g, tool.shape === 'point' ? 'a point on the map' : 'a drawn line');
  };
  const clear = () => { setRun(null); if (drawing) setTool({ mode: 'none' }); };
  const extra = (f: GisFeature) => { const h = hits.find((x) => x.feature.id === f.id); return { distance_m: h ? Math.round(h.distanceM * 1000) / 1000 : null, relation: h?.relation ? REL[h.relation] : 'Within distance', query: run?.label ?? '' }; };

  return (
    <div className="gstack">
      <p className="gsub">Find recorded utilities in an area, or within a distance of a route, point or record. Distances are between <b>recorded positions</b>; results are potential conflicts to check, not confirmed ones.</p>
      <section>
        <h4 className="gh">1. Distance</h4>
        <div className="grow-row">
          <label className="gfield gfield--inline">Within<input className="input" type="number" min={0} step={1} value={dist} onChange={(e) => setDist(e.target.value)} aria-label="Search distance" style={{ width: 90 }} /></label>
          <div className="gseg" role="group" aria-label="Distance unit">{(['ft', 'm'] as const).map((u) => <button key={u} aria-pressed={unit === u} className={unit === u ? 'is-on' : ''} onClick={() => setUnit(u)}>{u}</button>)}</div>
        </div>
        <p className="gsub">0 finds only records that cross, touch or lie inside the shape.</p>
      </section>
      <section>
        <h4 className="gh">2. Search in</h4>
        <div className="gseg" role="group" aria-label="Search in">
          <button aria-pressed={scope === 'shown'} className={scope === 'shown' ? 'is-on' : ''} onClick={() => setScope('shown')}>Layers on the map</button>
          <button aria-pressed={scope === 'loaded'} className={scope === 'loaded' ? 'is-on' : ''} onClick={() => setScope('loaded')}>All loaded records</button>
        </div>
        <p className="gsub">{scope === 'shown' ? `${shown.length.toLocaleString()} records: the layers and filters you have on.` : `${loaded.length.toLocaleString()} records, including hidden layers. Public records count only where they are loaded (the area on screen).`}</p>
      </section>
      <section>
        <h4 className="gh">3. Around what</h4>
        <div className="gbtns">
          <Button size="sm" variant="secondary" disabled={!selected} title={selected ? undefined : 'Select a record on the map first'} onClick={() => selected && go(selected.geometry, selected.name, selected.id)}>Selected record{selected ? `: ${selected.name}` : ''}</Button>
        </div>
        <div className="gbtns">
          {area.ring
            ? <Button size="sm" variant="primary" onClick={runArea}>In the selected area</Button>
            : <Button size="sm" variant={area.selecting ? 'primary' : 'secondary'} onClick={area.selecting ? area.cancel : area.start}>{area.selecting ? 'Cancel selecting' : 'Select an area'}</Button>}
          {(['line', 'point'] as const).map((sh) => (
            <Button key={sh} size="sm" variant={drawing && tool.shape === sh ? 'primary' : 'secondary'} onClick={() => setTool({ mode: 'query', shape: sh, points: [] })}>{sh === 'line' ? 'Draw a route' : 'Pick a point'}</Button>
          ))}
        </div>
        {drawing && (
          <div className="gdraft">
            <p role="status">{tool.shape === 'point' ? (pts.length ? 'Point placed.' : 'Click the map.') : `${pts.length} point${pts.length === 1 ? '' : 's'} · click the map to add`}</p>
            <div className="gbtns">
              <Button size="sm" variant="primary" icon={<Search size={14} />} disabled={pts.length < minPts} onClick={finishDrawing}>Find records</Button>
              {tool.shape !== 'point' && <Button size="sm" disabled={!pts.length} onClick={() => setTool({ ...tool, points: pts.slice(0, -1) })}>Undo point</Button>}
              <Button size="sm" icon={<X size={14} />} onClick={() => setTool({ mode: 'none' })}>Cancel</Button>
            </div>
          </div>
        )}
      </section>

      {run && (
        <section aria-label="Analysis results">
          <div className="ghead-row"><h4 className="gh">{hits.length.toLocaleString()} record{hits.length === 1 ? '' : 's'} {run.area && !run.meters ? 'in the selected area' : `within ${formatLength(run.meters)} of ${run.label}`}</h4><button className="glink" onClick={clear}>Clear</button></div>
          {byLayer.length > 0 && <p className="gsub">{byLayer.map(([l, n]) => `${LAYER_BY_ID[l as keyof typeof LAYER_BY_ID]?.label ?? l} ${n}`).join(' · ')}</p>}
          {hits.length === 0 ? <p className="gempty">No records found. This does not mean the area is clear: only records loaded in Ractify are searched. Call 811 before digging.</p> : (
            <>
              <div className="gbtns">
                <Button size="sm" icon={<Download size={14} />} onClick={() => download(`ractify-analysis-${stamp()}.geojson`, JSON.stringify(toGeoJSON(hits.map((h) => h.feature), extra), null, 1), 'application/geo+json')}>GeoJSON</Button>
                <Button size="sm" icon={<Download size={14} />} onClick={() => download(`ractify-analysis-${stamp()}.csv`, toCSV(hits.map((h) => h.feature), extra), 'text/csv')}>CSV</Button>
                <Button size="sm" onClick={() => onFit(hits.flatMap((h) => (h.feature.geometry.kind === 'point' ? [h.feature.geometry.at] : h.feature.geometry.kind === 'line' ? h.feature.geometry.path : h.feature.geometry.ring)))}>Zoom to results</Button>
              </div>
              <ul className="ganal">
                {hits.slice(0, 300).map((h) => (
                  <li key={h.feature.id}>
                    <button className="ganal__i" onClick={() => onSelect(h.feature.id)}>
                      <span><b>{h.feature.name}</b><span className="gsub block">{LAYER_BY_ID[h.feature.layer]?.noun ?? h.feature.layer} · {h.feature.reference ? h.feature.reference.provider : h.feature.source}</span></span>
                      <span className="ganal__d">{h.relation ? REL[h.relation] : formatLength(h.distanceM)}<OriginBadge f={h.feature} /></span>
                    </button>
                  </li>
                ))}
              </ul>
              {hits.length > 300 && <p className="gsub">Showing the nearest 300. Export includes all {hits.length.toLocaleString()}.</p>}
            </>
          )}
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Map service layers

const KIND_LABEL: Record<OverlayKind, string> = { wms: 'WMS', xyz: 'WMTS / XYZ tiles', arcgis: 'ArcGIS map service' };

export function OverlaysSection({ overlays, setOverlays, canEdit }: { overlays: MapOverlay[]; setOverlays: (o: MapOverlay[]) => void; canEdit: boolean }) {
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<OverlayKind>('wms');
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [layers, setLayers] = useState('');
  const [found, setFound] = useState<ServiceLayer[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const patch = (id: string, p: Partial<MapOverlay>) => setOverlays(overlays.map((o) => (o.id === id ? { ...o, ...p } : o)));
  const move = (i: number, d: -1 | 1) => { const n = [...overlays]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; setOverlays(n); };

  const readLayers = async () => {
    setErr(''); setFound(null); setBusy(true);
    try {
      const u = checkServiceUrl(url, 'wms');
      const caps = await fetchWmsLayers(u);
      if (!caps.layers.length) throw new OverlayError('The service lists no named layers.');
      if (!caps.crs3857) setErr('The service does not list Web Mercator (EPSG:3857). Its images may not draw on this map.');
      setFound(caps.layers); if (!title && caps.title) setTitle(caps.title);
      if (!layers) setLayers(caps.layers[0].name);
    } catch (e) { setErr(e instanceof OverlayError ? e.message : 'The service could not be read.'); } finally { setBusy(false); }
  };
  const add = () => {
    setErr('');
    try {
      const u = checkServiceUrl(url, kind);
      if (kind === 'wms' && !layers.trim()) throw new OverlayError('Choose at least one WMS layer (read the layer list first).');
      setOverlays([...overlays, { id: uid('ov'), kind, url: u, layers: layers.trim() || undefined, title: title.trim() || new URL(u.replace(/\{[^}]+\}/g, '0')).hostname, visible: true, opacity: 0.75, addedAt: new Date().toISOString() }]);
      setAdding(false); setUrl(''); setTitle(''); setLayers(''); setFound(null);
    } catch (e) { setErr(e instanceof OverlayError ? e.message : 'That service could not be added.'); }
  };

  return (
    <section className="glayers" aria-label="Map service layers">
      <div className="glayers__head"><span className="glayers__toggle">Map service layers</span>{canEdit && !adding && <button className="glink" onClick={() => setAdding(true)}><Plus size={12} /> Add</button>}</div>
      {overlays.length === 0 && !adding && <p className="gsub">Images from a WMS, WMTS or ArcGIS map service (for example FEMA flood zones), drawn over the basemap. Pictures only: they cannot be clicked, searched or analyzed. Import or connect data for that.</p>}
      {[...overlays].map((o, i) => ({ o, i })).reverse().map(({ o, i }) => (
        <div key={o.id} className="glayer glayer--ov">
          <button className="glayer__eye" aria-pressed={o.visible} aria-label={`${o.visible ? 'Hide' : 'Show'} ${o.title}`} onClick={() => patch(o.id, { visible: !o.visible })}>{o.visible ? <Eye size={15} /> : <EyeOff size={15} />}</button>
          <span className="glayer__name" title={o.url}>{o.title}<span className="gsub block">{KIND_LABEL[o.kind]}{o.layers ? ` · ${o.layers}` : ''}</span></span>
          <span className="grow-row">
            <button className="gicon" aria-label={`Move ${o.title} up`} disabled={i === overlays.length - 1} onClick={() => move(i, 1)}><ArrowUp size={13} /></button>
            <button className="gicon" aria-label={`Move ${o.title} down`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowDown size={13} /></button>
            {canEdit && <button className="gicon" aria-label={`Remove ${o.title}`} onClick={() => setOverlays(overlays.filter((x) => x.id !== o.id))}><Trash2 size={13} /></button>}
          </span>
          <label className="glayer__op"><span className="sr-only">{o.title} opacity</span><input type="range" min={0.1} max={1} step={0.05} value={o.opacity} onChange={(e) => patch(o.id, { opacity: Number(e.target.value) })} /> {Math.round(o.opacity * 100)}%</label>
        </div>
      ))}
      {adding && (
        <div className="gform gcard">
          <div className="gseg" role="group" aria-label="Service type">{(Object.keys(KIND_LABEL) as OverlayKind[]).map((k) => <button key={k} aria-pressed={kind === k} className={kind === k ? 'is-on' : ''} onClick={() => { setKind(k); setFound(null); setErr(''); }}>{KIND_LABEL[k]}</button>)}</div>
          <label className="gfield">Service address<input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={kind === 'wms' ? 'https://…/WMSServer' : kind === 'xyz' ? 'https://…/tile/{z}/{y}/{x}' : 'https://…/rest/services/…/MapServer'} /></label>
          {kind === 'wms' && <Button size="sm" variant="secondary" disabled={!url.trim() || busy} onClick={readLayers}>{busy ? 'Reading…' : 'Read layer list'}</Button>}
          {kind === 'wms' && found && <label className="gfield">Layer<select className="select" value={layers} onChange={(e) => setLayers(e.target.value)}>{found.map((l) => <option key={l.name} value={l.name}>{l.title}{l.title !== l.name ? ` (${l.name})` : ''}</option>)}</select></label>}
          {kind === 'arcgis' && <label className="gfield">Layers to show (optional)<input className="input" value={layers} onChange={(e) => setLayers(e.target.value)} placeholder="e.g. 28,27 (layer ids; empty shows the service’s defaults)" /></label>}
          <label className="gfield">Name on the map<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. FEMA flood hazard zones" /></label>
          {err && <p className="gerr" role="alert">{err}</p>}
          <p className="gsub">The service must allow use from other websites (CORS). Addresses with keys or tokens are refused: licensed services are connected on the server by an administrator. Kept in this browser for this company.</p>
          <div className="gbtns"><Button size="sm" variant="primary" disabled={!url.trim()} onClick={add}>Add layer</Button><Button size="sm" onClick={() => { setAdding(false); setErr(''); }}>Cancel</Button></div>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Export

export function ExportSection({ shown, selected }: { shown: GisFeature[]; selected?: GisFeature }) {
  const pub = shown.filter((f) => f.reference).length;
  return (
    <section aria-label="Export">
      <h4 className="gh">Export</h4>
      <div className="gbtns">
        <Button size="sm" icon={<Download size={14} />} disabled={!shown.length} onClick={() => download(`ractify-map-${stamp()}.geojson`, JSON.stringify(toGeoJSON(shown), null, 1), 'application/geo+json')}>Records on the map (GeoJSON)</Button>
        <Button size="sm" icon={<Download size={14} />} disabled={!shown.length} onClick={() => download(`ractify-map-${stamp()}.csv`, toCSV(shown), 'text/csv')}>CSV</Button>
        {selected && <Button size="sm" icon={<Download size={14} />} onClick={() => download(`${selected.name.replace(/[^\w.-]+/g, '_')}.geojson`, JSON.stringify(toGeoJSON([selected]), null, 1), 'application/geo+json')}>Selected record</Button>}
      </div>
      <p className="gsub">{shown.length.toLocaleString()} record{shown.length === 1 ? '' : 's'} with the layers and filters you have on{pub ? `, including ${pub.toLocaleString()} public record${pub === 1 ? '' : 's'} (keep their source and license with them)` : ''}. WGS 84 (EPSG:4326); every record keeps its source, dataset, retrieval date, classification and original attributes.</p>
    </section>
  );
}
