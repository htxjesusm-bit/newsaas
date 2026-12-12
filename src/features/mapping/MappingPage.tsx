import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSession } from '@/core/company/SessionProvider';
import { LAYERS, LAYER_BY_ID, LEVELS, SAFETY_NOTICE, SAMPLE_NOTICE, levelAtLeast } from '@/core/gis/meta';
import { centerOf, findConflicts, formatLength, geometryPoints, nearestPointOn, pathLengthM, type Conflict } from '@/core/gis/geo';
import type { BaseMap, Confidence, GisFeature, LatLng, LayerId, SavedMapView, ViewLevel } from '@/core/gis/types';
import { CONFIDENCE_ORDER } from '@/core/gis/meta';
import { uid } from '@/core/ids';
import { TabBar } from '@/components/ui/TabBar';
import { Badge } from '@/components/ui/Badge';
import { MapCanvas, type MapHandle } from './MapCanvas';
import { MapSearch, type SearchHit } from './MapSearch';
import { AssetPanel } from './AssetPanel';
import { DRAW_TOOLS, ToolsPanel, type Tool } from './ToolsPanel';
import { CapturePanel, type CaptureDraft } from './CapturePanel';
import { ConflictsPanel, LayersPanel, LimitsPanel, ViewsPanel } from './Panels';

type PanelTab = 'asset' | 'layers' | 'conflicts' | 'tools' | 'capture' | 'views' | 'limits';

