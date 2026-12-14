import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Eye, EyeOff, Save, Trash2 } from 'lucide-react';
import { BASEMAPS, MAP_PROVIDER, type BaseMapId } from '@/config/map';
import { CATEGORY_LABEL, CONFIDENCE, CONFIDENCE_ORDER, CONSTRUCTION, CONSTRUCTION_ORDER, LAYERS, LEVELS, QUALITY, QUALITY_ORDER, SAFETY_NOTICE, levelAtLeast, type LayerDef } from '@/core/gis/meta';
import { DEFAULT_SETTINGS, KIND_LABEL, SEVERITY_LABEL, type Conflict, type ConflictSettings, type Severity } from '@/core/gis/conflicts';
import { EMPTY_FILTERS, activeFilterCount, type MapFilters } from '@/core/gis/filters';
import { VERIFICATION, VERIFICATION_ORDER } from '@/core/gis/verification';
import { formatLength } from '@/core/gis/geo';
import type { GisFeature, LayerId, SavedMapView, ViewLevel } from '@/core/gis/types';
import type { Project } from '@/core/data/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { ColorMode } from './MapCanvas';

const toggleIn = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

export function LayersPanel({ base, setBase, level, setLevel, on, toggle, setGroup, opacity, setOpacity, colorMode, setColorMode, showConflicts, setShowConflicts, counts, notDrawn = [], onSelect, why = {}, groupOrder, moveGroup, children }: {
  base: BaseMapId; setBase: (b: BaseMapId) => void; level: ViewLevel; setLevel: (l: ViewLevel) => void;
  on: Set<LayerId>; toggle: (l: LayerId) => void; setGroup: (ids: LayerId[], v: boolean) => void;
  opacity: Record<string, number>; setOpacity: (l: LayerId, v: number) => void;
  colorMode: ColorMode; setColorMode: (c: ColorMode) => void;
  showConflicts: boolean; setShowConflicts: (b: boolean) => void; counts: Record<string, number>;
  notDrawn?: { f: GisFeature; why: string }[]; onSelect?: (id: string) => void;
  /** Why a layer shows nothing: short label for the count slot and a full explanation. */
  why?: Record<string, { short: string; long: string }>;
  /** Layer groups top (drawn on top) to bottom, and moving one up or down. */
  groupOrder?: string[]; moveGroup?: (g: string, d: -1 | 1) => void;
  /** Extra sections after the layer groups (map service layers, export). */
  children?: React.ReactNode;
}) {
  const all = [...new Set(LAYERS.map((l) => l.group))];
  const groups = groupOrder?.length ? [...groupOrder.filter((g) => (all as string[]).includes(g)), ...all.filter((g) => !groupOrder.includes(g))] : (all as string[]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [tune, setTune] = useState<LayerId | null>(null);
  return (
    <div className="gstack">
      <section>
        <h4 className="gh">Basemap</h4>
        <div className="gbase">{BASEMAPS.map((b) => <button key={b.id} className={`gbase__opt gbase__opt--${b.id}${base === b.id ? ' is-on' : ''}`} aria-pressed={base === b.id} onClick={() => setBase(b.id)}><i aria-hidden /> {b.label}</button>)}</div>
      </section>
      <section>
        <h4 className="gh">Detail level</h4>
        <div className="gseg" role="group" aria-label="Detail level">{LEVELS.map((l) => <button key={l.id} aria-pressed={level === l.id} className={level === l.id ? 'is-on' : ''} onClick={() => setLevel(l.id)} title={l.hint}>{l.label}</button>)}</div>
      </section>
      <section>
        <h4 className="gh">Color lines and symbols by</h4>
        <div className="gseg" role="group" aria-label="Color by">
          {([['layer', 'Asset type'], ['status', 'Construction'], ['quality', 'Quality level']] as const).map(([id, l]) => <button key={id} aria-pressed={colorMode === id} className={colorMode === id ? 'is-on' : ''} onClick={() => setColorMode(id)}>{l}</button>)}
        </div>
      </section>
      {moveGroup && <p className="gsub">Groups higher in the list are drawn on top where lines overlap.</p>}
      {groups.map((g, gi) => {
        const ls = LAYERS.filter((l) => l.group === g);
        const avail = ls.filter((l) => levelAtLeast(level, l.minLevel));
        const allOn = avail.every((l) => on.has(l.id));
        const collapsed = open[g] === false;
        return (
          <section key={g} className="glayers">
            <div className="glayers__head">
              <button className="glayers__toggle" aria-expanded={!collapsed} onClick={() => setOpen((o) => ({ ...o, [g]: collapsed }))}>{collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />} {g}</button>
              <span className="grow-row">
                {moveGroup && <><button className="gicon" aria-label={`Draw ${g} higher`} disabled={gi === 0} onClick={() => moveGroup(g, -1)}><ArrowUp size={13} /></button><button className="gicon" aria-label={`Draw ${g} lower`} disabled={gi === groups.length - 1} onClick={() => moveGroup(g, 1)}><ArrowDown size={13} /></button></>}
                <button className="glink" onClick={() => setGroup(avail.map((l) => l.id), !allOn)}>{allOn ? 'Hide all' : 'Show all'}</button>
              </span>
            </div>
            {!collapsed && ls.map((l) => <LayerRow key={l.id} l={l} level={level} on={on.has(l.id)} toggle={() => toggle(l.id)} count={counts[l.id] ?? 0} why={why[l.id]} opacity={opacity[l.id] ?? 1} tuning={tune === l.id} setTune={(v) => setTune(v ? l.id : null)} setOpacity={(v) => setOpacity(l.id, v)} />)}
          </section>
        );
      })}
      {notDrawn.length > 0 && (
        <section className="gcard" aria-label="Records not drawn">
          <p className="gerr"><b>{notDrawn.length} record{notDrawn.length > 1 ? 's are' : ' is'} not drawn</b> because the stored coordinates are not usable. Fix them by re-importing with the right coordinate system.</p>
          <ul className="gplain">{notDrawn.slice(0, 30).map(({ f, why }) => <li key={f.id}><button className="glink" onClick={() => onSelect?.(f.id)}>{f.name || f.id}</button> · {why}</li>)}</ul>
          {notDrawn.length > 30 && <p className="gsub">and {notDrawn.length - 30} more.</p>}
        </section>
      )}
      <label className="grow-row"><input type="checkbox" checked={showConflicts} onChange={(e) => setShowConflicts(e.target.checked)} /> <span>Show potential-conflict markers</span></label>
      {children}
    </div>
  );
}

function LayerRow({ l, level, on, toggle, count, why, opacity, tuning, setTune, setOpacity }: { l: LayerDef; level: ViewLevel; on: boolean; toggle: () => void; count: number; why?: { short: string; long: string }; opacity: number; tuning: boolean; setTune: (v: boolean) => void; setOpacity: (v: number) => void }) {
  const avail = levelAtLeast(level, l.minLevel);
  return (
    <div className={`glayer${avail ? '' : ' is-off'}`}>
      <button className="glayer__eye" disabled={!avail} aria-pressed={on && avail} aria-label={`${on ? 'Hide' : 'Show'} ${l.label}`} onClick={toggle}>{on && avail ? <Eye size={15} /> : <EyeOff size={15} />}</button>
      <Swatch l={l} />
      <button className="glayer__name" onClick={() => setTune(!tuning)} disabled={!avail} title="Adjust opacity">{l.label}</button>
      <span className={`glayer__n${avail && count === 0 ? ' is-empty' : ''}`} title={avail ? why?.long : undefined}>{avail ? (count || why?.short || 'Empty') : LEVELS.find((x) => x.id === l.minLevel)!.label}</span>
      {avail && why && <p className="glayer__why">{why.long}</p>}
      {tuning && avail && <label className="glayer__op"><span className="sr-only">{l.label} opacity</span><input type="range" min={0.1} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} /> {Math.round(opacity * 100)}%</label>}
    </div>
  );
}

