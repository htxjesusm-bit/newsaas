import { useEffect, useMemo, useState } from 'react';
import { FileUp, Upload } from 'lucide-react';
import { COLLECTION_METHOD, COLLECTION_METHOD_ORDER, CONFIDENCE, CONFIDENCE_ORDER, CONSTRUCTION, CONSTRUCTION_ORDER, FEATURE_LAYERS, LAYER_BY_ID } from '@/core/gis/meta';
import { ImportError, parseFiles, type ParseResult } from '@/core/gis/importers';
import { CRS_PRESETS, converter, guessNameField, guessTypeField, inspectCoordinates, isImportable, planImport, suggestLayer, toFeatures, type ImportRow } from '@/core/gis/importPlan';
import type { CollectionMethod, Confidence, ConstructionStatus, GisFeature, GisImport, LatLng, LayerId } from '@/core/gis/types';
import type { Project } from '@/core/data/types';
import { geometryPoints } from '@/core/gis/geo';
import { uid } from '@/core/ids';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

const MAX_ROWS = 20_000;
const MAX_TYPE_VALUES = 60;

export type Parsed = ParseResult & { fileName: string; sizeBytes?: number };
/** Settings a public-data request fills in before the user reviews it like any file. */
export interface IncomingData {
  parsed: Parsed;
  kind: 'public';
  source: string; method: CollectionMethod; confidence: Confidence; attribution?: string; license?: string; url?: string; dataDate?: string;
  layer?: LayerId; typeField?: string; typeMap?: Record<string, LayerId | 'skip'>; nameField?: string; ownerField?: string;
}
type NewFeature = Omit<GisFeature, 'id' | 'companyId' | 'history'>;

