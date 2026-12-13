import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, FileUp, Globe, MapPinned, PenTool, Trash2 } from 'lucide-react';
import { api } from '@/features/billing/client';
import { parseGeoJSON } from '@/core/gis/importers';
import { COLLECTION_METHOD, LAYER_BY_ID } from '@/core/gis/meta';
import type { GisFeature, GisImport, LayerId } from '@/core/gis/types';
import type { SyncState } from '@/core/data/sync';
import type { Project } from '@/core/data/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { IncomingData } from './ImportPanel';

type PublicResult = { name: string; features: GeoJSON.Feature[]; truncated: boolean; url: string; attribution: string; license: string; note: string };

const OSM_MAP: Record<string, LayerId | 'skip'> = {
  'Power line (overhead)': 'electric', 'Power cable (underground)': 'electric', 'Gas pipeline': 'gas', 'Water pipeline': 'water', 'Sewer pipeline': 'sewer',
  'Oil / fuel pipeline': 'utility', 'Pipeline (substance not stated)': 'utility', 'Telecom line': 'telecom', Other: 'skip',
};
const fmtDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const kb = (n?: number) => (n === undefined ? '' : n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

export function SourcesPanel({ companyId, companyName, imports, features, projects, sync, canImport, viewBounds, onOpenImport, onOpenDraw, onShow, onRemove, onIncoming }: {
  companyId: string; companyName: string; imports: GisImport[]; features: GisFeature[]; projects: Project[]; sync: SyncState; canImport: boolean;
  viewBounds: () => [number, number, number, number] | null;
  onOpenImport: () => void; onOpenDraw: () => void; onShow: (imp: GisImport, ids: string[]) => void; onRemove: (imp: GisImport) => void; onIncoming: (d: IncomingData) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const [layerUrl, setLayerUrl] = useState(''); const [layerAs, setLayerAs] = useState<LayerId>('water');

  const byImport = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const f of features) if (f.importId) m.set(f.importId, [...(m.get(f.importId) ?? []), f.id]);
    return m;
  }, [features]);
  const known = new Set(imports.map((i) => i.id));
  // Records that did not come from a tracked import, grouped by where they came from.
  const other = useMemo(() => {
    const g = new Map<string, number>();
    for (const f of features) {
      if (f.importId && known.has(f.importId)) continue;
      const key = f.collectionMethod === 'drawn' || /drawn on the map|^drawn/i.test(f.source) ? 'Drawn on the Ractify map' : /field capture|approved field/i.test(f.source) ? 'Approved field records' : f.importId ? `Earlier import: ${f.source}` : f.source || 'Source not stated';
      g.set(key, (g.get(key) ?? 0) + 1);
    }
    return [...g.entries()].sort((a, b) => b[1] - a[1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [features, imports]);

  const fetchPublic = async (source: 'eia_gas' | 'osm' | 'arcgis') => {
    setErr('');
    const bbox = viewBounds();
    if (!bbox) { setErr('The map is not ready yet.'); return; }
    setBusy(source);
    try {
      const r = await api<PublicResult>('/api/gis/public', { method: 'POST', body: { companyId, source, bbox, url: source === 'arcgis' ? layerUrl : undefined } });
      if (!r.features.length) { setErr(`${r.name}: nothing in the visible map area. Move the map or zoom out, then try again.`); return; }
      const parsed = parseGeoJSON(JSON.stringify({ type: 'FeatureCollection', features: r.features }));
      parsed.warnings.unshift(r.note, ...(r.truncated ? ['Only the first 4,000 records were returned: zoom in to get everything in an area.'] : []));
      const today = new Date().toISOString().slice(0, 10);
      const base = { kind: 'public' as const, method: 'public_dataset' as const, confidence: 'estimated' as const, attribution: r.attribution, license: r.license, url: r.url };
      onIncoming(source === 'eia_gas'
        ? { ...base, parsed: { ...parsed, fileName: `${r.name} (${today})` }, source: `${r.name}, accessed ${today}`, layer: 'gas', ownerField: 'operator' }
        : source === 'osm'
          ? { ...base, parsed: { ...parsed, fileName: `${r.name} (${today})` }, source: `${r.name}, accessed ${today}`, typeField: 'kind', typeMap: OSM_MAP, nameField: 'name', ownerField: 'operator' }
          : { ...base, parsed: { ...parsed, fileName: `${r.name} (${today})` }, source: `${r.name} (${new URL(r.url).hostname}), accessed ${today}`, layer: layerAs });
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(''); }
  };

  const total = features.length;
  const project = (id?: string) => projects.find((p) => p.id === id)?.name;

  return (
    <div className="gstack">
      <section className="gcard" aria-label="Data connection">
        <p><b>{total.toLocaleString()} map record{total === 1 ? '' : 's'}</b> stored for {companyName}.</p>
        <p className="gsub">
          {sync.status === 'saved' && 'Connected: records are saved to your company and visible only to its members.'}
          {sync.status === 'saving' && `Saving ${sync.pending} change${sync.pending === 1 ? '' : 's'}…`}
          {sync.status === 'offline' && `Offline: ${sync.pending} change${sync.pending === 1 ? '' : 's'} will be saved when the connection returns.`}
          {sync.status === 'error' && `Not saved: ${sync.message ?? 'the server refused a change.'}`}
        </p>
        {canImport && <div className="gbtns"><Button size="sm" variant="primary" icon={<FileUp size={14} />} onClick={onOpenImport}>Import a file</Button><Button size="sm" icon={<PenTool size={14} />} onClick={onOpenDraw}>Draw on the map</Button></div>}
      </section>

      <section>
        <h4 className="gh">Imports</h4>
        {imports.length === 0 ? <p className="gempty">No files or datasets imported yet.</p> : (
          <ul className="greview">{imports.map((i) => {
            const ids = byImport.get(i.id) ?? [];
            const isOpen = open === i.id;
            return (
              <li key={i.id} className="greview__i gsrc">
                <div className="ghead-row">
                  <b>{i.name}</b>
                  <Badge tone={i.status === 'removed' ? 'neutral' : i.status === 'complete' ? 'success' : 'warning'}>{i.status === 'removed' ? 'Removed' : i.status === 'complete' ? 'Imported' : 'Imported with issues'}</Badge>
                </div>
                <p className="gsub">{i.kind === 'public' ? 'Public dataset' : i.format}{i.sizeBytes ? ` · ${kb(i.sizeBytes)}` : ''} · {fmtDate(i.importedAt)} · {i.importedBy}</p>
                <p className="gsub">Source: {i.source} · {COLLECTION_METHOD[i.method]?.label ?? i.method}{i.dataDate ? ` · data date ${i.dataDate}` : ''}{project(i.projectId) ? ` · ${project(i.projectId)}` : ''}</p>
                {i.attribution && <p className="gsub">Credit: {i.attribution}{i.license ? ` · ${i.license}` : ''}</p>}
                <div className="gsev">
                  <span className="gsev__b gsev__b--ok">Imported <b>{i.counts.imported}</b></span>
                  {i.status !== 'removed' && ids.length !== i.counts.imported && <span className="gsev__b">On map now <b>{ids.length}</b></span>}
                  {i.counts.duplicatesSkipped > 0 && <span className="gsev__b gsev__b--medium">Duplicates skipped <b>{i.counts.duplicatesSkipped}</b></span>}
                  {i.counts.notImportable > 0 && <span className="gsev__b gsev__b--high">Not importable <b>{i.counts.notImportable}</b></span>}
                  {i.counts.skippedByMapping > 0 && <span className="gsev__b gsev__b--info">Not imported by type <b>{i.counts.skippedByMapping}</b></span>}
                </div>
                <p className="gsub">{Object.entries(i.layers).map(([l, n]) => `${LAYER_BY_ID[l as LayerId]?.label ?? l} ${n}`).join(' · ') || 'No records created'}</p>
                {i.status === 'removed' && <p className="gsub">Records removed {i.removedAt ? fmtDate(i.removedAt) : ''}{i.removedBy ? ` by ${i.removedBy}` : ''}.</p>}
                <div className="gbtns">
                  {ids.length > 0 && <button className="glink" onClick={() => onShow(i, ids)}><MapPinned size={13} /> Show on map</button>}
                  {i.issues.length > 0 && <button className="glink" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : i.id)}>{isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {i.issues.length} row{i.issues.length === 1 ? '' : 's'} with problems or notes</button>}
                  {canImport && ids.length > 0 && <button className="glink gdanger" onClick={() => setConfirm(i.id)}><Trash2 size={13} /> Remove imported records</button>}
                </div>
                {confirm === i.id && (
                  <div className="gconfirm" role="alertdialog" aria-label="Remove imported records">
                    <p>Delete the {ids.length} record{ids.length === 1 ? '' : 's'} this import created, including any edited since? This cannot be undone. The import stays listed as removed.</p>
                    <div className="gbtns"><Button size="sm" variant="danger" onClick={() => { onRemove(i); setConfirm(null); }}>Remove {ids.length} record{ids.length === 1 ? '' : 's'}</Button><Button size="sm" onClick={() => setConfirm(null)}>Cancel</Button></div>
                  </div>
                )}
                {isOpen && <ul className="gplain gsrc__issues">{i.issues.map((x, k) => <li key={k}><b>Row {x.row}</b> {x.name} · <em>{x.status === 'error' ? 'not importable' : x.status === 'skipped' ? 'not imported (type)' : x.status === 'duplicate' ? 'duplicate, skipped' : 'imported with notes'}</em>: {x.messages.join(' ')}</li>)}</ul>}
              </li>
            );
          })}</ul>
        )}
      </section>

      {other.length > 0 && (
        <section>
          <h4 className="gh">Other records</h4>
          <ul className="gplain">{other.map(([k, n]) => <li key={k}>{k}: <b>{n}</b></li>)}</ul>
        </section>
      )}

      <section className="gstack" aria-label="Public reference data">
        <h4 className="gh">Copy public data into company records</h4>
        <p className="gsub">Public records already appear on the map automatically (Layers → Public reference data). Use this only to keep a copy of an area’s records with your company, e.g. for a project file. They come in as <b>reference records</b>: position status “Estimated”, never verified, no quality level. You review them like a file before anything is saved.</p>
        {!canImport && <p className="gnote">Your role cannot import data.</p>}
        {canImport && (
          <>
            <div className="gcard">
              <b>Natural gas transmission pipelines</b>
              <p className="gsub">U.S. Energy Information Administration (EIA) map of interstate and intrastate pipelines, hosted by U.S. DOT. Regional scale: positions can be off by hundreds of feet; local gas mains are not included.</p>
              <Button size="sm" icon={<Download size={14} />} disabled={!!busy} onClick={() => void fetchPublic('eia_gas')}>{busy === 'eia_gas' ? 'Loading…' : 'Load for the visible area'}</Button>
            </div>
            <div className="gcard">
              <b>OpenStreetMap power lines and pipelines</b>
              <p className="gsub">Community-mapped. Mostly overhead power lines; underground cables and pipelines only where volunteers recorded them. © OpenStreetMap contributors, ODbL. Zoom in to about 15 km across.</p>
              <Button size="sm" icon={<Download size={14} />} disabled={!!busy} onClick={() => void fetchPublic('osm')}>{busy === 'osm' ? 'Loading…' : 'Load for the visible area'}</Button>
            </div>
            <div className="gcard">
              <b>City or county GIS layer (ArcGIS REST, WFS or GeoJSON)</b>
              <p className="gsub">Many cities and counties publish water, sewer and storm layers. Paste the public address of one layer: an ArcGIS layer (<code>…/MapServer/2</code>), a WFS service with its feature type (<code>…/wfs?service=WFS&amp;typeNames=utilities:water_mains</code>), or a <code>.geojson</code> file in WGS 84.</p>
              <label className="gfield">Data URL<input className="input" value={layerUrl} onChange={(e) => setLayerUrl(e.target.value)} placeholder="https://…/FeatureServer/0" /></label>
              <label className="gfield">Import as<select className="select" value={layerAs} onChange={(e) => setLayerAs(e.target.value as LayerId)}>{(['water', 'sewer', 'storm', 'gas', 'pipeline', 'electric', 'telecom', 'utility'] as LayerId[]).map((l) => <option key={l} value={l}>{LAYER_BY_ID[l].label}</option>)}</select></label>
              <Button size="sm" icon={<Globe size={14} />} disabled={!!busy || !layerUrl.trim()} onClick={() => void fetchPublic('arcgis')}>{busy === 'arcgis' ? 'Loading…' : 'Load for the visible area'}</Button>
            </div>
            {err && <p className="gerr" role="alert">{err}</p>}
          </>
        )}
        <details className="gsrc__why">
          <summary>Why other utility data is not here</summary>
          <ul className="gplain">
            <li><b>Pipeline operators’ GIS (NPMS)</b>: the national pipeline data is released only to government officials and pipeline operators; the public viewer cannot be downloaded.</li>
            <li><b>Private utility networks</b> (gas distribution, electric, water, telecom, fiber): owners do not publish them. Request records from the owner under an agreement and import the files they send.</li>
            <li><b>811 locates</b>: the one-call center sends your ticket to member utilities, who mark the ground. It does not provide maps; record marks as field captures or import mapped marks.</li>
            <li>No source, including AI, can give exact buried positions. Only exposure (potholing) or survey with stated accuracy supports QL-A.</li>
          </ul>
        </details>
      </section>
    </div>
  );
}