export function Swatch({ l, color }: { l: LayerDef; color?: string }) {
  const c = color ?? l.color;
  if (l.geometry === 'point') return <i className="gsw gsw--pt" style={{ background: c }} aria-hidden>{l.symbol}</i>;
  if (l.geometry === 'polygon') return <i className="gsw gsw--poly" style={{ borderColor: c, background: `${c}22` }} aria-hidden />;
  return <i className="gsw gsw--line" style={{ background: c }} aria-hidden />;
}

export function FiltersPanel({ f, set, projects, projectId, setProject, sources, crews }: {
  f: MapFilters; set: (f: MapFilters) => void; projects: Project[]; projectId: string; setProject: (id: string) => void;
  sources: { k: string; n: number }[]; crews: { id: string; name: string }[];
}) {
  const chip = <K extends keyof MapFilters>(key: K, v: string, label: string) => {
    const arr = (f[key] ?? []) as unknown as string[];
    return <button key={v} className={`gchip${arr.includes(v) ? ' is-on' : ''}`} aria-pressed={arr.includes(v)} onClick={() => set({ ...f, [key]: toggleIn(arr, v) })}>{label}</button>;
  };
  return (
    <div className="gstack">
      <div className="ghead-row"><h4 className="gh">Filters</h4>{activeFilterCount(f) > 0 && <button className="glink" onClick={() => set(EMPTY_FILTERS)}>Clear all ({activeFilterCount(f)})</button>}</div>
      <label className="gfield">Project
        <select className="select" value={projectId} onChange={(e) => setProject(e.target.value)}><option value="all">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </label>
      <fieldset className="gfs"><legend>Infrastructure category</legend><div className="gchips">{(['fiber', 'construction', 'utility', 'field'] as const).map((c) => chip('categories', c, CATEGORY_LABEL[c]))}</div></fieldset>
      <fieldset className="gfs"><legend>Construction status</legend><div className="gchips">{CONSTRUCTION_ORDER.map((s) => chip('statuses', s, CONSTRUCTION[s].label))}{chip('statuses', 'none', 'Not set')}</div></fieldset>
      <fieldset className="gfs"><legend>Data confidence (ASCE 38-22)</legend>
        <div className="gchips">{QUALITY_ORDER.map((q) => chip('quality', q, q))}{chip('quality', 'none', 'No level')}</div>
        <label className="grow-row"><input type="checkbox" checked={f.lowConfidenceOnly} onChange={(e) => set({ ...f, lowConfidenceOnly: e.target.checked })} /> <span>Only low-confidence records</span></label>
      </fieldset>
      <fieldset className="gfs"><legend>Record origin</legend><div className="gchips">{chip('origins', 'field_verified', 'Field verified')}{chip('origins', 'asbuilt', 'As-built drawings')}{chip('origins', 'customer', 'Customer / owner records')}{chip('origins', 'inferred', 'Inferred (unconfirmed)')}{chip('origins', 'company', 'Other company records')}{chip('origins', 'company_gis', 'Company GIS (GIS Cloud)')}{chip('origins', 'official_record', 'Official public records')}{chip('origins', 'regional_dataset', 'Regional datasets')}{chip('origins', 'community', 'OpenStreetMap')}{chip('origins', 'discovered', 'Discovered layers')}</div></fieldset>
      <fieldset className="gfs"><legend>Verification status</legend><div className="gchips">{VERIFICATION_ORDER.map((v) => chip('vstatus', v, VERIFICATION[v].label))}{chip('verification', 'needs_verification', 'Verification requested')}</div>
        <p className="gsub">Verified needs documented field evidence. Being in a source, even an official one, is records-based.</p></fieldset>
      <fieldset className="gfs"><legend>Potential conflicts</legend><div className="gchips">{(['high', 'medium', 'low', 'info'] as Severity[]).map((s) => chip('severity', s, SEVERITY_LABEL[s]))}</div></fieldset>
      <fieldset className="gfs"><legend>Field capture review</legend><div className="gchips">{chip('captureReview', 'pending', 'Pending')}{chip('captureReview', 'approved', 'Approved')}{chip('captureReview', 'rejected', 'Rejected')}</div></fieldset>
      <fieldset className="gfs"><legend>Latest activity</legend>
        <div className="gdates"><label>From <input className="input" type="date" value={f.from ?? ''} onChange={(e) => set({ ...f, from: e.target.value || undefined })} /></label><label>To <input className="input" type="date" value={f.to ?? ''} onChange={(e) => set({ ...f, to: e.target.value || undefined })} /></label></div>
      </fieldset>
      {sources.length > 0 && <fieldset className="gfs"><legend>Source</legend><div className="gchips">{sources.slice(0, 14).map((s) => chip('sources', s.k, `${s.k} (${s.n})`))}</div></fieldset>}
      <fieldset className="gfs"><legend>Assigned crew</legend>{crews.length === 0 ? <p className="gsub">No records have a crew assigned yet. Assign one from an asset’s details.</p> : <div className="gchips">{crews.map((c) => chip('crews', c.id, c.name))}</div>}</fieldset>
    </div>
  );
}