export function ImportPanel({ projects, existing, canImport, userName, defaultProject, incoming, onIncomingUsed, onImported, onPreview, onOpenSources }: {
  projects: Project[]; existing: GisFeature[]; canImport: boolean; userName: string; defaultProject?: string;
  incoming?: IncomingData | null; onIncomingUsed?: () => void;
  onImported: (batch: Omit<GisImport, 'companyId' | 'importedAt' | 'importedBy' | 'importedByUserId'>, fs: NewFeature[]) => void;
  onPreview: (pts: LatLng[]) => void; onOpenSources?: () => void;
}) {
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [kind, setKind] = useState<'file' | 'public'>('file');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [layer, setLayer] = useState<LayerId>('fiber_route');
  const [typeMode, setTypeMode] = useState<'single' | 'field'>('single');
  const [typeField, setTypeField] = useState('');
  const [typeMap, setTypeMap] = useState<Record<string, LayerId | 'skip'>>({});
  const [nameField, setNameField] = useState('');
  const [depthField, setDepthField] = useState(''); const [depthUnit, setDepthUnit] = useState<'ft' | 'm'>('ft');
  const [ownerField, setOwnerField] = useState('');
  const [crs, setCrs] = useState('');
  const [swap, setSwap] = useState(false);
  const [source, setSource] = useState('');
  const [method, setMethod] = useState<CollectionMethod | ''>('');
  const [dataDate, setDataDate] = useState('');
  const [attribution, setAttribution] = useState(''); const [license, setLicense] = useState(''); const [url, setUrl] = useState('');
  const [confidence, setConfidence] = useState<Confidence>('recorded');
  const [status, setStatus] = useState<ConstructionStatus | ''>('');
  const [projectId, setProjectId] = useState(defaultProject ?? '');
  const [dups, setDups] = useState<Set<string>>(new Set());
  const [show, setShow] = useState<'problems' | 'all'>('problems');
  const [done, setDone] = useState('');

  const columns = useMemo(() => [...new Set((parsed?.records ?? []).flatMap((x) => Object.keys(x.props)))], [parsed]);

  /** Distinct values of the type field with their record count and main geometry, for the mapping table. */
  const typeValues = useMemo(() => {
    if (!parsed || !typeField) return [];
    const m = new Map<string, { n: number; kinds: Record<string, number> }>();
    for (const r of parsed.records) {
      const v = (r.props[typeField] ?? '').trim();
      const e = m.get(v) ?? { n: 0, kinds: {} };
      e.n++; if (r.geom) e.kinds[r.geom.kind] = (e.kinds[r.geom.kind] ?? 0) + 1;
      m.set(v, e);
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n).map(([value, e]) => ({ value, n: e.n, geom: (Object.entries(e.kinds).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'line') as 'point' | 'line' | 'polygon' }));
  }, [parsed, typeField]);

  const autoMap = (field: string, p: Parsed): Record<string, LayerId | 'skip'> => {
    const out: Record<string, LayerId | 'skip'> = {};
    const seen = new Map<string, Record<string, number>>();
    for (const r of p.records) { const v = (r.props[field] ?? '').trim(); const k = seen.get(v) ?? {}; if (r.geom) k[r.geom.kind] = (k[r.geom.kind] ?? 0) + 1; seen.set(v, k); }
    for (const [v, kinds] of seen) { const g = Object.entries(kinds).sort((a, b) => b[1] - a[1])[0]?.[0] as 'point' | 'line' | 'polygon' | undefined; out[v] = (v && suggestLayer(v, g)) || 'skip'; }
    return out;
  };

  const applyParsed = (r: Parsed, preset?: IncomingData) => {
    if (r.records.length > MAX_ROWS) throw new ImportError(`The file has ${r.records.length.toLocaleString()} records. Import up to ${MAX_ROWS.toLocaleString()} at a time (split the file).`);
    const cols = [...new Set(r.records.flatMap((x) => Object.keys(x.props)))];
    setNameField(preset?.nameField ?? guessNameField(cols) ?? '');
    setOwnerField(preset?.ownerField ?? cols.find((c) => /^(owner|operator|utility|company)$/i.test(c)) ?? '');
    setDepthField(cols.find((c) => /^(depth|depth_?(ft|feet|m)|cover|doc)$/i.test(c)) ?? '');
    setDepthUnit(cols.some((c) => /^depth_?m$/i.test(c)) ? 'm' : 'ft');
    const insp = inspectCoordinates(r.records);
    setCrs(r.crs && converter(r.crs) ? r.crs : insp.projected ? '' : 'EPSG:4326');
    setSwap(insp.looksSwapped);
    const kinds = new Set(r.records.map((x) => x.geom?.kind).filter(Boolean));
    setLayer(preset?.layer ?? (kinds.has('polygon') && kinds.size === 1 ? 'excavation' : kinds.has('point') && kinds.size === 1 ? 'handhole' : 'fiber_route'));
    const tf = preset?.typeField ?? guessTypeField(cols);
    // Use per-record types automatically when the file names more than one kind of asset.
    const distinct = tf ? new Set(r.records.map((x) => (x.props[tf] ?? '').trim())).size : 0;
    if (tf && (preset?.typeMap || (distinct > 1 && distinct <= MAX_TYPE_VALUES))) { setTypeMode('field'); setTypeField(tf); setTypeMap(preset?.typeMap ?? autoMap(tf, r)); }
    else { setTypeMode('single'); setTypeField(tf ?? ''); setTypeMap(tf ? autoMap(tf, r) : {}); }
    setKind(preset ? 'public' : 'file');
    setSource(preset?.source ?? '');
    setMethod(preset?.method ?? '');
    setConfidence(preset?.confidence ?? 'recorded');
    setAttribution(preset?.attribution ?? ''); setLicense(preset?.license ?? ''); setUrl(preset?.url ?? ''); setDataDate(preset?.dataDate ?? '');
    setDups(new Set()); setStatus('');
    setParsed(r);
  };

  const load = async (files: File[]) => {
    setErr(''); setParsed(null); setDone('');
    if (!files?.length) return;
    setBusy(true);
    try {
      const r = await parseFiles(files);
      applyParsed({ ...r, fileName: files.length > 1 ? `${files[0].name} (+${files.length - 1} files)` : files[0].name, sizeBytes: files.reduce((a, f) => a + f.size, 0) });
    } catch (e) { setErr(e instanceof ImportError ? e.message : `The file could not be read (${(e as Error).message}).`); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    if (!incoming) return;
    setErr(''); setDone('');
    try { applyParsed(incoming.parsed, incoming); } catch (e) { setErr((e as Error).message); }
    onIncomingUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming]);

  const fieldMode = typeMode === 'field' && !!typeField && typeValues.length <= MAX_TYPE_VALUES;
  const rows: ImportRow[] = useMemo(() => (parsed ? planImport(parsed.records, {
    layer, typeField: fieldMode ? typeField : undefined, typeMap: fieldMode ? typeMap : undefined,
    nameField: nameField || undefined, depthField: depthField || undefined, depthUnit, ownerField: ownerField || undefined,
    crs: crs || undefined, swapXY: swap, existing,
  }) : []), [parsed, layer, fieldMode, typeField, typeMap, nameField, depthField, depthUnit, ownerField, crs, swap, existing]);
  const counts = rows.reduce<Record<string, number>>((a, r) => ({ ...a, [r.status]: (a[r.status] ?? 0) + 1 }), {});
  const importable = rows.filter((r) => isImportable(r, dups)).length;
  const byLayer = rows.filter((r) => isImportable(r, dups)).reduce<Partial<Record<LayerId, number>>>((a, r) => ({ ...a, [r.layer]: (a[r.layer] ?? 0) + 1 }), {});
  const crsOk = !!converter(crs || undefined);
  const anyCompany = Object.keys(byLayer).some((l) => !LAYER_BY_ID[l as LayerId].thirdParty);
  const missing = [!crsOk && 'coordinate system', !source.trim() && 'source description', !method && 'collection method'].filter(Boolean) as string[];

  const run = () => {
    if (!parsed || !method) return;
    const importId = uid('imp');
    const at = new Date().toISOString();
    const made = toFeatures(rows, {
      importId, source: source.trim(), confidence, projectId: projectId || undefined, constructionStatus: status || undefined, documentedBy: userName, at,
      evidenceMethod: `${COLLECTION_METHOD[method].label}: ${parsed.fileName}${dataDate ? ` (data date ${dataDate})` : ''}, as stated by the source; not verified by Ractify`,
      collectionMethod: method, dataDate, attribution: [attribution.trim(), license.trim()].filter(Boolean).join(' · '),
    }, dups);
    const notImported = rows.filter((r) => !isImportable(r, dups));
    const batch: Omit<GisImport, 'companyId' | 'importedAt' | 'importedBy' | 'importedByUserId'> = {
      id: importId, kind, name: parsed.fileName, format: parsed.format, sizeBytes: parsed.sizeBytes, source: source.trim(), method, dataDate: dataDate || undefined,
      attribution: attribution.trim() || undefined, license: license.trim() || undefined, url: url || undefined, confidence, projectId: projectId || undefined,
      crs: crs || 'EPSG:4326', layerMode: fieldMode ? { kind: 'field', field: typeField, map: typeMap } : { kind: 'single', layer },
      counts: { total: rows.length, imported: made.length, withNotes: rows.filter((r) => r.status === 'warning').length, duplicatesSkipped: (counts.duplicate ?? 0) - dups.size, notImportable: counts.error ?? 0, skippedByMapping: counts.skipped ?? 0 },
      layers: byLayer,
      issues: [...notImported, ...rows.filter((r) => r.status === 'warning')].slice(0, 300).map((r) => ({ row: r.sourceIndex, name: r.name, status: r.status === 'ready' ? 'warning' : r.status, messages: r.issues.slice(0, 5) })),
      status: notImported.length ? 'complete_with_issues' : 'complete',
    };
    onImported(batch, made);
    const skipped = rows.length - made.length;
    setDone(`Imported ${made.length.toLocaleString()} record${made.length === 1 ? '' : 's'} (${Object.entries(byLayer).map(([l, n]) => `${LAYER_BY_ID[l as LayerId].label} ${n}`).join(', ')}). They are on the map now.${skipped ? ` ${skipped.toLocaleString()} row${skipped === 1 ? ' was' : 's were'} not imported; the list is kept under Data sources.` : ''} No existing record was changed.`);
    onPreview(made.flatMap((m) => geometryPoints(m.geometry)));
    setParsed(null);
  };

  if (!canImport) return <p className="gnote">Your role can view imported records but cannot import. Project managers, foremen, admins and owners can import.</p>;

  const fieldSelect = (label: string, value: string, set: (v: string) => void, none = 'None') => (
    <label className="gfield">{label}<select className="select" value={value} onChange={(e) => set(e.target.value)}><option value="">{none}</option>{columns.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
  );

  return (
    <div className="gstack">
      <label className="gdrop">
        <FileUp size={22} />
        <span><b>{busy ? 'Reading file…' : 'Choose a file to import'}</b><span className="gsub block">GeoJSON, KML, KMZ, GPX, CSV (lat/lon, x/y or WKT), or Shapefiles (a .zip with one or several layers, or the .shp/.dbf/.prj files).</span></span>
        <input type="file" multiple accept=".geojson,.json,.kml,.kmz,.gpx,.csv,.txt,.zip,.shp,.dbf,.prj,.shx,.cpg,.dxf,.gpkg" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; void load(fs); }} />
      </label>
      {err && <p className="gerr" role="alert">{err}</p>}
      {done && <div className="gok" role="status">{done} {onOpenSources && <button className="glink" onClick={onOpenSources}>Open Data sources</button>}</div>}
      {!parsed && !done && <p className="gsub">Records are checked before anything is saved: coordinate system, missing or invalid coordinates, geometry type, duplicates in the file and in your company. Nothing is imported until you confirm.</p>}
      {parsed && (
        <>
          <div className="gcard">
            <p><b>{parsed.fileName}</b> · {parsed.format} · {parsed.records.length.toLocaleString()} record{parsed.records.length === 1 ? '' : 's'}{kind === 'public' && <> · <Badge tone="info">Public dataset</Badge></>}</p>
            {parsed.warnings.map((w, i) => <p key={i} className="gnote">{w}</p>)}
          </div>

          <fieldset className="gfs">
            <legend>1 · Asset types</legend>
            <div className="gseg" role="group" aria-label="How to assign asset types">
              <button className={typeMode === 'single' ? 'is-on' : ''} aria-pressed={typeMode === 'single'} onClick={() => setTypeMode('single')}>One type for all</button>
              <button className={typeMode === 'field' ? 'is-on' : ''} aria-pressed={typeMode === 'field'} disabled={!columns.length} onClick={() => { setTypeMode('field'); if (!typeField && columns[0]) { const f = guessTypeField(columns) ?? columns[0]; setTypeField(f); setTypeMap(autoMap(f, parsed)); } }}>From a field in the file</button>
            </div>
            {typeMode === 'single' && <label className="gfield">Import as<select className="select" value={layer} onChange={(e) => setLayer(e.target.value as LayerId)}>{FEATURE_LAYERS.map((l) => <option key={l.id} value={l.id}>{l.group}: {l.label}</option>)}</select></label>}
            {typeMode === 'field' && (
              <>
                <label className="gfield">Type field<select className="select" value={typeField} onChange={(e) => { setTypeField(e.target.value); setTypeMap(autoMap(e.target.value, parsed)); }}>{columns.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
                {typeValues.length > MAX_TYPE_VALUES ? <p className="gerr">This field has {typeValues.length} different values; choose a field that names the asset type.</p> : (
                  <table className="gtable" aria-label="Asset type for each value">
                    <thead><tr><th>Value in file</th><th>Records</th><th>Import as</th></tr></thead>
                    <tbody>{typeValues.map((v) => (
                      <tr key={v.value}>
                        <td>{v.value || <em className="gsub">(empty)</em>}</td><td>{v.n} {v.geom}{v.n === 1 ? '' : 's'}</td>
                        <td><select className="select" aria-label={`Import "${v.value}" as`} value={typeMap[v.value] ?? 'skip'} onChange={(e) => setTypeMap((m) => ({ ...m, [v.value]: e.target.value as LayerId | 'skip' }))}>
                          <option value="skip">Don’t import</option>
                          {FEATURE_LAYERS.filter((l) => l.geometry === v.geom || (v.geom === 'point' && l.thirdParty)).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                        </select></td>
                      </tr>
                    ))}</tbody>
                  </table>
                )}
                <p className="gsub">Suggestions come from the value text and geometry. Check each one; values set to “Don’t import” are listed, not dropped silently.</p>
              </>
            )}
          </fieldset>

          <fieldset className="gfs">
            <legend>2 · Coordinates</legend>
            <label className="gfield">Coordinate system{parsed.crsLabel && <span className="gsub"> · file says: {parsed.crsLabel}</span>}
              <select className="select" value={CRS_PRESETS.some((p) => p.id === crs) ? crs : crs ? '__file' : ''} onChange={(e) => setCrs(e.target.value === '__file' ? parsed.crs ?? '' : e.target.value)}>
                <option value="">Choose…</option>
                {parsed.crs && !CRS_PRESETS.some((p) => p.id === parsed.crs) && <option value="__file">As stated in the file</option>}
                {CRS_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
              {!crsOk && <span className="gerr">{crs ? 'This coordinate system could not be read. Choose one from the list.' : 'The file does not state a usable coordinate system. Choose the one the data was exported in.'}</span>}
            </label>
            <label className="grow-row"><input type="checkbox" checked={swap} onChange={(e) => setSwap(e.target.checked)} /> <span>Swap X and Y (latitude and longitude are reversed in the file)</span></label>
          </fieldset>

          <fieldset className="gfs">
            <legend>3 · Attributes</legend>
            {fieldSelect('Asset ID / name field', nameField, setNameField, 'None (generate IDs)')}
            <div className="gform__row">
              {fieldSelect('Depth field', depthField, setDepthField)}
              {depthField && <label className="gfield">Depth unit<select className="select" value={depthUnit} onChange={(e) => setDepthUnit(e.target.value as 'ft' | 'm')}><option value="ft">feet</option><option value="m">meters</option></select></label>}
            </div>
            {fieldSelect('Owner / operator field', ownerField, setOwnerField)}
            <p className="gsub">Every other attribute is kept with the record and shown in its details.</p>
          </fieldset>

          <fieldset className="gfs">
            <legend>4 · Source and confidence</legend>
            <label className="gfield">Source description *<input className="input" value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. CenterPoint gas records received 2026-11-30, or Contractor as-built set B" /></label>
            <div className="gform__row">
              <label className="gfield">How the positions were collected *<select className="select" value={method} onChange={(e) => setMethod(e.target.value as CollectionMethod)}><option value="">Choose…</option>{COLLECTION_METHOD_ORDER.filter((m) => m !== 'drawn').map((m) => <option key={m} value={m}>{COLLECTION_METHOD[m].label}</option>)}</select></label>
              <label className="gfield">Data date<input className="input" type="date" value={dataDate} onChange={(e) => setDataDate(e.target.value)} /></label>
            </div>
            {method && <p className="gsub">{COLLECTION_METHOD[method].hint}.</p>}
            {(kind === 'public' || method === 'public_dataset' || attribution) && <label className="gfield">Attribution / license<input className="input" value={attribution} onChange={(e) => setAttribution(e.target.value)} placeholder="Credit line required by the data publisher" /></label>}
            <div className="gform__row">
              <label className="gfield">Position status<select className="select" value={confidence} onChange={(e) => setConfidence(e.target.value as Confidence)}>{CONFIDENCE_ORDER.filter((c) => c !== 'field_verified').map((c) => <option key={c} value={c}>{CONFIDENCE[c].label}</option>)}</select></label>
              {projects.length > 0 && (<label className="gfield">Project<select className="select" value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">None</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>)}
              {anyCompany && <label className="gfield">Construction status<select className="select" value={status} onChange={(e) => setStatus(e.target.value as ConstructionStatus)}><option value="">Not set</option>{CONSTRUCTION_ORDER.filter((s) => s !== 'field_verified').map((s) => <option key={s} value={s}>{CONSTRUCTION[s].label}</option>)}</select></label>}
            </div>
            <p className="gsub">Imported records are never marked field verified and get no ASCE 38 quality level: those are set later, from evidence.</p>
          </fieldset>

          <div className="gsev" aria-label="Validation results">
            <span className="gsev__b gsev__b--ok">Ready <b>{counts.ready ?? 0}</b></span>
            <span className="gsev__b gsev__b--low">With notes <b>{counts.warning ?? 0}</b></span>
            <span className="gsev__b gsev__b--medium">Duplicates <b>{counts.duplicate ?? 0}</b></span>
            <span className="gsev__b gsev__b--high">Not importable <b>{counts.error ?? 0}</b></span>
            {(counts.skipped ?? 0) > 0 && <span className="gsev__b gsev__b--info">Not imported by type <b>{counts.skipped}</b></span>}
          </div>
          {importable > 0 && <p className="gsub">Will create: {Object.entries(byLayer).map(([l, n]) => `${LAYER_BY_ID[l as LayerId].label} ${n}`).join(', ')}.</p>}
          <div className="gseg" role="group" aria-label="Rows to show">
            <button className={show === 'problems' ? 'is-on' : ''} onClick={() => setShow('problems')}>Problems</button>
            <button className={show === 'all' ? 'is-on' : ''} onClick={() => setShow('all')}>All rows</button>
          </div>
          <ul className="gimport">{rows.filter((r) => show === 'all' || r.status !== 'ready').slice(0, 300).map((r) => (
            <li key={r.key} className={`gimport__r gimport__r--${r.status}`}>
              <div className="ghead-row"><span><b>{r.name}</b> <span className="gsub">row {r.sourceIndex}{r.status !== 'skipped' ? ` · ${LAYER_BY_ID[r.layer].noun}` : ''}</span></span><Badge tone={r.status === 'ready' ? 'success' : r.status === 'warning' ? 'info' : r.status === 'duplicate' || r.status === 'skipped' ? 'warning' : 'danger'}>{r.status === 'warning' ? 'notes' : r.status === 'error' ? 'not importable' : r.status === 'skipped' ? 'not imported' : r.status}</Badge></div>
              {r.issues.map((x, i) => <p key={i} className="gsub">{x}</p>)}
              {r.status === 'duplicate' && <label className="grow-row"><input type="checkbox" checked={dups.has(r.key)} onChange={() => setDups((s) => { const n = new Set(s); if (n.has(r.key)) n.delete(r.key); else n.add(r.key); return n; })} /> <span>Import anyway as a separate new record</span></label>}
              {r.geometry && <button className="glink" onClick={() => onPreview(geometryPoints(r.geometry!))}>Show where</button>}
            </li>
          ))}</ul>
          {rows.filter((r) => show === 'all' || r.status !== 'ready').length > 300 && <p className="gsub">Showing the first 300 rows.</p>}
          {missing.length > 0 && <p className="gerr">Before importing, set the {missing.join(', ')}.</p>}
          <Button variant="primary" icon={<Upload size={14} />} disabled={!importable || missing.length > 0} onClick={run}>Import {importable.toLocaleString()} record{importable === 1 ? '' : 's'}</Button>
        </>
      )}
    </div>
  );
}
