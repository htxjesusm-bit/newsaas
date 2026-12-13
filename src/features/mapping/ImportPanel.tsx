import { useMemo, useState } from 'react';
import { FileUp, Upload } from 'lucide-react';
import { CONFIDENCE, CONFIDENCE_ORDER, CONSTRUCTION, CONSTRUCTION_ORDER, FEATURE_LAYERS, LAYER_BY_ID } from '@/core/gis/meta';
import { ImportError, parseFiles, type ParseResult } from '@/core/gis/importers';
import { CRS_PRESETS, converter, guessNameField, inspectCoordinates, planImport, toFeatures, type ImportRow } from '@/core/gis/importPlan';
import type { Confidence, ConstructionStatus, GisFeature, LatLng, LayerId } from '@/core/gis/types';
import type { Project } from '@/core/data/types';
import { geometryPoints } from '@/core/gis/geo';
import { uid } from '@/core/ids';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

const MAX_ROWS = 20_000;

export function ImportPanel({ projects, existing, canImport, userName, defaultProject, onImport, onPreview }: {
  projects: Project[]; existing: GisFeature[]; canImport: boolean; userName: string; defaultProject?: string;
  onImport: (fs: Omit<GisFeature, 'id' | 'companyId' | 'history'>[], note: string) => void; onPreview: (pts: LatLng[]) => void;
}) {
  const [parsed, setParsed] = useState<(ParseResult & { fileName: string }) | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [layer, setLayer] = useState<LayerId>('fiber_route');
  const [nameField, setNameField] = useState<string>('');
  const [crs, setCrs] = useState<string>('');
  const [swap, setSwap] = useState(false);
  const [source, setSource] = useState('');
  const [confidence, setConfidence] = useState<Confidence>('recorded');
  const [status, setStatus] = useState<ConstructionStatus | ''>('');
  const [projectId, setProjectId] = useState(defaultProject ?? '');
  const [dups, setDups] = useState<Set<string>>(new Set());
  const [show, setShow] = useState<'problems' | 'all'>('problems');
  const [done, setDone] = useState('');

  const load = async (files: File[]) => {
    setErr(''); setParsed(null); setDone('');
    if (!files?.length) return;
    setBusy(true);
    try {
      const r = await parseFiles(files);
      if (r.records.length > MAX_ROWS) throw new ImportError(`The file has ${r.records.length.toLocaleString()} records. Import up to ${MAX_ROWS.toLocaleString()} at a time (split the file).`);
      const cols = [...new Set(r.records.flatMap((x) => Object.keys(x.props)))];
      setNameField(guessNameField(cols) ?? '');
      const insp = inspectCoordinates(r.records);
      setCrs(r.crs && converter(r.crs) ? r.crs : insp.projected ? '' : 'EPSG:4326');
      setSwap(insp.looksSwapped);
      const kinds = new Set(r.records.map((x) => x.geom?.kind).filter(Boolean));
      setLayer(kinds.has('polygon') && kinds.size === 1 ? 'excavation' : kinds.has('point') && kinds.size === 1 ? 'handhole' : 'fiber_route');
      setSource(`${r.format} import: ${files[0].name}`);
      setParsed({ ...r, fileName: files[0].name });
    } catch (e) { setErr(e instanceof ImportError ? e.message : `The file could not be read (${(e as Error).message}).`); }
    finally { setBusy(false); }
  };

  const columns = useMemo(() => [...new Set((parsed?.records ?? []).flatMap((x) => Object.keys(x.props)))], [parsed]);
  const rows: ImportRow[] = useMemo(() => (parsed ? planImport(parsed.records, { layer, nameField: nameField || undefined, crs: crs || undefined, swapXY: swap, existing }) : []), [parsed, layer, nameField, crs, swap, existing]);
  const counts = rows.reduce<Record<string, number>>((a, r) => ({ ...a, [r.status]: (a[r.status] ?? 0) + 1 }), {});
  const importable = (counts.ready ?? 0) + (counts.warning ?? 0) + dups.size;
  const def = LAYER_BY_ID[layer];
  const crsOk = !!converter(crs || undefined);

  const run = () => {
    const importId = uid('imp');
    const made = toFeatures(rows, layer, { importId, source: source.trim() || parsed!.fileName, confidence, projectId: projectId || undefined, constructionStatus: status || undefined, documentedBy: userName, at: new Date().toISOString(), evidenceMethod: `Imported from ${parsed!.fileName}` }, dups);
    onImport(made, `Imported from ${parsed!.fileName} (${parsed!.format}).`);
    setDone(`Imported ${made.length.toLocaleString()} ${def.label.toLowerCase()} record${made.length === 1 ? '' : 's'}. ${(counts.error ?? 0)} not importable and ${(counts.duplicate ?? 0) - dups.size} duplicate${(counts.duplicate ?? 0) - dups.size === 1 ? '' : 's'} were not imported and are listed below. No existing record was changed.`);
    onPreview(made.flatMap((m) => geometryPoints(m.geometry)));
  };

  if (!canImport) return <p className="gnote">Your role can view imported records but cannot import. Project managers, foremen, admins and owners can import.</p>;

  return (
    <div className="gstack">
      <label className="gdrop">
        <FileUp size={22} />
        <span><b>{busy ? 'Reading file…' : 'Choose a file to import'}</b><span className="gsub block">GeoJSON, KML, KMZ, CSV (lat/lon, x/y or WKT), or a Shapefile as .zip (or select its .shp, .dbf, .prj together).</span></span>
        <input type="file" multiple accept=".geojson,.json,.kml,.kmz,.csv,.txt,.zip,.shp,.dbf,.prj,.shx,.cpg,.dxf" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; void load(fs); }} />
      </label>
      {err && <p className="gerr" role="alert">{err}</p>}
      {done && <p className="gok" role="status">{done}</p>}
      {parsed && (
        <>
          <div className="gcard">
            <p><b>{parsed.fileName}</b> · {parsed.format} · {parsed.records.length.toLocaleString()} record{parsed.records.length === 1 ? '' : 's'}</p>
            {parsed.warnings.map((w, i) => <p key={i} className="gnote">{w}</p>)}
          </div>
          <div className="gform">
            <label className="gfield">Import as<select className="select" value={layer} onChange={(e) => setLayer(e.target.value as LayerId)}>{FEATURE_LAYERS.map((l) => <option key={l.id} value={l.id}>{l.group}: {l.label}</option>)}</select></label>
            <label className="gfield">Coordinate system{parsed.crsLabel && <span className="gsub"> · file says: {parsed.crsLabel}</span>}
              <select className="select" value={CRS_PRESETS.some((p) => p.id === crs) ? crs : crs ? '__file' : ''} onChange={(e) => setCrs(e.target.value === '__file' ? parsed.crs ?? '' : e.target.value)}>
                <option value="">Choose…</option>
                {parsed.crs && !CRS_PRESETS.some((p) => p.id === parsed.crs) && <option value="__file">As stated in the file</option>}
                {CRS_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
              {!crsOk && <span className="gerr">{crs ? 'This coordinate system could not be read. Choose one from the list.' : 'The file does not state a usable coordinate system. Choose the one the data was exported in.'}</span>}
            </label>
            <label className="grow-row"><input type="checkbox" checked={swap} onChange={(e) => setSwap(e.target.checked)} /> <span>Swap X and Y (latitude and longitude are reversed in the file)</span></label>
            <label className="gfield">Asset ID / name field<select className="select" value={nameField} onChange={(e) => setNameField(e.target.value)}><option value="">None (generate IDs)</option>{columns.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
            <label className="gfield">Source description *<input className="input" value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. CenterPoint gas records, received 2026-11-30" /></label>
            <div className="gform__row">
              <label className="gfield">Position status<select className="select" value={confidence} onChange={(e) => setConfidence(e.target.value as Confidence)}>{CONFIDENCE_ORDER.filter((c) => c !== 'field_verified').map((c) => <option key={c} value={c}>{CONFIDENCE[c].label}</option>)}</select></label>
              <label className="gfield">Project<select className="select" value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">None</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              {!def.thirdParty && <label className="gfield">Construction status<select className="select" value={status} onChange={(e) => setStatus(e.target.value as ConstructionStatus)}><option value="">Not set</option>{CONSTRUCTION_ORDER.filter((s) => s !== 'field_verified').map((s) => <option key={s} value={s}>{CONSTRUCTION[s].label}</option>)}</select></label>}
            </div>
            <p className="gsub">Imported records get a “documented” evidence entry and no quality level. Imports always add new records; existing records are never changed.</p>
          </div>

          <div className="gsev">
            <span className="gsev__b gsev__b--ok">Ready <b>{counts.ready ?? 0}</b></span>
            <span className="gsev__b gsev__b--low">With notes <b>{counts.warning ?? 0}</b></span>
            <span className="gsev__b gsev__b--medium">Duplicates <b>{counts.duplicate ?? 0}</b></span>
            <span className="gsev__b gsev__b--high">Not importable <b>{counts.error ?? 0}</b></span>
          </div>
          <div className="gseg" role="group" aria-label="Rows to show">
            <button className={show === 'problems' ? 'is-on' : ''} onClick={() => setShow('problems')}>Problems</button>
            <button className={show === 'all' ? 'is-on' : ''} onClick={() => setShow('all')}>All rows</button>
          </div>
          <ul className="gimport">{rows.filter((r) => show === 'all' || r.status !== 'ready').slice(0, 300).map((r) => (
            <li key={r.key} className={`gimport__r gimport__r--${r.status}`}>
              <div className="ghead-row"><span><b>{r.name}</b> <span className="gsub">source row {r.sourceIndex}</span></span><Badge tone={r.status === 'ready' ? 'success' : r.status === 'warning' ? 'info' : r.status === 'duplicate' ? 'warning' : 'danger'}>{r.status === 'warning' ? 'notes' : r.status === 'error' ? 'not importable' : r.status}</Badge></div>
              {r.issues.map((x, i) => <p key={i} className="gsub">{x}</p>)}
              {r.status === 'duplicate' && <label className="grow-row"><input type="checkbox" checked={dups.has(r.key)} onChange={() => setDups((s) => { const n = new Set(s); if (n.has(r.key)) n.delete(r.key); else n.add(r.key); return n; })} /> <span>Import anyway as a separate new record</span></label>}
              {r.geometry && <button className="glink" onClick={() => onPreview(geometryPoints(r.geometry!))}>Show where</button>}
            </li>
          ))}</ul>
          {rows.filter((r) => show === 'all' || r.status !== 'ready').length > 300 && <p className="gsub">Showing the first 300 rows.</p>}
          <Button variant="primary" icon={<Upload size={14} />} disabled={!importable || !crsOk || !source.trim()} onClick={run}>Import {importable.toLocaleString()} record{importable === 1 ? '' : 's'}</Button>
        </>
      )}
    </div>
  );
}