export function ConflictsPanel({ conflicts, settings, setSettings, projects, selectedId, onShow }: {
  conflicts: Conflict[]; settings: ConflictSettings; setSettings: (s: ConflictSettings) => void; projects: Project[]; selectedId?: string; onShow: (c: Conflict) => void;
}) {
  const [cfg, setCfg] = useState(false);
  const by = useMemo(() => conflicts.reduce<Record<string, number>>((a, c) => ({ ...a, [c.severity]: (a[c.severity] ?? 0) + 1 }), {}), [conflicts]);
  const num = (k: keyof ConflictSettings, label: string) => (
    <label className="gfield gfield--inline">{label}
      <span><input className="input" type="number" min={0.1} step={0.1} value={settings[k]} onChange={(e) => { const v = Number(e.target.value); if (v > 0) setSettings({ ...settings, [k]: v }); }} /> m <span className="gsub">({formatLength(settings[k])})</span></span>
    </label>
  );
  return (
    <div className="gstack">
      <p className="gwarn">{SAFETY_NOTICE}</p>
      <p className="gsub">These are <b>potential</b> conflicts found by comparing planned excavation with the records in this workspace. A line crossing on the map is not proof of a physical conflict, and no warning does not mean an area is clear. Every result needs professional verification.</p>
      <div className="gsev">{(['high', 'medium', 'low', 'info'] as Severity[]).map((s) => <span key={s} className={`gsev__b gsev__b--${s}`}>{SEVERITY_LABEL[s]} <b>{by[s] ?? 0}</b></span>)}</div>
      <button className="glink" onClick={() => setCfg(!cfg)} aria-expanded={cfg}>{cfg ? 'Hide' : 'Adjust'} distance thresholds</button>
      {cfg && (
        <div className="gcard">
          {num('highM', 'High at or under')}{num('mediumM', 'Medium at or under')}{num('lowM', 'Low at or under')}{num('unverifiedRadiusM', 'Flag work with no records within')}
          <p className="gsub">Severity goes up one level when the nearby record is low confidence (estimated, outdated, unknown, or no supported quality level). Company-owned infrastructure is screened one level lower than third-party utilities.</p>
          <Button size="sm" onClick={() => setSettings(DEFAULT_SETTINGS)}>Reset to defaults</Button>
        </div>
      )}
      {conflicts.length === 0 ? <p className="gempty">No potential conflicts with the current records and filters. Planned work is screened when it is drawn as a proposal or has a planned, scheduled or in-progress construction status.</p> : (
        <ul className="gconf">{conflicts.map((c) => (
          <li key={c.id} className={`gconf__i gconf__i--${c.severity}${c.id === selectedId ? ' is-sel' : ''}`}>
            <button className="gconf__head" onClick={() => onShow(c)}>
              <span className={`gsev__dot gsev__dot--${c.severity}`} aria-hidden />
              <span><b>{c.title}</b><span className="gsub block">{KIND_LABEL[c.kind]} · {SEVERITY_LABEL[c.severity]}{c.design.projectId ? ` · ${projects.find((p) => p.id === c.design.projectId)?.name ?? ''}` : ''}</span></span>
            </button>
            {c.id === selectedId && <ConflictDetail c={c} />}
          </li>
        ))}</ul>
      )}
    </div>
  );
}