export function MappingPage() {
  const { data, company, isDemo, can, addFeature, addCapture } = useSession();
  const [params, setParams] = useSearchParams();
  const map = useRef<MapHandle>(null);
  const projectId = params.get('project') ?? 'all';
  const activeProjects = data.projects;

  const [level, setLevel] = useState<ViewLevel>('field');
  const [base, setBase] = useState<BaseMap>('street');
  const [on, setOn] = useState<Set<LayerId>>(() => new Set(LAYERS.filter((l) => l.defaultOn).map((l) => l.id)));
  const [conf, setConf] = useState<Set<Confidence>>(() => new Set(CONFIDENCE_ORDER));
  const [showConflicts, setShowConflicts] = useState(true);
  const [selectedId, setSelectedId] = useState<string>();
  const [tab, setTab] = useState<PanelTab>('layers');
  const [tool, setTool] = useState<Tool>({ mode: 'none' });
  const [picking, setPicking] = useState(false);
  const [capDraft, setCapDraft] = useState<CaptureDraft>({});
  const [flash, setFlash] = useState('');
  const viewsKey = `fiberops.mapviews.${company.id}`;
  const [views, setViews] = useState<SavedMapView[]>([]);

  useEffect(() => {
    try { setViews(JSON.parse(localStorage.getItem(viewsKey) ?? '[]')); } catch { setViews([]); }
  }, [viewsKey]);
  const persistViews = (v: SavedMapView[]) => { setViews(v); localStorage.setItem(viewsKey, JSON.stringify(v)); };

  const all = data.gis.features;
  const highlightParam = params.get('highlight') ?? '';
  const highlighted = useMemo(() => {
    const names = new Set(highlightParam.split(',').filter(Boolean));
    return all.filter((f) => names.has(f.name));
  }, [all, highlightParam]);
  const highlightIds = useMemo(() => new Set(highlighted.map((f) => f.id)), [highlighted]);
  const scoped = useMemo(() => all.filter((f) => projectId === 'all' || f.projectId === projectId || highlightIds.has(f.id)), [all, projectId, highlightIds]);
  const visible = useMemo(() => scoped.filter((f) => highlightIds.has(f.id) || (on.has(f.layer) && levelAtLeast(level, LAYER_BY_ID[f.layer].minLevel) && conf.has(f.confidence))), [scoped, on, level, conf, highlightIds]);
  const conflicts = useMemo(() => findConflicts(scoped), [scoped]);
  const captures = useMemo(() => data.gis.captures.filter((c) => projectId === 'all' || !c.projectId || c.projectId === projectId), [data.gis.captures, projectId]);
  const counts = useMemo(() => scoped.reduce<Record<string, number>>((a, f) => ({ ...a, [f.layer]: (a[f.layer] ?? 0) + 1 }), { captures: captures.length }), [scoped, captures]);
  const selected = all.find((f) => f.id === selectedId);

  // Fit to the project (or everything) when the project scope changes.
  useEffect(() => {
    const pts = (highlighted.length ? highlighted : scoped).flatMap((f) => geometryPoints(f.geometry));
    const proj = data.projects.find((p) => p.id === projectId);
    const t = setTimeout(() => {
      if (pts.length) map.current?.fit(pts);
      else if (proj?.gps) map.current?.setView([proj.gps.lat, proj.gps.lng], 15);
    }, 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, company.id, highlightParam]);

  useEffect(() => { setCapDraft((d) => ({ ...d, projectId: projectId === 'all' ? undefined : projectId })); }, [projectId]);

  useEffect(() => { setSelectedId(undefined); setTool({ mode: 'none' }); setPicking(false); setCapDraft({}); }, [company.id]);

  const say = (m: string) => { setFlash(m); setTimeout(() => setFlash(''), 3500); };
  const select = useCallback((id: string | undefined) => { setSelectedId(id); if (id) setTab('asset'); }, []);
  const zoomTo = (f: GisFeature) => { const g = f.geometry; if (g.kind === 'point') map.current?.flyTo(g.at, 18); else map.current?.fit(geometryPoints(g)); };
  const toggle = <T,>(set: Set<T>, v: T) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n; };

  const onMapClick = (p: LatLng) => {
    if (tool.mode !== 'none') { setTool({ ...tool, points: [...tool.points, p] } as Tool); return; }
    if (picking) { setCapDraft((d) => ({ ...d, position: p })); setPicking(false); return; }
    setSelectedId(undefined);
  };
  const onDbl = () => { if (tool.mode !== 'none' && tool.points.length > 0) say('Use “Save as proposed” or “Done” in the Tools tab to finish.'); };

  const pick = (h: SearchHit | { kind: 'capture'; c: { position?: LatLng } }) => {
    if (h.kind === 'capture') { if (h.c.position) map.current?.flyTo(h.c.position, 18); return; }
    if (h.kind === 'address') { map.current?.flyTo(h.at, 17); say('Address located. Positions from address search are approximate.'); return; }
    if (h.kind === 'project') { setParams({ project: h.id }); return; }
    const f = all.find((x) => x.id === h.id);
    if (f) { if (projectId !== 'all' && f.projectId !== projectId) setParams(f.projectId ? { project: f.projectId } : {}); zoomTo(f); select(f.id); }
  };

  const showConflict = (c: Conflict) => {
    const at = nearestPointOn(geometryPoints(c.design.geometry), geometryPoints(c.utility.geometry));
    map.current?.flyTo(at, 19); setSelectedId(c.design.id);
  };

  const saveDrawn = ({ projectId: pid, name, layer, points }: { projectId: string; name: string; layer: LayerId; points: LatLng[] }) => {
    const def = DRAW_TOOLS.find((d) => d.layer === layer)!;
    const geometry = def.closed ? { kind: 'polygon' as const, ring: points } : { kind: 'line' as const, path: points };
    const id = addFeature({
      projectId: pid, layer, name, label: def.noun, confidence: 'proposed', source: 'Drawn in FiberOps (design proposal)', status: 'Planned (draft)',
      geometry, details: def.closed ? {} : { 'Drawn length': formatLength(pathLengthM(points)) }, connectedTo: [], documents: [],
    }, 'Proposal drawn on the map (session only).');
    setTool({ mode: 'none' });
    if (!on.has(layer)) setOn((s) => new Set(s).add(layer));
    setSelectedId(id); setTab('asset'); say('Saved as a Proposed feature for this session. It is a design, not a verified location.');
  };

  const draft = tool.mode === 'none' ? null : { points: tool.points, closed: tool.mode === 'measure_area' || (tool.mode === 'draw' && DRAW_TOOLS.find((d) => d.layer === tool.layer)!.closed) };

  const saveView = (name: string) => {
    const v = map.current!.view();
    persistViews([{ id: uid('mv'), name, center: v.center, zoom: v.zoom, base, level, layers: [...on], projectId: projectId === 'all' ? undefined : projectId }, ...views]);
    say(`View “${name}” saved in this browser.`);
  };
  const applyView = (v: SavedMapView) => {
    setBase(v.base); setLevel(v.level); setOn(new Set(v.layers));
    setParams(v.projectId ? { project: v.projectId } : {});
    setTimeout(() => map.current?.setView(v.center, v.zoom), 80);
  };

  const tabs = [
    { id: 'layers', label: 'Layers' },
    { id: 'asset', label: 'Asset' },
    { id: 'conflicts', label: 'Conflicts', count: conflicts.length },
    { id: 'tools', label: 'Tools' },
    { id: 'capture', label: 'Field capture' },
    { id: 'views', label: 'Saved views', count: views.length },
    { id: 'limits', label: 'Data & limits' },
  ];

  return (
    <div className="page mapws">
      <header className="page-head page-head--row">
        <div>
          <p className="eyebrow">Section 3 · {company.name}</p>
          <h1>Mapping & GIS</h1>
          <p className="lede">Routes, structures and recorded utilities, with the confidence of every record shown.</p>
        </div>
        <div className="mapws__controls">
          <label className="sr-only" htmlFor="mproj">Project workspace</label>
          <select id="mproj" className="select" value={projectId} onChange={(e) => setParams(e.target.value === 'all' ? {} : { project: e.target.value })}>
            <option value="all">All projects</option>
            {activeProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <div className="seg seg--text" role="group" aria-label="View level">
            {LEVELS.map((l) => <button key={l.id} className={level === l.id ? 'is-active' : ''} onClick={() => setLevel(l.id)} title={l.hint} aria-pressed={level === l.id}>{l.label}</button>)}
          </div>
        </div>
      </header>

      <p className="notice notice--warn mapws__safety" role="note">{isDemo && <b>Sample data. </b>}{isDemo ? SAMPLE_NOTICE + ' ' : ''}{SAFETY_NOTICE}</p>

      <MapSearch features={scoped} projects={activeProjects} captures={captures} onPick={pick} />
      <p className="sub mapws__hint">{LEVELS.find((l) => l.id === level)!.hint}. {flash && <b role="status">{flash}</b>}</p>

      <div className="mapws__body">
        <div className="mapws__map">
          <MapCanvas ref={map} features={visible} captures={on.has('captures') && levelAtLeast(level, 'field') ? captures : []} base={base} selectedId={selectedId} highlightIds={highlightIds}
            showProgress={on.has('progress')} conflicts={conflicts} showConflicts={showConflicts} draft={draft} picking={picking}
            onSelect={select} onMapClick={onMapClick} onMapDblClick={onDbl} />
          {highlighted.length > 0 && <div className="mapws__trace" role="status">Showing {highlighted.length} traced fiber asset{highlighted.length > 1 ? 's' : ''} <Link className="link" to="/fiber/trace">Back to trace</Link> <button className="link-btn" onClick={() => { const n = new URLSearchParams(params); n.delete('highlight'); setParams(n); }}>Clear</button></div>}
          <div className="mapws__badge"><Badge tone={conflicts.some((c) => c.level === 'high') ? 'danger' : 'neutral'}>{conflicts.length} possible conflict{conflicts.length === 1 ? '' : 's'}</Badge> <Badge>{visible.length} shown</Badge></div>
          {(tool.mode !== 'none' || picking) && <div className="mapws__mode" role="status">{picking ? 'Click the map to set the location' : 'Click the map to add points'}</div>}
        </div>
        <aside className="mapws__panel" aria-label="Map tools">
          <TabBar label="Map panels" items={tabs} active={tab} onSelect={(t) => setTab(t as PanelTab)} />
          <div className="mapws__panelbody">
            {tab === 'layers' && <LayersPanel base={base} setBase={setBase} level={level} on={on} toggle={(l) => setOn((s) => toggle(s, l))} conf={conf} toggleConf={(c) => setConf((s) => toggle(s, c))} showConflicts={showConflicts} setShowConflicts={setShowConflicts} counts={counts} />}
            {tab === 'asset' && (selected
              ? <AssetPanel key={selected.id} feature={selected} level={level} features={all} onSelect={(id) => { const f = all.find((x) => x.id === id); if (f) { zoomTo(f); select(id); } }} onZoom={zoomTo}
                  onAddNote={(f) => { setCapDraft({ featureId: f.id, projectId: f.projectId, position: centerOf(f.geometry) }); setTab('capture'); }} />
              : <p className="empty">Select an object on the map, or search for one, to see its details.</p>)}
            {tab === 'conflicts' && <ConflictsPanel conflicts={conflicts} projects={activeProjects} onShow={showConflict} />}
            {tab === 'tools' && <ToolsPanel tool={tool} setTool={setTool} canDraw={can('projects.manage')} projects={activeProjects} defaultProject={projectId === 'all' ? undefined : projectId} onSave={saveDrawn} />}
            {tab === 'capture' && <CapturePanel projects={activeProjects} captures={captures} draft={capDraft} setDraft={setCapDraft} picking={picking} setPicking={(b) => { setPicking(b); if (b) setTool({ mode: 'none' }); }}
              onSubmit={(c) => { addCapture(c); say('Saved for this session. Not synced anywhere.'); }} onFocus={(c) => c.position && map.current?.flyTo(c.position, 18)} />}
            {tab === 'views' && <ViewsPanel views={views} onSave={saveView} onApply={applyView} onDelete={(id) => persistViews(views.filter((v) => v.id !== id))} />}
            {tab === 'limits' && <LimitsPanel isDemo={isDemo} />}
          </div>
        </aside>
      </div>
    </div>
  );
}
