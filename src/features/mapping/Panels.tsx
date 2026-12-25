import { useMemo, useState } from 'react';

import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Eye, EyeOff, Save, Trash2 } from 'lucide-react';
import { BASEMAPS, IMAGERY, type BaseMapId } from '@/config/map';
import { CATEGORY_LABEL, CONSTRUCTION, CONSTRUCTION_ORDER, LAYERS, LEVELS, QUALITY_ORDER, SAFETY_NOTICE, levelAtLeast, type LayerDef } from '@/core/gis/meta';
import { DEFAULT_SETTINGS, KIND_LABEL, SEVERITY_LABEL, type Conflict, type ConflictSettings, type Severity } from '@/core/gis/conflicts';
import { EMPTY_FILTERS, activeFilterCount, type MapFilters } from '@/core/gis/filters';
import { VERIFICATION, VERIFICATION_ORDER } from '@/core/gis/verification';
import { formatLength } from '@/core/gis/geo';
import type { GisFeature, LayerId, SavedMapView, ViewLevel } from '@/core/gis/types';
import type { Project } from '@/core/data/types';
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
        <div className="gbase">{BASEMAPS.map((b) => <button key={b.id} className={`gbase__opt gbase__opt--${b.id}${base === b.id ? ' is-on' : ''}`} aria-pressed={base === b.id} title={IMAGERY.find((i) => i.id === b.id)?.about} onClick={() => setBase(b.id)}><i aria-hidden /> {b.label}</button>)}</div>
        {IMAGERY.some((i) => i.id === base) && <p className="gsub">Clouds or haze here? Try another picture: {IMAGERY.filter((i) => i.id !== base).map((i) => i.label).join(' or ')}.</p>}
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
          <p className="gerr"><b>{notDrawn.length} record{notDrawn.length > 1 ? 's are' : ' is'} not drawn</b> because the stored coordinates are not usable. They are kept in your records. Contact Ractify support to correct them.</p>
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

/** A light swatch needs a dark symbol. */
const pale = (hex: string) => { const n = parseInt(hex.slice(1, 7), 16); return (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 140; };

export function Swatch({ l, color }: { l: LayerDef; color?: string }) {
  const c = color ?? l.color;
  if (l.geometry === 'point') return <i className="gsw gsw--pt" style={{ background: c, color: pale(c) ? 'var(--black)' : undefined }} aria-hidden>{l.symbol}</i>;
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
      {projects.length > 0 && (
      <label className="gfield">Project
        <select className="select" value={projectId} onChange={(e) => setProject(e.target.value)}><option value="all">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </label>)}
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

export function ConflictsPanel({ conflicts, settings, setSettings, projects, selectedId, onShow, area }: {
  conflicts: Conflict[]; settings: ConflictSettings; setSettings: (s: ConflictSettings) => void; projects: Project[]; selectedId?: string; onShow: (c: Conflict) => void;
  /** Set while the list is limited to the selected area; `total` counts every conflict on the map. */
  area?: { total: number; clear: () => void };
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
      <details className="ghelp"><summary>These are potential conflicts, not confirmed ones</summary><p className="gsub">Planned excavation is compared with the records in this workspace. A line crossing on the map is not proof of a physical conflict, and no warning does not mean an area is clear. {SAFETY_NOTICE}</p></details>
      {area && <p className="gnote">Showing {conflicts.length} of {area.total} in the selected area. <button className="glink" onClick={area.clear}>Show all</button></p>}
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

/** Help: what the map can and cannot tell you, and how to use it. */
export function LimitsPanel({ aiConfigured }: { aiConfigured: boolean | null }) {
  const tip = (title: string, text: string) => <li><b>{title}</b><p className="gsub">{text}</p></li>;
  return (
    <div className="gstack">
      <section>
        <h4 className="gh">Before you dig</h4>
        <p className="gnote">{SAFETY_NOTICE}</p>
        <p className="gsub">Records come from many owners and differ in age and accuracy. Coverage is not complete anywhere, and an empty map does not mean the ground is clear. Each record shows its source, and whether its depth is on record or estimated.</p>
      </section>
      <section>
        <h4 className="gh">Using the map</h4>
        <ul className="gplain ghelplist">
          {tip('Select an area', 'Choose Select area, then hold and drag across the map. Find utilities, review conflicts or start a field record for it.')}
          {tip('3D', 'Zoom in until the scale bar reads 50 m or 100 ft: the 3D button appears. Pipes are drawn at the depth on record; banded pipes use a typical depth. Zooming out returns to 2D.')}
          {tip('Make room', 'Drag the handle on a panel to resize it or tuck it away. Nothing you entered is lost.')}
          {tip('Analyze', 'Finds records within a distance of a route, point or record, or inside the selected area. Results export to GeoJSON or CSV.')}
          {tip('Field records', 'Capture saves photos, notes and positions from a phone or tablet. They change the map only after review.')}
          {tip('AI', aiConfigured === false ? 'The assistant is not available right now.' : 'Answers come from your company’s records and are suggestions to check. It is on for every company; an owner or admin can turn it off in Ractify AI → AI setup.')}
        </ul>
      </section>
    </div>
  );
}