export function ConflictDetail({ c }: { c: Conflict }) {
  return (
    <div className="gconf__body">
      <p className="gsub">Location: {c.at[0].toFixed(6)}, {c.at[1].toFixed(6)}{typeof c.distanceM === 'number' ? ` · recorded separation ${formatLength(c.distanceM)}` : ''}</p>
      <h5>Records involved</h5>
      <ul className="gplain"><li>{c.design.name} — {c.design.label}</li>{c.other && <li>{c.other.name} — {c.other.label}</li>}</ul>
      <h5>Why it was flagged</h5>
      <ul className="gplain">{c.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
      <h5>Suggested investigation</h5>
      <ul className="gplain">{c.investigate.map((r, i) => <li key={i}>{r}</li>)}</ul>
      <p className="gsub">Potential conflict only. Requires professional verification.</p>
    </div>
  );
}

export function ViewsPanel({ views, canSave, onSave, onApply, onDelete }: {
  views: SavedMapView[]; canSave: boolean; onSave: (name: string) => void; onApply: (v: SavedMapView) => void; onDelete: (v: SavedMapView) => void;
}) {
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <div className="gstack">
      <div>
        <label className="gfield">Save the current view
          <span className="grow-row"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Katy bores, field view" disabled={!canSave} />
            <Button variant="primary" size="sm" icon={<Save size={14} />} disabled={!canSave || !name.trim()} onClick={() => { onSave(name.trim()); setName(''); }}>Save</Button></span>
        </label>
        <p className="gsub">{canSave ? 'Saves position, rotation, tilt, basemap, layers, filters and project. Shared with everyone in this company.' : 'Your role can open saved views but cannot save new ones.'}</p>
      </div>
      {views.length === 0 ? <p className="gempty">No saved views yet.</p> : (
        <ul className="glist">{views.map((v) => (
          <li key={v.id}>
            <button className="glist__main" onClick={() => onApply(v)}><b>{v.name}</b><span className="gsub">{LEVELS.find((l) => l.id === v.level)?.label} · {v.base}{v.createdBy ? ` · ${v.createdBy}` : ''}</span></button>
            {canSave && (confirm === v.id
              ? <span className="grow-row"><Button size="sm" variant="danger" onClick={() => { onDelete(v); setConfirm(null); }}>Delete</Button><Button size="sm" onClick={() => setConfirm(null)}>Keep</Button></span>
              : <button className="gicon" aria-label={`Delete view ${v.name}`} onClick={() => setConfirm(v.id)}><Trash2 size={15} /></button>)}
          </li>
        ))}</ul>
      )}
    </div>
  );
}

const CLASS_SHORT: Record<string, string> = { company_gis: 'GIS Cloud', official_record: 'official record', regional_dataset: 'regional', community: 'community', discovered: 'discovered, not reviewed' };
export function Legend({ on, level, colorMode, conflicts, counts = {}, publicSources = [] }: { on: Set<LayerId>; level: ViewLevel; colorMode: ColorMode; conflicts: boolean; counts?: Record<string, number>; publicSources?: { name: string; cls: string; n: number }[] }) {
  const [open, setOpen] = useState(() => typeof window === 'undefined' || window.innerWidth >= 1440);
  const shown = LAYERS.filter((l) => on.has(l.id) && levelAtLeast(level, l.minLevel));
  return (
    <div className={`glegend${open ? '' : ' is-closed'}`}>
      <button className="glegend__t" onClick={() => setOpen(!open)} aria-expanded={open}>Legend {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button>
      {open && (
        <div className="glegend__b">
          {colorMode === 'layer' && shown.filter((l) => counts[l.id]).map((l) => <div key={l.id} className="glegend__r"><Swatch l={l} /> {l.label}<em> · {counts[l.id].toLocaleString()}</em></div>)}
          {colorMode === 'layer' && shown.some((l) => !counts[l.id]) && <p className="gsub">{shown.filter((l) => !counts[l.id]).length} layer{shown.filter((l) => !counts[l.id]).length === 1 ? '' : 's'} on with no records here.</p>}
          {colorMode === 'status' && <>{CONSTRUCTION_ORDER.map((s) => <div key={s} className="glegend__r"><i className="gsw gsw--line" style={{ background: CONSTRUCTION[s].color }} /> {CONSTRUCTION[s].label}</div>)}<div className="glegend__r"><i className="gsw gsw--line" style={{ background: '#52525b' }} /> Not set / third-party</div></>}
          {colorMode === 'quality' && <>{QUALITY_ORDER.map((q) => <div key={q} className="glegend__r"><i className="gsw gsw--line" style={{ background: QUALITY[q].color }} /> {q}</div>)}<div className="glegend__r"><i className="gsw gsw--line" style={{ background: '#52525b' }} /> No quality level</div></>}
          {shown.length === 0 && colorMode === 'layer' && <p className="gsub">No layers shown.</p>}
          <div className="glegend__sep" />
          <div className="glegend__r"><i className="gdash gdash--solid" /> Recorded / verified</div>
          <div className="glegend__r"><i className="gdash gdash--dash" /> Proposed</div>
          <div className="glegend__r"><i className="gdash gdash--dot" /> Estimated / unknown</div>
          <div className="glegend__r"><i className="gdash gdash--dashdot" /> Outdated (public fiber: abandoned)</div>
          {counts.telecom ? <div className="glegend__r"><i className="gdash gdash--aerial" /> Public fiber stated as aerial (thicker = long-haul/middle-mile, thinner = drop)</div> : null}
          {on.has('progress') && <div className="glegend__r"><i className="gsw gsw--line" style={{ background: '#2db35a', height: 5 }} /> As-built (field recorded)</div>}
          {conflicts && <div className="glegend__r"><i className="gwarn-dot" /> Potential conflict</div>}
          {publicSources.length > 0 && <><div className="glegend__sep" /><p className="gsub">Public records in view (faded, no white core; not verified):</p>{publicSources.slice(0, 6).map((p) => <div key={p.name} className="glegend__src">{p.name} · {p.n.toLocaleString()} · {CLASS_SHORT[p.cls] ?? p.cls}</div>)}</>}
          {colorMode === 'layer' && <p className="gsub">Symbol ring = position status ({CONFIDENCE_ORDER.slice(0, 3).map((c) => CONFIDENCE[c].label).join(', ')}…).</p>}
        </div>
      )}
    </div>
  );
}

export function LimitsPanel({ aiConfigured }: { aiConfigured: boolean | null }) {
  const row = (ok: boolean | null, title: string, text: string) => <li className="glim"><Badge tone={ok ? 'success' : ok === null ? 'neutral' : 'warning'} dot>{ok ? 'Working' : ok === null ? 'Checking' : 'Needs setup'}</Badge><div><b>{title}</b><p className="gsub">{text}</p></div></li>;
  return (
    <div className="gstack">
      <p className="gwarn">{SAFETY_NOTICE}</p>
      <ul className="gplain">
        {row(true, 'Map, layers, filters, measuring, drawing', 'Records are saved to your company with row-level security. Only members of your company can read them.')}
        {row(true, 'Imports', 'GeoJSON, GeoPackage, KML/KMZ, GPX, CSV (lat/lon, x/y or WKT) and zipped Shapefiles, with coordinate-system conversion (checked against QGIS) and a review step. CAD (DXF/DWG) must be exported to Shapefile or GeoJSON first.')}
        {row(true, 'Spatial analysis and export', 'Buffer, intersection, proximity and select-by-area queries (Analyze), measured on the WGS 84 ellipsoid and checked against QGIS. Results and map records export to GeoJSON or CSV with their source information.')}
        {row(true, 'Conflict screening and confidence', 'Runs in your browser on the records loaded in this workspace. Comfortable up to tens of thousands of records per company.')}
        {row(MAP_PROVIDER !== 'public', 'Licensed basemaps', MAP_PROVIDER === 'public' ? 'Basemap tiles come from public evaluation servers (OpenStreetMap and Esri) that are not licensed for a commercial product. Set VITE_MAPBOX_TOKEN in Vercel.' : 'Basemaps and address search use your map provider.')}
        {row(aiConfigured, 'AI infrastructure assistant', aiConfigured ? 'Answers from your company’s records only, and labels its interpretations as suggestions. An owner or admin turns it on in AI & Automation → Setup.' : 'Needs ANTHROPIC_API_KEY in the server environment, then an owner or admin turns it on.')}
        {row(false, 'GPS / locator equipment', 'Phone and tablet GPS works now. High-accuracy receivers (for example Trimble, Emlid, Juniper) work when they share their position through the device’s location service. Direct locator integrations are not built yet.')}
        {row(true, 'Live GIS services', 'Public ArcGIS feature services, WFS and GeoJSON load for the area on screen (Data sources). WMS, WMTS/XYZ and ArcGIS map services can be added as image layers (Layers → Map service layers) when the service allows browser access (CORS).')}
        {row(false, 'Licensed GIS providers', 'Services that need an account key are not connected: keys are kept on the server only, and each provider needs its own agreement and setup.')}
      </ul>
      <p className="gsub"><Link className="link" to="/projects">Back to projects</Link></p>
    </div>
  );
}
