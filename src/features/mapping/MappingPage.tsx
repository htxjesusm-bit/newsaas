import { ImageryDetect } from './ImageryDetect';
import { Depth3DView } from './Depth3DView';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Telescope, FolderPlus } from 'lucide-react';
import { AiMark } from '@/components/ui/AiMark';
import { resultPoints, takeFromMap, UTILITY_LAYERS, type AgentAction, type ResearchResult } from '@/core/ai/research';
import { ResearchChat } from '@/features/research/ResearchChat';
import { AlertTriangle, Bookmark, Radar, Box, Camera, ClipboardCheck, Compass, Copy, Crosshair, Database, FileImage, FileUp, Home, Info, Layers, MapPin, PanelLeftClose, PanelLeftOpen, PenTool, Ruler, SlidersHorizontal, SquareDashedMousePointer, X, ZoomIn } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { canWriteCollection } from '@/core/data/permissions';
import { UTILITY_KIND_ORDER, UTILITY_KINDS, utilityKindOf, type UtilityKind } from '@/core/gis/utilityKind';
import { defaultLayers } from '@/core/gis/companyType';
import { accountMapPrefs, flushMapPrefs, localMapPrefs, saveMapPrefs } from './mapPrefs';
import { BASEMAPS, DEFAULT_BASEMAP, type BaseMapId } from '@/config/map';
import { utilitiesVisible } from '@/config/mapVisibility';
import { localTestMode } from '@/config/runtime';
import { LAYERS, LAYER_BY_ID, levelAtLeast } from '@/core/gis/meta';
import { geometryPoints, geometryProblem, M_TO_FT, pathLengthM, formatLength } from '@/core/gis/geo';
import { analyzeConflicts, DEFAULT_SETTINGS, type Conflict, type ConflictSettings } from '@/core/gis/conflicts';
import { conflictingIds } from '@/core/gis/verification';
import { EMPTY_FILTERS, activeFilterCount, filterChoices, matchCapture, matchConflict, matchFeature, type MapFilters } from '@/core/gis/filters';
import { approvalEffect } from '@/core/gis/review';
import type { FieldCapture, GisFeature, LatLng, LayerId, SavedMapView, ViewLevel } from '@/core/gis/types';
import { useAssistantStatus } from '@/core/ai/assistant';
import { uid } from '@/core/ids';
import { MapCanvas, type ColorMode, type MapHandle, type Pick, type UndergroundHit, type UndergroundStats } from './MapCanvas';
import { MapSearch, type SearchHit } from './MapSearch';
import { AssetPanel } from './AssetPanel';
import { ToolsPanel, isClosed, type DrawResult, type Tool } from './ToolsPanel';
import { CapturePanel, RemoveCapture, captureLabel, type CaptureDraft } from './CapturePanel';
import { removeStoredFile } from '@/core/files/storage';
import { ReviewPanel } from './ReviewPanel';
import { ImportPanel, type IncomingData } from './ImportPanel';
import { SourcesPanel } from './SourcesPanel';
import { DrawingsPanel } from './DrawingsPanel';
import { imageCorners } from '@/core/gis/georef';
import type { GisDocument } from '@/core/gis/types';
import { AiPanel } from './AiPanel';
import { useReferenceData, type MapView } from './useReferenceData';
import { useEstimates } from './useEstimates';
import { EstimateDetail } from './EstimateDetail';
import { api } from '@/features/billing/client';
import { UtilityOwners } from './UtilityOwners';
import { PropertyPanel, type PropertyState } from './PropertyPanel';
import { nearestServices, SERVICES } from '@/core/gis/nearest';
import { PublicDataSection, ReferenceDetail, SourceCatalog } from './ReferencePanels';
import { PanelSheet } from './PanelSheet';
import { AreaBar } from './AreaBar';
import { insideRing, ringBounds, ringCenter } from '@/core/gis/area';
import { areaStatus, areaStatusText, type ServedBy, type WaterSystemHere } from '@/core/gis/areaStatus';
import { usePlatformAdmin } from './usePlatformAdmin';
import { GisCloudPanel } from './GisCloudPanel';
import { copyForCompany } from '@/core/gis/reference';
import { AnalysisPanel, ExportSection, OverlaysSection } from './GisPanels';
import type { MapOverlay } from '@/core/gis/overlays';
import type { Geometry } from '@/core/gis/types';
import { ConflictDetail, ConflictsPanel, FiltersPanel, LayersPanel, LimitsPanel, ViewsPanel } from './Panels';


type PanelId = 'layers' | 'filters' | 'asset' | 'conflicts' | 'analyze' | 'tools' | 'capture' | 'review' | 'import' | 'sources' | 'drawings' | 'ai' | 'research' | 'views' | 'info';
const MANAGERS = ['owner', 'admin', 'project_manager'];

const PANEL_ACTIONS: Partial<Record<PanelId, string>> = {
  layers: 'Map layers', filters: 'Utility filters', asset: 'Utility details', analyze: 'Analyze utilities',
  conflicts: 'Identify potential conflicts', ai: 'Ractify AI', tools: 'Draw and measure', capture: 'Capture field records',
};

const RAIL: { id: PanelId; label: string; icon: typeof Layers }[] = [
  { id: 'layers', label: 'Layers', icon: Layers }, { id: 'filters', label: 'Filters', icon: SlidersHorizontal }, { id: 'asset', label: 'Details', icon: MapPin },
  { id: 'conflicts', label: 'Conflicts', icon: AlertTriangle }, { id: 'analyze', label: 'Analyze', icon: Radar }, { id: 'ai', label: 'AI', icon: AiMark }, { id: 'research', label: 'Research', icon: Telescope }, { id: 'capture', label: 'Capture', icon: Camera },
  { id: 'review', label: 'Review', icon: ClipboardCheck }, { id: 'tools', label: 'Draw', icon: PenTool }, { id: 'import', label: 'Import', icon: FileUp }, { id: 'sources', label: 'Data sources', icon: Database }, { id: 'drawings', label: 'Drawings', icon: FileImage },
  { id: 'views', label: 'Views', icon: Bookmark }, { id: 'info', label: 'Help', icon: Info },
];
/** Connecting and loading data is Ractify's job: these panels are for its platform administrators only. */
const OPS_ONLY = new Set<PanelId>(['import', 'sources']);

/** A list kept in this browser per key (useStored merges objects, which does not suit arrays). */
function useStoredList<T>(key: string): [T[], (v: T[]) => void] {
  const read = () => { try { const s = localStorage.getItem(key); const v = s ? JSON.parse(s) : []; return Array.isArray(v) ? v : []; } catch { return []; } };
  const [v, setV] = useState<T[]>(read);
  useEffect(() => { setV(read()); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, (x: T[]) => { setV(x); try { localStorage.setItem(key, JSON.stringify(x)); } catch { /* storage full or blocked */ } }];
}

function useStored<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => { try { const s = localStorage.getItem(key); return s ? { ...init, ...JSON.parse(s) } : init; } catch { return init; } });
  return [v, (x: T) => { setV(x); try { localStorage.setItem(key, JSON.stringify(x)); } catch { /* storage full or blocked */ } }];
}

export function MappingPage() {
  const { can, data, company, role, user, update, addFeature, addFeatures, updateFeature, addCapture, updateCapture, deleteCapture, recordImport, removeImport, sync } = useSession();
  const [params, setParams] = useSearchParams();
  const map = useRef<MapHandle>(null);
  const projectId = params.get('project') ?? 'all';
  const activeProjects = data.projects.filter((p) => !p.archivedAt);
  const canEdit = canWriteCollection(role, 'gis.features');
  const isManager = MANAGERS.includes(role);
  const ai = useAssistantStatus();
  const ops = usePlatformAdmin();
  const rail = RAIL.filter((x) => ops || !OPS_ONLY.has(x.id));

  const [level, setLevel] = useState<ViewLevel>('field');
  // Layers, filters and basemap: the user's saved choices for this company (account copy, see mapPrefs.ts), else the
  // defaults for the company's type.
  const saved = useMemo(() => localMapPrefs(company.id, user.id), [company.id, user.id]);
  const [base, setBase] = useState<BaseMapId>(() => (saved?.base && BASEMAPS.some((b) => b.id === saved.base) ? saved.base : DEFAULT_BASEMAP));
  const [colorMode, setColorMode] = useState<ColorMode>('layer');
  const [on, setOn] = useState<Set<LayerId>>(() => (saved?.layers ? new Set(saved.layers.filter((id) => LAYERS.some((l) => l.id === id))) : defaultLayers(company.companyType)));
  const [opacity, setOpacityMap] = useState<Record<string, number>>({});
  const [filters, setFilters] = useState<MapFilters>(() => (saved?.filters ? { ...EMPTY_FILTERS, ...saved.filters } : EMPTY_FILTERS));
  const prefsReady = useRef(false);
  useEffect(() => {
    let live = true;
    prefsReady.current = false;
    accountMapPrefs(company.id).then((p) => {
      if (!live) return;
      if (p && (!saved || p.at > saved.at)) {
        if (p.layers) setOn(new Set(p.layers.filter((id) => LAYERS.some((l) => l.id === id))));
        if (p.filters) setFilters({ ...EMPTY_FILTERS, ...p.filters });
        if (p.base && BASEMAPS.some((b) => b.id === p.base)) setBase(p.base);
      }
    }).catch(() => { /* the browser copy stands */ }).finally(() => { if (live) setTimeout(() => { prefsReady.current = true; }, 0); });
    return () => { live = false; };
  }, [company.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!prefsReady.current) return;
    saveMapPrefs(company.id, user.id, { layers: [...on], filters, base });
  }, [on, filters, base, company.id, user.id]);
  useEffect(() => { const h = () => void flushMapPrefs(); window.addEventListener('pagehide', h); return () => { window.removeEventListener('pagehide', h); void flushMapPrefs(); }; }, []);
  const [settings, setSettings] = useStored<ConflictSettings>(`gis.conflicts.${company.id}`, DEFAULT_SETTINGS);
  const [showConflicts, setShowConflicts] = useState(true);
  const [sel, setSel] = useState<Pick | undefined>();
  const [panel, setPanel] = useState<PanelId | null>(() => null);
  const [tool, setTool] = useState<Tool>({ mode: 'none' });
  const [picking, setPicking] = useState<false | 'point' | 'path'>(false);
  // Drawings: a pending control-point click on the map, and the drawing records are being traced from.
  const georefPick = useRef<((p: LatLng) => void) | null>(null);
  const [georefArmed, setGeorefArmed] = useState(false);
  const armMapPick = useCallback((cb: ((p: LatLng) => void) | null) => { georefPick.current = cb; setGeorefArmed(!!cb); }, []);
  const [tracingId, setTracingId] = useState<string | null>(null);
  const docs = useMemo(() => data.gis.documents ?? [], [data.gis.documents]);
  const setDocs = useCallback((fn: (d: GisDocument[]) => GisDocument[]) => update((d) => ({ ...d, gis: { ...d.gis, documents: fn(d.gis.documents ?? []) } })), [update]);
  const syncRef = useRef(sync); syncRef.current = sync;
  const waitForSave = useCallback(async () => {
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 500));
      if (syncRef.current.status === 'saved' && syncRef.current.pending === 0) return;
      if (syncRef.current.status === 'error') throw new Error(syncRef.current.message ?? 'Changes could not be saved, so the drawing cannot be read yet.');
    }
    throw new Error('Changes have not reached the server yet. Try again in a moment.');
  }, []);
  const drawingImages = useMemo(() => docs.filter((d) => d.georef && d.image).map((d) => ({ id: d.id, file: d.image!.file, corners: imageCorners({ ...d.georef!, residualsM: [] }, d.image!.width, d.image!.height) })), [docs]);
  const [capDraft, setCapDraft] = useState<CaptureDraft>({});
  const [flash, setFlash] = useState('');
  const [menu, setMenu] = useState<{ at: LatLng; x: number; y: number } | null>(null);
  const [aiFocus, setAiFocus] = useState<LatLng | undefined>();
  const [aiPending, setAiPending] = useState<string | undefined>();
  const [aiHighlight, setAiHighlight] = useState<Set<string>>(new Set());
  // Research agent results drawn on the map (from the Research panel, or handed over by the Research page).
  const [research, setResearch] = useState<{ results: (ResearchResult & { geometry: NonNullable<ResearchResult['geometry']> })[]; focusId?: string } | null>(null);
  const [bearing, setBearing] = useState(0);
  const [pitch, setPitch] = useState(0);
  /** 3D: terrain and hill shading (the tilt alone leaves the ground flat). */
  const [threeD, setThreeD] = useState(false);
  /** 3D cutaway: the ground dimmed, drop lines from the surface to the pipes. */
  const [cutaway, setCutaway] = useState(false);
  /** The records at the last point clicked in 3D, kinds of utility turned off (in 2D and 3D alike), and the one record shown alone. */
  const [stack, setStack] = useState<UndergroundHit[]>([]);
  const [hiddenKinds, setHiddenKinds] = useState<Set<UtilityKind>>(new Set());
  const [alone, setAlone] = useState<string | null>(null);
  const leave3D = useCallback(() => { setStack([]); setAlone(null); }, []);
  const [ugStats, setUgStats] = useState<UndergroundStats | null>(null);
  /** Close enough to the ground for 3D (config/mapScale.ts). */
  const [closeUp, setCloseUp] = useState(false);
  const onCloseUp = useCallback((close: boolean) => { setCloseUp(close); if (!close) { setThreeD(false); setCutaway(false); leave3D(); } }, [leave3D]);
  // The selected area (drag on the map): used by Analyze, Conflicts, Capture, Draw and the research agent.
  const [area, setArea] = useState<LatLng[] | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [areaShape, setAreaShape] = useState<'box' | 'free'>('box');
  const [dragM2, setDragM2] = useState<number | null>(null);
  const [areaRun, setAreaRun] = useState(0);
  const [incoming, setIncoming] = useState<IncomingData | null>(null);
  const [view, setView] = useState<MapView | null>(null);
  const [refPrefs, setRefPrefs] = useStored<{ auto: boolean; hidden: string[] }>(`gis.public.${company.id}`, { auto: true, hidden: [] });
  const refHidden = useMemo(() => new Set(refPrefs.hidden), [refPrefs.hidden]);
  const ref = useReferenceData(company.id, view, refPrefs.auto, refHidden);
  // Objects detected in licensed street imagery (ImageryDetect), shown with public reference records.
  const [detected, setDetected] = useState<GisFeature[]>([]);
  const [depthBox, setDepthBox] = useState<[number, number, number, number] | null>(null);
  const refFeatures = useMemo(() => (detected.length ? [...ref.features, ...detected] : ref.features), [ref.features, detected]);
  // Water and storm status of the area on screen (street level): records in view or just outside it, the water utility
  // whose main records are not available (EPA service area at the view's centre), a source that did not load, or none found.
  const statusOn = closeUp && !!view?.street;
  const centerKey = statusOn && view ? `${((view.bounds[1] + view.bounds[3]) / 2).toFixed(3)},${((view.bounds[0] + view.bounds[2]) / 2).toFixed(3)}` : '';
  const [systemsAt, setSystemsAt] = useState<{ key: string; systems: WaterSystemHere[] | null; served: ServedBy[] }>({ key: '', systems: null, served: [] });
  const systemsCache = useRef(new Map<string, { systems: WaterSystemHere[] | null; served: ServedBy[] }>());
  useEffect(() => {
    if (!centerKey) return;
    const hit = systemsCache.current.get(centerKey);
    if (hit) { setSystemsAt({ key: centerKey, ...hit }); return; }
    const t = setTimeout(() => {
      const at = centerKey.split(',').map(Number);
      api<{ owners?: { kind: string; owners: WaterSystemHere[]; error?: string }[] }>('/api/gis/public', { method: 'POST', body: { action: 'owners', companyId: company.id, at } })
        .then((r) => {
          const g = r.owners?.find((x) => x.kind === 'water');
          const served = (r.owners ?? []).flatMap((x) => (x.kind === 'water' || x.error ? [] : x.owners.slice(0, 1).map((o) => ({ kind: x.kind as ServedBy['kind'], name: o.name }))));
          const found = { systems: !g || g.error ? null : g.owners.map((o) => ({ name: o.name, id: o.id, search: o.search })), served };
          if (found.systems && !r.owners!.some((x) => x.error)) systemsCache.current.set(centerKey, found);
          setSystemsAt({ key: centerKey, ...found });
        })
        .catch(() => { /* status stays "unknown" rather than claiming a service area */ });
    }, 900);
    return () => clearTimeout(t);
  }, [centerKey, company.id]);
  const [overlays, setOverlays] = useStoredList<MapOverlay>(`gis.overlays.${company.id}`);
  const [groupOrder, setGroupOrder] = useStoredList<string>(`gis.groupOrder.${company.id}`);
  const groupRank = useMemo(() => (groupOrder.length ? Object.fromEntries(groupOrder.map((g, i) => [g, groupOrder.length - i])) : undefined), [groupOrder]);
  const [analysis, setAnalysis] = useState<{ geometry: Geometry; meters: number; ids: string[] } | null>(null);

  const all = data.gis.features;
  const highlightParam = params.get('highlight') ?? '';
  const traced = useMemo(() => { const names = new Set(highlightParam.split(',').filter(Boolean)); return all.filter((f) => names.has(f.name)); }, [all, highlightParam]);
  const highlightIds = useMemo(() => new Set([...traced.map((f) => f.id), ...aiHighlight, ...(analysis?.ids ?? [])]), [traced, aiHighlight, analysis]);
  const inScope = useMemo(() => all.filter((f) => projectId === 'all' || f.projectId === projectId || highlightIds.has(f.id)), [all, projectId, highlightIds]);
  // Records whose stored geometry cannot be drawn (bad or projected coordinates, unknown layer) are listed, never drawn at a wrong place.
  const notDrawn = useMemo(() => inScope.flatMap((f) => { const why = !LAYER_BY_ID[f.layer] ? `Unknown layer "${String(f.layer)}".` : geometryProblem(f.geometry); return why ? [{ f, why }] : []; }), [inScope]);
  const scoped = useMemo(() => (notDrawn.length ? inScope.filter((f) => !notDrawn.some((n) => n.f.id === f.id)) : inScope), [inScope, notDrawn]);
  // Records another loaded source disputes (company records compared with public and other company records).
  const compareAll = useMemo(() => (refFeatures.length ? [...all, ...refFeatures] : all), [all, refFeatures]);
  const conflictingSet = useMemo(() => conflictingIds(refFeatures.length ? [...scoped, ...refFeatures] : scoped), [scoped, refFeatures]);
  const visible = useMemo(() => scoped.filter((f) => highlightIds.has(f.id) || (on.has(f.layer) && levelAtLeast(level, LAYER_BY_ID[f.layer]?.minLevel ?? 'field') && matchFeature(f, filters, conflictingSet))), [scoped, on, level, filters, highlightIds, conflictingSet]);
  // Public reference records for the area on screen: shown and screened for conflicts, never stored or project-scoped.
  const refShown = useMemo(() => refFeatures.filter((f) => on.has(f.layer) && levelAtLeast(level, LAYER_BY_ID[f.layer]?.minLevel ?? 'field') && matchFeature(f, filters, conflictingSet)), [refFeatures, on, level, filters, conflictingSet]);
  const drawn = useMemo(() => (refShown.length ? [...visible, ...refShown] : visible), [visible, refShown]);
  const refLoading = refPrefs.auto && (ref.discovering || ref.status.some((st) => st.state === 'loading'));
  const here = useMemo(() => (statusOn && view ? areaStatus(refFeatures.length ? [...visible, ...refFeatures] : visible, view.bounds, systemsAt.key === centerKey ? systemsAt.systems : null, refLoading, refPrefs.auto ? [...ref.status, ...(ref.searchFailed ? ['water', 'storm'].map((layer) => ({ layer, state: 'error', title: 'Search for public sources', line: true })) : [])] : [{ layer: 'water', state: 'off', title: '', line: true }, { layer: 'storm', state: 'off', title: '', line: true }]) : null), [statusOn, view, visible, refFeatures, systemsAt, centerKey, refLoading, refPrefs.auto, ref.status, ref.searchFailed]);
  // Estimated pipes where no record exists. Drawn only: never part of `drawn`, the counts, conflicts, exports or AI answers.
  const [estimatesOn, setEstimatesOn] = useStored<boolean>(`gis.estimates.${company.id}`, true);
  const settled = useMemo(() => { const busy = (l: string) => ref.discovering || !ref.catalog || ref.status.some((st) => st.layer === l && st.line && st.state === 'loading'); return { water: !busy('water'), sewer: !busy('sewer'), storm: !busy('storm') }; }, [ref.discovering, ref.catalog, ref.status]);
  const estimates = useEstimates(company.id, view, estimatesOn && refPrefs.auto && closeUp, compareAll, settled);
  const estimatesShown = useMemo(() => estimates.features.filter((f) => on.has(f.layer) && levelAtLeast(level, LAYER_BY_ID[f.layer]?.minLevel ?? 'field')), [estimates.features, on, level]);
  const hereText = here ? areaStatusText(here, systemsAt.key === centerKey ? systemsAt.served : []) : null;
  // 3D only: utilities turned off above the map, or everything but one record.
  const kinds3D = useMemo(() => {
    const kinds = new Map<UtilityKind, string>();
    if (threeD || hiddenKinds.size) {
      const pointLabels: Partial<Record<UtilityKind, string>> = {
        water: 'Water sites', sewer: 'Sewer structures', storm: 'Stormwater structures', electric: 'Electric structures',
      };
      for (const f of estimatesShown.length ? [...drawn, ...estimatesShown] : drawn) {
        const k = utilityKindOf(f);
        if (!k) continue;
        if (f.geometry.kind === 'line') kinds.set(k, UTILITY_KINDS[k].plural);
        else if (!kinds.has(k)) kinds.set(k, pointLabels[k] ?? UTILITY_KINDS[k].plural);
      }
    }
    return kinds;
  }, [drawn, estimatesShown, threeD, hiddenKinds]);
  const onCanvas = useMemo(() => { const every = estimatesShown.length ? [...drawn, ...estimatesShown] : drawn; return !(threeD && alone) && !hiddenKinds.size ? every : every.filter((f) => { if (threeD && alone) return f.id === alone; const k = utilityKindOf(f); return !k || !hiddenKinds.has(k); }); }, [drawn, estimatesShown, threeD, alone, hiddenKinds]);
  const conflictsAll = useMemo(() => analyzeConflicts(refFeatures.length ? [...scoped, ...refFeatures] : scoped, settings), [scoped, refFeatures, settings]);
  const conflicts = useMemo(() => conflictsAll.filter((c) => matchConflict(c, filters)), [conflictsAll, filters]);
  const captures = useMemo(() => data.gis.captures.filter((c) => (projectId === 'all' || !c.projectId || c.projectId === projectId)), [data.gis.captures, projectId]);
  const shownCaptures = useMemo(() => (on.has('captures') && levelAtLeast(level, 'field') ? captures.filter((c) => matchCapture(c, filters)) : []), [captures, on, level, filters]);
  const counts = useMemo(() => { const c: Record<string, number> = { captures: captures.length, progress: scoped.filter((f) => f.actual?.length).length }; for (const f of scoped) c[f.layer] = (c[f.layer] ?? 0) + 1; for (const f of refFeatures) c[f.layer] = (c[f.layer] ?? 0) + 1; return c; }, [scoped, captures, refFeatures]);
  const choices = useMemo(() => filterChoices(refFeatures.length ? [...scoped, ...refFeatures] : scoped), [scoped, refFeatures]);
  // Where street-level public records exist (official or discovered layers covering the view), and where they do not.
  const coverageNote = useMemo(() => {
    if (!refPrefs.auto || !view?.street || !ref.catalog) return null;
    const local = ref.status.filter((st) => st.state !== 'outside' && st.state !== 'off' && (st.discovered || ref.catalog!.sources.find((src) => src.id === st.sourceId)?.class === 'official_record'));
    // Nothing to add while the search for local sources runs (the loading chip says so) or when it failed (the status chips do).
    if (!local.length && !ref.discovering && !ref.searchFailed) return { text: 'Showing the utilities available from connected sources for this area: regional pipelines, transmission lines and OpenStreetMap.' };
    return null;
  }, [refPrefs.auto, view, ref.catalog, ref.status, ref.discovering, ref.searchFailed]);
  // Why a layer shows nothing, so "empty" is never ambiguous: not connected, nothing added, other projects, bad coordinates, or hidden.
  const layerWhy = useMemo(() => {
    const out: Record<string, { short: string; long: string }> = {};
    const tally = (fs: GisFeature[]) => { const t: Record<string, number> = {}; for (const f of fs) t[f.layer] = (t[f.layer] ?? 0) + 1; return t; };
    const shown = tally(drawn); // own and public records
    const inIds = new Set(inScope.map((f) => f.id));
    const elsewhereBy = tally(all.filter((f) => !inIds.has(f.id)));
    const badBy = tally(notDrawn.map((x) => x.f));
    for (const l of LAYERS) {
      if (l.id === 'captures' || l.id === 'progress') continue;
      const n = counts[l.id] ?? 0;
      if (n > 0) {
        if (!on.has(l.id)) out[l.id] = { short: String(n), long: 'Hidden: turned off.' };
        else if (!closeUp) out[l.id] = { short: String(n), long: 'Drawn at street level. Zoom in, or select a record to go to it.' };
        else if (!shown[l.id]) out[l.id] = { short: String(n), long: 'All hidden by the active filters.' };
        continue;
      }
      const bad = badBy[l.id] ?? 0;
      const elsewhere = elsewhereBy[l.id] ?? 0;
      if (sync.status === 'error') out[l.id] = { short: 'Not synced', long: `Changes are not being saved (${sync.message ?? 'server error'}). Reload to check what is stored.` };
      else if (bad) out[l.id] = { short: 'Not drawn', long: `${bad} record${bad === 1 ? ' has' : 's have'} coordinates that cannot be drawn. See the list below.` };
      else if (refPrefs.auto && ref.status.some((st) => st.layer === l.id && st.state === 'zoom')) out[l.id] = { short: 'Zoom in', long: 'Utilities for this layer load when you zoom in to street level.' };
      else if (refPrefs.auto && ref.status.some((st) => st.layer === l.id && st.state === 'loading')) out[l.id] = { short: 'Loading', long: 'Loading utilities for this area.' };
      else if (elsewhere) out[l.id] = { short: 'Other projects', long: `${elsewhere} record${elsewhere === 1 ? ' is' : 's are'} in other projects. Choose “All projects” to see ${elsewhere === 1 ? 'it' : 'them'}.` };
      else if (l.id === 'telecom' && refPrefs.auto) out[l.id] = { short: 'Routes not available', long: 'No public fiber or telecom route records for this area. Most fiber networks are privately owned and their routes are not published; broadband availability maps show where service is offered, not where cables run.' };
      else out[l.id] = { short: 'Empty', long: l.thirdParty ? (refPrefs.auto ? 'The owner does not publish lines of this type here, or no connected source has them. That does not mean there are none underground. See “Who serves this spot” below for whom to ask.' : 'Utility records are turned off. Turn them on below.') : 'Nothing drawn here yet.' };
    }
    return out;
  }, [counts, drawn, on, notDrawn, all, inScope, sync, refPrefs.auto, ref.status, closeUp]);
  // The house, building or land looked at (a click on the map, or an address found), with the nearest records loaded around it.
  const [property, setProperty] = useState<PropertyState | null>(null);
  const propertySeq = useRef(0);
  const closeProperty = useCallback(() => { propertySeq.current++; setProperty(null); }, []);
  const lookAt = useCallback((at: LatLng, near: number, label?: string) => {
    const n = ++propertySeq.current;
    setSel(undefined); setPanel('asset'); setProperty({ at, near, busy: true, label });
    const put = (part: Partial<PropertyState>) => setProperty((p) => (p && n === propertySeq.current ? { ...p, ...part } : p));
    const ask = <T,>(action: string) => api<T>('/api/gis/public', { method: 'POST', body: { action, companyId: company.id, at, near, label } });
    ask<{ property: NonNullable<PropertyState['property']>; owners: NonNullable<PropertyState['owners']> }>('property')
      .then((r) => put({ busy: false, property: r.property, owners: r.owners })).catch(() => put({ busy: false }));
    // The outline and the records on the map show at once; the written report follows. Clicking on past a house does not ask for its report.
    setTimeout(() => { if (n === propertySeq.current) ask<{ report: NonNullable<PropertyState['report']> }>('report').then((r) => put({ report: r.report })).catch(() => put({ reportFailed: true })); }, 350);
  }, [company.id]);
  const propertyRing = property?.property?.building?.ring;
  const nearest = useMemo(() => (property ? nearestServices(propertyRing ?? [property.at], compareAll.filter((f) => !f.reference?.simplified)) : {}), [property, propertyRing, compareAll]);
  const propertyDrawn = useMemo(() => property && { at: property.at, ring: propertyRing,
    links: SERVICES.flatMap((s) => { const x = nearest[s.id]; return x && x.distanceM > 0.3 ? [{ from: x.from, to: x.to, text: `${s.label} ${Math.round(x.distanceM * M_TO_FT)} ft` }] : []; }) }, [property, propertyRing, nearest]);
  const selectedOwn = sel?.kind === 'feature' ? all.find((f) => f.id === sel.id) : undefined;
  const selectedRefLive = sel?.kind === 'feature' && !selectedOwn ? refFeatures.find((f) => f.id === sel.id) : undefined;
  // Keep a selected public record while the map moves away from it.
  const keptRef = useRef<GisFeature | undefined>(undefined);
  if (selectedRefLive) keptRef.current = selectedRefLive;
  const selectedRef = sel?.kind === 'feature' && !selectedOwn ? selectedRefLive ?? (keptRef.current?.id === sel.id ? keptRef.current : undefined) : undefined;
  const selected = selectedOwn ?? selectedRef;
  const selectedEstimate = sel?.kind === 'feature' && !selected ? estimates.features.find((f) => f.id === sel.id) : undefined;
  const selectedCapture = sel?.kind === 'capture' ? data.gis.captures.find((c) => c.id === sel.id) : undefined;
  const selectedConflict = sel?.kind === 'conflict' ? conflictsAll.find((c) => c.id === sel.id) : undefined;
  const pendingReview = data.gis.captures.filter((c) => (c.review ?? 'pending') === 'pending').length;

  // Where the map opens: traced assets or the chosen project; otherwise where this user last looked; otherwise the
  // whole continental United States. ("v2": views saved while the map still opened on Houston are not brought back.)
  const lastViewKey = `gis.lastView.v2.${company.id}`;
  // Opening view, known before the map exists (undefined: the United States). A project or traced assets still move
  // the map once their records are placed (below).
  /** ?at=lat,lng opens the map on one place (links from the neighborhood inventory). */
  const [linked] = useState<{ c: LatLng; z: number } | null>(() => { const p = (params.get('at') ?? '').split(',').map(Number); return p.length === 2 && params.get('at') && Math.abs(p[0]) <= 85 && Math.abs(p[1]) <= 180 ? { c: [p[0], p[1]], z: 18 } : null; });
  const [initialView] = useState<{ c: LatLng; z: number } | undefined>(() => {
    if (projectId !== 'all' || highlightParam) return undefined;
    if (linked) return linked;
    try { const last = JSON.parse(localStorage.getItem(lastViewKey) ?? 'null') as { c: LatLng; z: number } | null; if (last && Array.isArray(last.c) && last.c.length === 2 && last.c.every(Number.isFinite) && Number.isFinite(last.z)) return last; } catch { /* none */ }
    return undefined;
  });
  const placed = useRef<string | null>(null);
  useEffect(() => {
    const pts = (traced.length ? traced : scoped).flatMap((f) => geometryPoints(f.geometry));
    const proj = data.projects.find((p) => p.id === projectId);
    const key = `${company.id}|${projectId}|${highlightParam}`;
    const t = setTimeout(() => {
      if (traced.length || projectId !== 'all') { if (pts.length) map.current?.showRecords(pts); else if (proj?.gps) map.current?.setView([proj.gps.lat, proj.gps.lng], 17.5); placed.current = key; return; }
      if (linked && !placed.current) { map.current?.setView(linked.c, linked.z); placed.current = key; return; }
      if (placed.current === key) return; // the user is already looking somewhere: never pull the map away
      let last: { c: LatLng; z: number } | null = null;
      try { last = JSON.parse(localStorage.getItem(lastViewKey) ?? 'null'); } catch { /* none */ }
      if (last && Array.isArray(last.c) && Number.isFinite(last.z)) { map.current?.setView(last.c, last.z); placed.current = key; }
      else { map.current?.showUnitedStates(false); placed.current = key; }
    }, 120);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, company.id, highlightParam, scoped.length > 0]);
  useEffect(() => { setCapDraft((d) => ({ ...d, projectId: projectId === 'all' ? undefined : projectId })); }, [projectId]);
  // Remember where the user looks (per company), so the map reopens there with its records.
  useEffect(() => {
    if (!view) return;
    const t = setTimeout(() => { try { const v = map.current?.view(); if (v) localStorage.setItem(lastViewKey, JSON.stringify({ c: v.center, z: Math.round(v.zoom * 100) / 100 })); } catch { /* blocked */ } }, 600);
    return () => clearTimeout(t);
  }, [view, lastViewKey]);
  useEffect(() => { setSel(undefined); setTool({ mode: 'none' }); setPicking(false); setCapDraft({}); setAiHighlight(new Set()); setArea(null); setSelecting(false); }, [company.id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(null); if (selecting) setSelecting(false); else if (tool.mode !== 'none') setTool({ mode: 'none' }); else if (picking) setPicking(false); } };
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k);
  }, [tool, picking, selecting]);

  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Each new message restarts the timer, so an older message's timer never clears a newer one.
  const say = (m: string) => { setFlash(m); clearTimeout(flashTimer.current); flashTimer.current = setTimeout(() => setFlash(''), 4500); };
  const open = (p: PanelId) => setPanel(p);
  const zoomTo = (f: GisFeature) => { const g = f.geometry; if (g.kind === 'point') map.current?.flyTo(g.at, 19); else map.current?.showRecords(geometryPoints(g)); };
  const selectFeature = useCallback((id: string) => { setSel({ kind: 'feature', id }); setPanel('asset'); }, []);

  const navigate = useNavigate();
  const showResearch = useCallback((results: ResearchResult[], focusId?: string, fitIds?: string[]) => {
    const withGeom = results.filter((r): r is ResearchResult & { geometry: NonNullable<ResearchResult['geometry']> } => !!r.geometry);
    setResearch(withGeom.length ? { results: withGeom, focusId } : null);
    const fitTo = withGeom.filter((r) => (focusId ? r.id === focusId : !fitIds?.length || fitIds.includes(r.id)));
    const pts = (fitTo.length ? fitTo : withGeom).flatMap((r) => resultPoints(r.geometry));
    if (pts.length === 1) map.current?.flyTo(pts[0], 18); else if (pts.length) map.current?.fit(pts);
  }, []);
  const openResearch = (r: ResearchResult) => {
    if (r.open?.kind === 'project') { navigate(`/projects/${r.open.id}`); return; }
    const f = r.open && all.find((x) => x.id === r.open!.id);
    if (f) { zoomTo(f); selectFeature(f.id); } else if (r.geometry) showResearch([r], r.id);
  };
  // Actions the research agent proposed (validated by the server; none change data).
  const runAction = (a: AgentAction) => {
    if (a.type === 'navigate') navigate(a.to);
    else if (a.type === 'map_view') map.current?.flyTo(a.center, a.zoom);
    else if (a.type === 'map_layers') {
      const utility = new Set(Object.values(UTILITY_LAYERS).flat());
      const want = new Set(a.types.flatMap((t) => UTILITY_LAYERS[t] ?? []));
      setOn((prev) => new Set([...[...prev].filter((l) => !utility.has(l)), ...LAYERS.filter((l) => want.has(l.id)).map((l) => l.id)]));
      say(`Showing ${a.types.join(', ')} utility layers. Turn others back on in Layers.`);
    } else if (a.type === 'map_select') {
      const f = all.find((x) => x.id === a.id);
      if (f) { zoomTo(f); selectFeature(f.id); } else say('That record is not loaded on this map.');
    } else if (a.type === 'map_panel') setPanel(a.panel);
  };
  // After an answer, view changes run at once; opening a record or tool waits for a click (it replaces the panel).
  const runMapActions = (acts: AgentAction[]) => { for (const a of acts) if (a.type === 'map_view' || a.type === 'map_layers') runAction(a); };

  // Ask Ractify in the top bar (?ask=1) opens the Research panel here.
  useEffect(() => {
    if (!params.get('ask')) return;
    setParams((p) => { const n = new URLSearchParams(p); n.delete('ask'); return n; }, { replace: true });
    setPanel('research');
  }, [params, setParams]);

  // Results handed over by the Research page (?research=1), once.
  useEffect(() => {
    if (!params.get('research')) return;
    const got = takeFromMap();
    setParams((p) => { const n = new URLSearchParams(p); n.delete('research'); return n; }, { replace: true });
    if (!got || (!got.results.length && !got.actions?.length)) return;
    setPanel('research');
    // The map may still be loading: wait a frame so fit/fly apply to the loaded map.
    setTimeout(() => {
      showResearch(got.results, got.focusId);
      const focus = got.results.find((r) => r.id === got.focusId);
      const own = focus?.open?.kind === 'feature' ? all.find((x) => x.id === focus.open!.id) : undefined;
      if (own) selectFeature(own.id);
      for (const a of got.actions ?? []) runAction(a);
    }, 300);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onPick = (p: Pick | undefined) => {
    setMenu(null);
    if (!p) { setSel(undefined); return; }
    setSel(p);
    setPanel(p.kind === 'conflict' ? 'conflicts' : 'asset');
  };
  const onMapClick = (p: LatLng) => {
    setMenu(null);
    if (georefPick.current) { georefPick.current(p); return; }
    if (tool.mode === 'reshape') { setTool({ ...tool, points: tool.kind === 'point' ? [p] : [...tool.points, p] }); return; }
    if (tool.mode !== 'none') {
      const single = (tool.mode === 'draw' && LAYER_BY_ID[tool.layer].geometry === 'point') || (tool.mode === 'query' && tool.shape === 'point');
      setTool({ ...tool, points: single ? [p] : [...tool.points, p] } as Tool); return;
    }
    if (picking === 'point') { setCapDraft((d) => ({ ...d, position: p, positionSource: 'map_pick' })); setPicking(false); return; }
    if (picking === 'path') { setCapDraft((d) => ({ ...d, path: [...(d.path ?? []), p], positionSource: d.positionSource ?? 'map_pick' })); return; }
    // Nothing of the map's own was hit: look at the house, building or land there.
    if (closeUp) lookAt(p, 0); else closeProperty();
  };

  const pick = (h: SearchHit) => {
    if (h.kind === 'ai') { setAiPending(h.label.replace(/^Ask AI: “|”$/g, '')); open('ai'); return; }
    if (h.kind === 'suggest') return;
    // A search made while drawing or picking only moves the map: the open tool keeps its panel.
    if (h.kind === 'address' || h.kind === 'coords' || h.kind === 'capture') { map.current?.flyTo(h.at, 18); if (h.kind !== 'capture') { map.current?.placeMarker(h.at, h.label); if (tool.mode === 'none' && !picking && !georefPick.current) lookAt(h.at, h.kind === 'address' ? 40 : 0, h.label); } if (h.kind === 'address') say(`${h.label}: located. Address positions are approximate.`); if (h.kind === 'capture') onPick({ kind: 'capture', id: h.id }); return; }
    if (h.kind === 'project') { setParams({ project: h.id }); return; }
    const f = all.find((x) => x.id === h.id);
    if (f) { if (projectId !== 'all' && f.projectId !== projectId) setParams(f.projectId ? { project: f.projectId } : {}); zoomTo(f); selectFeature(f.id); }
  };

  const showConflict = (c: Conflict) => { map.current?.flyTo(c.at, 19); setSel({ kind: 'conflict', id: c.id }); };

  const saveDrawn = (r: DrawResult) => {
    const def = LAYER_BY_ID[r.layer];
    const geometry = def.geometry === 'point' ? { kind: 'point' as const, at: r.points[0] } : isClosed(r.layer) ? { kind: 'polygon' as const, ring: r.points } : { kind: 'line' as const, path: r.points };
    const now = new Date().toISOString();
    const traced = r.kind === 'record' ? docs.find((d) => d.id === tracingId && d.georef) : undefined;
    const tracedNote = traced ? `Digitized from drawing “${traced.title}” (${traced.fileName}), placed with ${traced.georef!.points} control points${traced.georef!.rmseM !== null ? `, RMSE ${traced.georef!.rmseM.toFixed(2)} m` : ', error not checked'}` : '';
    const id = addFeature({
      projectId: r.projectId, layer: r.layer, name: r.name, label: def.noun, thirdParty: def.thirdParty || undefined,
      confidence: r.kind === 'proposal' ? 'proposed' : 'recorded', source: r.kind === 'proposal' ? 'Drawn in the map editor (design proposal)' : r.source,
      status: r.kind === 'proposal' ? 'Proposed design' : 'Recorded', constructionStatus: r.kind === 'proposal' && !def.thirdParty ? 'planned' : undefined,
      geometry, details: geometry.kind === 'line' ? { 'Drawn length': formatLength(pathLengthM(geometry.path)) } : {}, connectedTo: [], documents: [], collectionMethod: 'drawn',
      ...(traced ? { collectionMethod: 'digitized' as const, documents: [traced.file], details: { ...(geometry.kind === 'line' ? { 'Drawn length': formatLength(pathLengthM(geometry.path)) } : {}), 'Source drawing': traced.title } } : {}),
      evidence: r.kind === 'record' ? [{ id: uid('ev'), kind: 'documented', at: now, by: user.name, method: traced ? `${tracedNote}; ${r.source}` : r.source }] : undefined,
    }, r.kind === 'proposal' ? 'Proposal drawn on the map.' : `Record drawn on the map from: ${r.source}`);
    setTool({ mode: 'none' });
    if (!on.has(r.layer)) setOn((s) => new Set(s).add(r.layer));
    selectFeature(id);
    say(r.kind === 'proposal' ? 'Saved as a proposed design. It is screened for potential conflicts.' : 'Record saved with its source. No quality level is assigned.');
  };

  const startReshape = (f: GisFeature) => {
    const g = f.geometry;
    const pts = g.kind === 'point' ? [g.at] : g.kind === 'line' ? g.path : g.ring;
    setTool({ mode: 'reshape', id: f.id, kind: g.kind, points: [...pts] });
    setPicking(false);
    map.current?.fit(pts);
    say(g.kind === 'point' ? 'Drag the point, or click the new location.' : 'Drag points to move them. Click the map to add a point at the end.');
  };
  const reshapeTarget = tool.mode === 'reshape' ? all.find((f) => f.id === tool.id) : undefined;
  const saveReshape = () => {
    if (tool.mode !== 'reshape' || !reshapeTarget) return;
    const p = tool.points;
    const geometry = tool.kind === 'point' ? { kind: 'point' as const, at: p[0] } : tool.kind === 'line' ? { kind: 'line' as const, path: p } : { kind: 'polygon' as const, ring: p };
    const wasVerified = reshapeTarget.confidence === 'field_verified' || !!reshapeTarget.quality;
    // A moved record is no longer what was verified or quality-rated, so both are cleared (history keeps the old values).
    updateFeature(reshapeTarget.id, {
      geometry,
      ...(wasVerified ? { quality: undefined, confidence: reshapeTarget.confidence === 'field_verified' ? 'recorded' : reshapeTarget.confidence, lastVerified: undefined, needsVerification: true } : {}),
      ...(geometry.kind === 'line' && reshapeTarget.details?.['Drawn length'] ? { details: { ...reshapeTarget.details, 'Drawn length': formatLength(pathLengthM(geometry.path)) } } : {}),
    }, `${tool.kind === 'point' ? 'Moved' : 'Shape edited'} on the map by ${user.name}${wasVerified ? `; field verification and quality level ${reshapeTarget.quality?.level ?? ''} cleared because the position changed` : ''}.`);
    setTool({ mode: 'none' });
    say(wasVerified ? 'Shape saved. Verification and quality level were cleared because the position changed.' : 'Shape saved.');
  };

  const saveView = (name: string) => {
    const v = map.current!.view();
    update((d) => ({ ...d, gis: { ...d.gis, views: [{ id: uid('mv'), name, center: v.center, zoom: v.zoom, bearing: v.bearing, pitch: v.pitch, base, level, layers: [...on], projectId: projectId === 'all' ? undefined : projectId, filters, createdBy: user.name }, ...d.gis.views] } }));
    say(`View “${name}” saved for your company.`);
  };
  const applyView = (v: SavedMapView) => {
    setBase(v.base as BaseMapId); setLevel(v.level); setOn(new Set(v.layers));
    if (v.filters && typeof v.filters === 'object') setFilters({ ...EMPTY_FILTERS, ...(v.filters as MapFilters) });
    setParams(v.projectId ? { project: v.projectId } : {});
    setTimeout(() => { map.current?.setView(v.center, v.zoom, v.bearing ?? 0, 0); if (v.pitch && utilitiesVisible(v.center[0], v.zoom)) setThreeD(true); }, 160);
  };

  const approve = (c: FieldCapture, note: string) => {
    const f = all.find((x) => x.id === c.featureId);
    const eff = approvalEffect(c, f, user.name, new Date().toISOString());
    let featureId = c.featureId;
    if (eff.create) featureId = addFeature(eff.create, eff.note);
    else if (f && eff.patch && Object.keys(eff.patch).length) updateFeature(f.id, eff.patch, eff.note);
    else if (f) updateFeature(f.id, {}, eff.note);
    updateCapture(c.id, { review: 'approved', reviewedBy: user.name, reviewedAt: new Date().toISOString(), reviewNote: note.trim() || undefined, featureId });
    say('Field record approved. The map record was updated.');
  };
  const reject = (c: FieldCapture, note: string) => { updateCapture(c.id, { review: 'rejected', reviewedBy: user.name, reviewedAt: new Date().toISOString(), reviewNote: note.trim() }); say('Field record rejected. The map was not changed.'); };

  const me = { id: user.id, isManager };
  const removeCapture = async (c: FieldCapture) => {
    deleteCapture(c.id);
    if (sel?.kind === 'capture' && sel.id === c.id) setSel(undefined);
    // Attachments belong to this record only; storage lets managers delete them.
    const refs = [c.photoUrl, c.videoUrl, c.audioUrl].filter((x): x is string => !!x);
    if (refs.length && isManager) {
      const done = await Promise.all(refs.map(removeStoredFile));
      const failed = done.filter((x) => !x).length;
      say(failed ? `Field record removed. ${failed} attachment${failed === 1 ? '' : 's'} could not be deleted from storage.` : 'Field record and its attachments removed.');
    } else say('Field record removed.');
  };
  const focusCapture = (c: FieldCapture) => { const pts = c.path?.length ? c.path : c.position ? [c.position] : []; if (pts.length > 1) map.current?.showRecords(pts); else if (pts[0]) map.current?.flyTo(pts[0], 19); setSel({ kind: 'capture', id: c.id }); };

  const askAi = (q: string, at?: LatLng) => { setAiFocus(at); setAiPending(q); open('ai'); };
  const draft = tool.mode === 'none' ? (picking === 'path' && capDraft.path?.length ? { points: capDraft.path, closed: false } : null) : { points: tool.points, closed: (tool.mode === 'draw' && isClosed(tool.layer)) || (tool.mode === 'reshape' && tool.kind === 'polygon') };
  const capturePickedPreview = useMemo(() => (capDraft.position && !picking ? [{ id: 'draft', companyId: company.id, type: 'gps' as const, at: '', by: 'You (not saved)', note: '', position: capDraft.position, review: 'pending' as const }] : []), [capDraft.position, picking, company.id]);
  // The same lists until something in them changes: a new list redraws the whole map, which is slow in 3D.
  const capturesDrawn = useMemo(() => [...shownCaptures, ...capturePickedPreview], [shownCaptures, capturePickedPreview]);
  const conflictsDrawn = useMemo(() => (showConflicts ? conflicts : []), [showConflicts, conflicts]);

  // Outlining by drag: the area selection itself, or a polygon record being drawn (until it has its outline).
  const outlining = tool.mode === 'draw' && isClosed(tool.layer) && tool.points.length === 0;
  const dragArea = selecting || outlining ? areaShape : undefined;
  const startArea = () => { setTool({ mode: 'none' }); setPicking(false); setMenu(null); setDragM2(null); setSelecting(true); };
  const clearArea = () => { setArea(null); setSelecting(false); };
  const onAreaDrawn = (ring: LatLng[]) => {
    setDragM2(null);
    if (outlining) { setTool((t) => (t.mode === 'draw' ? { ...t, points: ring } : t)); return; }
    setArea(ring); setSelecting(false);
  };
  const areaControl = { ring: area, selecting, start: startArea, cancel: () => setSelecting(false), clear: clearArea };
  const pickTool = (t: Tool) => { setTool(t); if (t.mode !== 'none') { setPicking(false); setSelecting(false); } };
  const listedConflicts = useMemo(() => (area ? conflicts.filter((c) => insideRing(c.at, area)) : conflicts), [conflicts, area]);
  // The user is working on the map: the sheet gives way on a phone.
  const onMap = !!dragArea || !!picking || georefArmed || (tool.mode !== 'none' && !(tool.mode === 'draw' && isClosed(tool.layer)));

  const copyCoords = async (p: LatLng) => { try { await navigator.clipboard.writeText(`${p[0].toFixed(6)}, ${p[1].toFixed(6)}`); say('Coordinates copied.'); } catch { say(`${p[0].toFixed(6)}, ${p[1].toFixed(6)}`); } };

  return (
    <div className={`gisx${BASEMAPS.find((b) => b.id === base)?.dark ? '' : ' gisx--lightmap'}`}>
      <header className="gisx__bar">
        <div className="gisx__title"><h1>Ractify map</h1></div>
        <MapSearch features={scoped} projects={activeProjects} captures={captures} aiReady={!!ai.status?.enabled && !!ai.status.configured} onPick={pick} near={() => map.current?.view().center ?? null} />
        {activeProjects.length > 0 && <>
          <label className="sr-only" htmlFor="gproj">Project</label>
          <select id="gproj" className="select gisx__proj" value={projectId} onChange={(e) => setParams(e.target.value === 'all' ? {} : { project: e.target.value })}>
            <option value="all">All projects</option>
            {activeProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </>}
        {can('projects.manage') && <Link to="/projects/new" className="btn btn--secondary btn--md gisx__new" aria-label="Create project" title="Create project"><FolderPlus size={20} aria-hidden /><span>Create project</span></Link>}
      </header>

      <div className="gisx__body">
        <nav className="gisx__rail" aria-label="Map panels">
          <button className="gisx__railbtn gisx__collapse" onClick={() => setPanel(panel ? null : 'layers')} aria-label={panel ? 'Collapse panel' : 'Expand panel'}>{panel ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}</button>
          {rail.map(({ id, label, icon: Icon }) => {
            const badge = id === 'conflicts' ? conflicts.filter((c) => c.severity === 'high').length : id === 'review' ? pendingReview : id === 'filters' ? activeFilterCount(filters) : 0;
            return (
              <button key={id} className={`gisx__railbtn${panel === id ? ' is-on' : ''}`} aria-pressed={panel === id} onClick={() => setPanel(panel === id ? null : id)} title={PANEL_ACTIONS[id] ?? label}>
                <Icon size={21} /><span>{label}</span>{badge > 0 && <i className={`gisx__badge${id === 'conflicts' ? ' is-red' : ''}`}>{badge}</i>}
              </button>
            );
          })}
        </nav>

        {panel && (
          <PanelSheet label={RAIL.find((x) => x.id === panel)?.label} onClose={() => setPanel(null)} aside={onMap}
            title={panel === 'asset' ? (selectedEstimate ? 'Estimated pipe' : property && !selected && !selectedCapture ? 'Property' : selectedCapture ? 'Field record' : selected && utilityKindOf(selected) ? 'Utility details' : 'Asset details') : panel === 'info' ? 'Help and safety' : PANEL_ACTIONS[panel] ?? RAIL.find((x) => x.id === panel)?.label ?? ''}>
              {panel === 'layers' && <LayersPanel base={base} setBase={setBase} level={level} setLevel={setLevel} on={on} toggle={(l) => setOn((s) => { const n = new Set(s); if (n.has(l)) n.delete(l); else n.add(l); return n; })}
                setGroup={(ids, v) => setOn((s) => { const n = new Set(s); ids.forEach((i) => (v ? n.add(i) : n.delete(i))); return n; })} opacity={opacity} setOpacity={(l, v) => setOpacityMap((o) => ({ ...o, [l]: v }))}
                colorMode={colorMode} setColorMode={setColorMode} showConflicts={showConflicts} setShowConflicts={setShowConflicts} counts={counts}
                notDrawn={notDrawn} onSelect={selectFeature} why={layerWhy}
                groupOrder={groupOrder} moveGroup={(g, d) => { const cur = groupOrder.length ? groupOrder : [...new Set(LAYERS.map((l) => l.group as string))]; const list = [...cur, ...[...new Set(LAYERS.map((l) => l.group as string))].filter((x) => !cur.includes(x))]; const i = list.indexOf(g), j = i + d; if (i < 0 || j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; setGroupOrder(list); }}>
                {(ops || overlays.length > 0) && <OverlaysSection overlays={overlays} setOverlays={setOverlays} canEdit={ops} />}
                <ExportSection shown={drawn} selected={selected} />
              </LayersPanel>}
              {panel === 'layers' && <PublicDataSection enabled={refPrefs.auto} setEnabled={(v) => setRefPrefs({ ...refPrefs, auto: v })} catalog={ref.catalog} catalogError={ref.catalogError} status={ref.status} discovering={ref.discovering}
                folded={ref.folded} hidden={refHidden} toggleHidden={(id) => setRefPrefs({ ...refPrefs, hidden: refHidden.has(id) ? refPrefs.hidden.filter((x) => x !== id) : [...refPrefs.hidden, id] })} />}
              {panel === 'layers' && <section className="gstack grefsec" aria-label="Estimated pipes"><div className="ghead-row"><h4 className="gh">Estimated pipes</h4>
                <label className="grow-row"><input type="checkbox" checked={estimatesOn} onChange={(e) => setEstimatesOn(e.target.checked)} /> <span>Show estimated pipes</span></label></div>
                <p className="gsub">Dotted, lighter lines show where water, sewer and storm pipes are likely, on streets with no published record. They are laid out from the street map, are not utility records and are not counted as such. Call 811 before digging.</p></section>}
              {panel === 'layers' && <UtilityOwners companyId={company.id} center={view ? [(view.bounds[1] + view.bounds[3]) / 2, (view.bounds[0] + view.bounds[2]) / 2] : null} zoom={view?.zoom ?? 0} />}
              {panel === 'layers' && <ImageryDetect companyId={company.id} viewBounds={() => map.current?.bounds() ?? null} onResult={setDetected} />}
              {panel === 'layers' && closeUp && <section className="gstack grefsec" aria-label="3D depth view"><h4 className="gh">Underground in 3D</h4><p className="gsub">Underground assets in this view at their recorded depth, or at a typical depth for their type (marked estimated).</p><div className="gbtns"><button className="btn btn--secondary btn--sm" onClick={() => setDepthBox(map.current?.bounds() ?? null)}><Box size={14} /> Open 3D depth view</button></div></section>}
              {depthBox && <Depth3DView features={[...drawn, ...refShown]} bounds={depthBox} onClose={() => setDepthBox(null)} />}
              {panel === 'filters' && <FiltersPanel f={filters} set={setFilters} projects={activeProjects} projectId={projectId} setProject={(id) => setParams(id === 'all' ? {} : { project: id })} sources={choices.sources} crews={choices.crews.map((id) => ({ id, name: data.crews.find((c) => c.id === id)?.crew ?? id }))} />}
              {panel === 'asset' && property && selected && <button className="glink" onClick={() => setSel(undefined)}>← Back to {property.property?.building ? 'the building' : 'this spot'}</button>}
              {panel === 'asset' && (selectedEstimate ? <EstimateDetail f={selectedEstimate} onZoom={zoomTo} /> : selected?.reference
                ? <ReferenceDetail key={selected.id} f={selected} onZoom={zoomTo} onAsk={(q) => askAi(q)} projects={activeProjects} canCopy={canEdit} others={compareAll} onSelect={selectFeature}
                    coverage={ref.catalog?.sources.flatMap((s) => s.layers).find((l) => l.id === selected.reference!.layerId)?.coverage}
                    onCopy={(pid) => { const id = addFeature(copyForCompany(selected, pid, user.name), `Copied from public record ${selected.name} (${selected.reference!.provider}), retrieved ${selected.reference!.retrievedAt.slice(0, 10)}.`); selectFeature(id); say('Copy saved to company records, marked unverified with its public source.'); }} />
                : selected
                ? <AssetPanel key={selected.id} feature={selected} level={level} features={all} compareWith={compareAll} onSelect={(id) => { const f = all.find((x) => x.id === id); if (f) { zoomTo(f); selectFeature(id); } }} onZoom={zoomTo}
                    onAddNote={(f) => { setCapDraft({ featureId: f.id, projectId: f.projectId }); open('capture'); }} onAsk={(q) => askAi(q)} onDeleted={() => { setSel(undefined); say('Record deleted.'); }} onReshape={startReshape} />
                : selectedCapture ? <CaptureDetail c={selectedCapture} features={all} onOpenReview={() => open('review')} onSelect={selectFeature} me={me} onRemove={(c) => void removeCapture(c)} />
                : property ? <PropertyPanel p={property} nearest={nearest} loading={refPrefs.auto && (ref.discovering || ref.status.some((st) => st.state === 'loading'))} threeD={threeD} can3D={closeUp}
                    onToggle3D={() => { setThreeD(!threeD); setCutaway(false); leave3D(); }} onSelect={selectFeature} onZoom={() => map.current?.flyTo(property.at, 19)} onShow={(at) => map.current?.flyTo(at, 18)} onRetry={() => lookAt(property.at, property.near, property.label)} />
                : <div className="gempty-state"><MapPin size={28} /><p>Select a property to review nearby records, or choose a mapped line or structure to inspect its source, depth and position confidence.</p></div>)}
              {panel === 'conflicts' && <ConflictsPanel conflicts={listedConflicts} area={area ? { total: conflicts.length, clear: clearArea } : undefined} settings={settings} setSettings={setSettings} projects={activeProjects} selectedId={selectedConflict?.id} onShow={showConflict} />}
              {panel === 'analyze' && <AnalysisPanel areaRun={areaRun} tool={tool} setTool={pickTool} area={areaControl} selected={selected} shown={drawn} loaded={refFeatures.length ? [...scoped, ...refFeatures] : scoped}
                onResult={setAnalysis} onSelect={(id) => { const f = [...all, ...refFeatures].find((x) => x.id === id); if (f) zoomTo(f); setSel({ kind: 'feature', id }); }} onFit={(pts) => { if (pts.length) map.current?.fit(pts); }} />}
              {panel === 'tools' && <ToolsPanel tool={tool} setTool={pickTool} area={areaControl} canDraw={canEdit} projects={activeProjects} defaultProject={projectId === 'all' ? undefined : projectId} onSave={saveDrawn} />}
              {panel === 'capture' && <CapturePanel projects={activeProjects} features={all} captures={captures} draft={capDraft} setDraft={setCapDraft} picking={picking} canReview={isManager}
                setPicking={(b) => { setPicking(b); if (b) { setTool({ mode: 'none' }); setSelecting(false); } }} onSubmit={(c) => { addCapture(c); setPicking(false); }} onFocus={focusCapture} me={me} onRemove={(c) => void removeCapture(c)} />}
              {panel === 'review' && <ReviewPanel captures={captures} features={all} canReview={isManager} reviewer={user.name} onApprove={approve} onReject={reject} onFocus={focusCapture} />}
              {ops && panel === 'import' && <ImportPanel projects={activeProjects} existing={all} canImport={canEdit} userName={user.name} defaultProject={projectId === 'all' ? undefined : projectId}
                incoming={incoming} onIncomingUsed={() => setIncoming(null)} onOpenSources={() => open('sources')}
                onImported={(batch, fs) => { recordImport(batch, fs); const ls = new Set(fs.map((f) => f.layer)); setOn((s) => new Set([...s, ...ls])); }} onPreview={(pts) => { if (pts.length) map.current?.showRecords(pts); }} />}
              {ops && panel === 'sources' && <SourcesPanel companyId={company.id} companyName={company.name} imports={data.gis.imports ?? []} features={all} projects={data.projects} sync={sync} canImport={canEdit}
                viewBounds={() => map.current?.bounds() ?? null} onOpenImport={() => open('import')} onOpenDraw={() => open('tools')}
                onShow={(imp, ids) => { const set = new Set(ids); if (imp.projectId && projectId !== 'all' && imp.projectId !== projectId) setParams({ project: imp.projectId }); else if (projectId !== 'all' && all.some((f) => set.has(f.id) && f.projectId !== projectId)) setParams({}); setOn((s) => new Set([...s, ...(Object.keys(imp.layers) as LayerId[])])); const pts = all.filter((f) => set.has(f.id)).flatMap((f) => geometryPoints(f.geometry)); if (pts.length) map.current?.fit(pts); }}
                onRemove={(imp) => { const n = all.filter((f) => f.importId === imp.id).length; removeImport(imp.id); say(`${n} imported record${n === 1 ? '' : 's'} removed. The import stays in the list as removed.`); }}
                onIncoming={(d) => { setIncoming(d); open('import'); }} />}
              {panel === 'drawings' && <DrawingsPanel companyId={company.id} docs={docs} setDocs={setDocs} projects={activeProjects} canEdit={canWriteCollection(role, 'gis.documents')} aiReady={!!ai.status?.enabled && !!ai.status.configured}
                userName={user.name} waitForSave={waitForSave} armMapPick={armMapPick} tracingId={tracingId} setTracingId={setTracingId} onZoomTo={(pts) => { if (pts.length) map.current?.fit(pts); }} />}
              {ops && panel === 'sources' && <GisCloudPanel companyId={company.id} cloud={ref.cloud} onChanged={ref.reloadCloud} />}
              {ops && panel === 'sources' && <SourceCatalog catalog={ref.catalog} catalogError={ref.catalogError} companyId={company.id} viewBounds={() => map.current?.bounds() ?? null} />}
              {panel === 'ai' && <AiPanel selected={selected} focusPoint={aiFocus ?? (view ? [(view.bounds[1] + view.bounds[3]) / 2, (view.bounds[0] + view.bounds[2]) / 2] : undefined)} pending={aiPending} onConsumed={() => setAiPending(undefined)} onGoTo={(at) => map.current?.flyTo(at, 18)} onShowSources={(ids) => { setAiHighlight(new Set(ids)); const pts = [...all, ...refFeatures].filter((f) => ids.includes(f.id)).flatMap((f) => geometryPoints(f.geometry)); if (pts.length) map.current?.fit(pts); }} />}
              {panel === 'research' && <ResearchChat variant="panel"
                view={() => { const v = map.current?.view(); const b = map.current?.bounds(); return v ? { center: area ? ringCenter(area) : v.center, zoom: v.zoom, bounds: area ? ringBounds(area) : b ?? undefined, selectedId: sel?.kind === 'feature' ? sel.id : undefined, projectId: projectId === 'all' ? undefined : projectId } : undefined; }}
                onResults={(results, cited) => showResearch(results, undefined, cited)}
                onShow={(r, results) => showResearch(results, r.id)}
                onOpen={openResearch} focusId={research?.focusId} onAction={(a) => runAction(a)} onMapActions={runMapActions} />}
              {panel === 'views' && <ViewsPanel views={data.gis.views} canSave={canWriteCollection(role, 'gis.views')} onSave={saveView} onApply={applyView} onDelete={(v) => update((d) => ({ ...d, gis: { ...d.gis, views: d.gis.views.filter((x) => x.id !== v.id) } }))} />}
              {panel === 'info' && <LimitsPanel aiConfigured={ai.status ? ai.status.configured : null} />}
          </PanelSheet>
        )}

        <div className="gisx__map">
          <MapCanvas ref={map} initialView={initialView} features={onCanvas} onPickStack={setStack} onViewChange={(bounds, zoom, street) => setView({ bounds, zoom, street })} captures={capturesDrawn} conflicts={conflictsDrawn} base={base} colorMode={colorMode} opacity={opacity} overlays={overlays} drawingImages={drawingImages} analysis={analysis} research={research} onResearchPick={(id) => { setResearch((x) => (x ? { ...x, focusId: id } : x)); setPanel('research'); setTimeout(() => document.getElementById(`rsx-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50); }} groupRank={groupRank} onCloseUp={onCloseUp} property={propertyDrawn} dragArea={dragArea} onAreaDrag={setDragM2} onAreaDrawn={onAreaDrawn} area={area} threeD={threeD} cutaway={cutaway} onUnderground={setUgStats} structures={compareAll}
            selectedId={sel?.kind !== 'conflict' ? sel?.id : undefined} selectedConflictId={selectedConflict?.id} highlightIds={highlightIds} showProgress={on.has('progress')}
            draft={draft} picking={!!picking || georefArmed} onDraftMove={tool.mode === 'reshape' ? (i, p) => setTool((t) => (t.mode === 'reshape' ? { ...t, points: t.points.map((x, j) => (j === i ? p : x)) } : t)) : undefined} onPick={onPick} onMapClick={onMapClick} onContextMenu={(at, s) => setMenu({ at, ...s })} onRotate={(b, p) => { setBearing(b); setPitch(p); }} />

          <div className="gisx__top">
          <div className="gisx__chips">
            <button type="button" title="Identify potential conflicts" className={`gisx__chip${conflicts.some((c) => c.severity === 'high') ? ' is-red' : ''}`} onClick={() => open('conflicts')}><AlertTriangle size={13} /> {conflicts.length} potential conflict{conflicts.length === 1 ? '' : 's'}</button>
            <span className="gisx__chip">{visible.length.toLocaleString()} of {scoped.length.toLocaleString()} records</span>
            {research && <button className="gisx__chip" onClick={() => setResearch(null)} title="Remove the research results from the map">{research.results.length} research result{research.results.length === 1 ? '' : 's'} on map <X size={12} /></button>}
            {threeD && <span className="gisx__chip is-blue" role="status" title="Every utility is drawn in 3D. Underground pipes are placed from depths on record (measured depth, depth fields, or rim minus invert from the same publisher; a depth without a unit is read as feet, and its details say so). Manholes and inlets with a depth on record are drawn down to it. Banded pipes have no depth on record and are drawn at a typical depth for their type; overhead lines at a typical height; lines whose record does not say whether they are underground are drawn just under the surface. Pale structures have a typical size, not a recorded one. Zoomed out, thin pipes are drawn larger than life so they can be seen.">
              <Box size={12} /> {!ugStats ? 'Loading 3D pipes…'
                : ugStats.pipes === 0 ? (ugStats.waitingForTerrain ? 'Loading ground elevation…' : 'No utility lines in view')
                : `${ugStats.pipes} utility line${ugStats.pipes === 1 ? '' : 's'} in 3D: ${ugStats.recorded} at depths on record, ${ugStats.estimated} with no depth on record (banded, typical depth)${ugStats.overhead ? `, ${ugStats.overhead} overhead` : ''}${ugStats.unplaced ? `, ${ugStats.unplaced} with no placement on record` : ''}`}
            </span>}
            {closeUp && refLoading && <span className="gisx__chip is-blue gisx__loading" role="status"><i className="gisx__spin" aria-hidden /> Loading utilities for this area…</span>}
            {!closeUp && <span className="gisx__chip" role="status" data-testid="street-hint" title="Utilities are drawn once the scale bar reads 100 ft."><ZoomIn size={13} /> Zoom in to street level to see utilities</span>}
            {coverageNote && <button className="gisx__chip" onClick={() => open('layers')} title={coverageNote.text} aria-label={coverageNote.text}><Info size={13} /> Regional records only</button>}
            {here && hereText && <>
              <span className={`gisx__chip gisx__chip--solid${here.water.state === 'mapped' ? ' is-blue' : here.water.state === 'territory' || here.water.state === 'nearby' || here.water.state === 'failed' ? ' is-amber' : ''}`} role="status" title={hereText.waterTip} aria-label={hereText.waterTip} data-testid="water-status" data-state={here.water.state}>{hereText.water}</span>
              <span className={`gisx__chip gisx__chip--solid${here.storm.state === 'mapped' ? ' is-green' : ''}`} role="status" title={hereText.stormTip} aria-label={hereText.stormTip} data-testid="storm-status" data-state={here.storm.state}>{hereText.storm}</span>
            </>}
            {refShown.length > 0 && <button className="gisx__chip" onClick={() => open('layers')} title="Utilities visible on the map now (published records: read-only, not field verified)">{refShown.length.toLocaleString()} {refShown.length === 1 ? 'utility' : 'utilities'} in view</button>}
            {estimatesShown.length > 0 && <button className="gisx__chip is-amber" data-testid="estimate-chip" onClick={() => open('layers')} title="Dotted lines are laid out from the street map where no record is published. They are not utility records. Call 811 before digging.">Dotted pipes are estimated, not records</button>}
            {estimates.own > 0 && <span className="gisx__chip" data-testid="own-systems" title="These buildings lie outside a public water service area, or outside every urban area and town, so they mostly have their own well or septic system. The pipes drawn for them are called possible, because no public system is known there.">{estimates.own} building{estimates.own === 1 ? '' : 's'} here may use a well or septic system</span>}
            {notDrawn.length > 0 && <button className="gisx__chip is-red" onClick={() => open('layers')} title="Open Layers to see which records and why">{notDrawn.length} record{notDrawn.length > 1 ? 's' : ''} not drawn: bad coordinates</button>}
            {activeFilterCount(filters) > 0 && <button className="gisx__chip is-blue" onClick={() => setFilters(EMPTY_FILTERS)}>{activeFilterCount(filters)} filter{activeFilterCount(filters) > 1 ? 's' : ''} · clear</button>}
            {aiHighlight.size > 0 && <button className="gisx__chip is-blue" onClick={() => setAiHighlight(new Set())}><AiMark size={12} /> {aiHighlight.size} from AI answer · clear</button>}
            {traced.length > 0 && <span className="gisx__chip is-blue">{traced.length} traced fiber asset{traced.length > 1 ? 's' : ''} <Link className="glink" to="/fiber/trace">Back to trace</Link> <button className="glink" onClick={() => { const n = new URLSearchParams(params); n.delete('highlight'); setParams(n); }}>Clear</button></span>}
          </div>
          {(threeD ? kinds3D.size > 0 || alone : hiddenKinds.size > 0) && <div className="gisx__chips" role="group" aria-label={threeD ? 'Utilities shown in 3D' : 'Utilities shown'}>
            {threeD && alone ? <button className="gisx__chip is-amber" onClick={() => setAlone(null)}>Showing one record alone · show all</button>
              : UTILITY_KIND_ORDER.filter((k) => k !== 'unknown' || kinds3D.has(k)).map((k) => { if (!kinds3D.has(k)) return <span key={k} className="gisx__chip gisx__kind is-none" title={`No ${UTILITY_KINDS[k].plural.toLowerCase()} loaded in this view. That does not mean none are there.`}><i aria-hidden /> {UTILITY_KINDS[k].plural}: none loaded</span>; const shown = !hiddenKinds.has(k), label = kinds3D.get(k)!; return <button key={k} className={`gisx__chip gisx__kind${shown ? '' : ' is-off'}`} aria-pressed={shown} title={shown ? `Hide ${label.toLowerCase()} in 2D and 3D` : `Show ${label.toLowerCase()} in 2D and 3D`}
                onClick={() => setHiddenKinds((s) => { const n = new Set(s); if (shown) n.add(k); else n.delete(k); return n; })}><i style={{ background: UTILITY_KINDS[k].color }} aria-hidden /> {label}</button>; })}
          </div>}
          </div>
          {threeD && stack.length > 0 && sel?.kind === 'feature' && stack.some((x) => x.id === sel.id) && <section className="gisx__stack" aria-label="Utilities at this point">
            <header><b>{stack.length > 1 ? `${stack.length} utilities at this point` : 'Selected utility'}</b><button className="glink" onClick={() => setStack([])} aria-label="Close this list"><X size={14} /></button></header>
            <ul>{stack.map((x) => <li key={x.id}><button aria-pressed={x.id === sel.id} onClick={() => { if (alone) setAlone(x.id); selectFeature(x.id); }}><i style={{ background: x.color }} aria-hidden /><span><b>{x.name}</b><small>{x.text}</small></span></button></li>)}</ul>
            <div className="gbtns"><button className="btn btn--secondary btn--sm" onClick={() => { const f = drawn.find((x) => x.id === sel.id); if (f) zoomTo(f); }}>Zoom to</button>
              <button className="btn btn--secondary btn--sm" aria-pressed={alone === sel.id} onClick={() => setAlone(alone === sel.id ? null : sel.id)}>{alone === sel.id ? 'Show all' : 'Show only this'}</button></div>
          </section>}
          <div className="gisx__tools">
            <button className={`gisx__tool${selecting ? ' is-on' : ''}`} onClick={() => (selecting ? setSelecting(false) : startArea())} aria-pressed={selecting} title="Hold and drag on the map to select an area"><SquareDashedMousePointer size={16} /><span>Select area</span></button>
            {closeUp && <button className={`gisx__tool${threeD ? ' is-on' : ''}`} onClick={() => { setThreeD(!threeD); setCutaway(false); leave3D(); }} title={threeD ? 'Back to the flat 2D map' : 'See the utilities beneath the ground. Drag with the right mouse button, or two fingers, to rotate and tilt.'} aria-pressed={threeD}><Box size={16} /><span>{threeD ? '2D' : '3D'}</span></button>}
            {threeD && <button className={`gisx__tool${cutaway ? ' is-on' : ''}`} onClick={() => setCutaway(!cutaway)} aria-pressed={cutaway} title={cutaway ? 'Back to the normal satellite view' : 'Underground view: dim the ground and show drop lines from the surface to each pipe'}><Layers size={16} /><span>{cutaway ? 'Surface' : 'Underground'}</span></button>}
            <button className="gisx__tool" onClick={() => map.current?.showUnitedStates()} title="Reset view: back to the whole United States" aria-label="Reset view to the United States"><Home size={16} /><span>U.S. view</span></button>
            {(bearing !== 0 || (pitch !== 0 && threeD)) && <button className="gisx__tool" onClick={() => map.current?.resetNorth()} title="Reset north and tilt"><Compass size={16} style={{ transform: `rotate(${-bearing}deg)` }} /><span>North</span></button>}
            <button className={`gisx__tool${tool.mode.startsWith('measure') ? ' is-on' : ''}`} onClick={() => { setTool(tool.mode === 'measure_distance' ? { mode: 'none' } : { mode: 'measure_distance', points: [] }); open('tools'); }} title="Measure distance"><Ruler size={16} /><span>Measure</span></button>
          </div>
          {sync.status === 'error' && <div className="gisx__empty" role="alert"><p>Map changes could not sync. Check your connection and reload the page.</p></div>}
          {import.meta.env.DEV && localTestMode && inScope.length === 0 && (
            <div className="gisx__devcard">
              {import.meta.env.DEV && localTestMode && (
                <button className="glink" onClick={async () => {
                  const { devSampleFeatures } = await import('./devSample');
                  const fs = devSampleFeatures().map((x) => ({ ...x, projectId: projectId === 'all' ? undefined : projectId }));
                  addFeatures(fs, 'Development sample loaded (fictional, not saved)');
                  setOn((s) => new Set([...s, ...fs.map((x) => x.layer)]));
                  say('Development sample loaded. Fictional records in this test workspace only; nothing is saved.');
                }}>Load development sample (fictional, test workspace only)</button>
              )}
            </div>
          )}
          {tool.mode === 'reshape' && (
            <div className="gisx__reshape" role="region" aria-label="Edit shape">
              <p><b>{tool.kind === 'point' ? 'Moving' : 'Editing shape of'} {reshapeTarget?.name ?? 'record'}</b> · {tool.kind === 'point' ? 'drag the point or click the new spot' : `${tool.points.length} points · drag a point to move it, click the map to add one at the end`}</p>
              {reshapeTarget && (reshapeTarget.confidence === 'field_verified' || reshapeTarget.quality) && <p className="gwarn">This record is {reshapeTarget.quality ? `rated ${reshapeTarget.quality.level}` : 'field verified'}. Saving a new position clears {reshapeTarget.quality ? 'the quality level' : ''}{reshapeTarget.quality && reshapeTarget.confidence === 'field_verified' ? ' and ' : ''}{reshapeTarget.confidence === 'field_verified' ? 'the verification' : ''} and requests verification again.</p>}
              <div className="gbtns">
                <button className="btn btn--primary btn--sm" disabled={tool.points.length < (tool.kind === 'point' ? 1 : tool.kind === 'line' ? 2 : 3)} onClick={saveReshape}>Save shape</button>
                {tool.kind !== 'point' && <button className="btn btn--secondary btn--sm" disabled={tool.points.length <= (tool.kind === 'line' ? 2 : 3)} onClick={() => setTool({ ...tool, points: tool.points.slice(0, -1) })}>Remove last point</button>}
                <button className="btn btn--secondary btn--sm" onClick={() => setTool({ mode: 'none' })}>Cancel</button>
              </div>
            </div>
          )}
          {(dragArea || area) && tool.mode !== 'reshape' && !picking && (!area || dragArea || tool.mode === 'none') && (
            <AreaBar drawing={!!dragArea} shape={areaShape} setShape={setAreaShape} dragM2={dragM2} ring={area} what={outlining && tool.mode === 'draw' ? LAYER_BY_ID[tool.layer].noun.toLowerCase() : undefined}
              onCancel={() => { setSelecting(false); if (outlining) setTool({ mode: 'none' }); }} onAgain={startArea} onClear={clearArea}
              onFind={() => { open('analyze'); setAreaRun((n) => n + 1); }} onConflicts={() => open('conflicts')}
              onCapture={() => { if (!area) return; setCapDraft((d) => ({ ...d, position: ringCenter(area), positionSource: 'map_pick', featureId: undefined })); open('capture'); }} />
          )}
          {((tool.mode !== 'none' && tool.mode !== 'reshape' && !(tool.mode === 'draw' && isClosed(tool.layer))) || picking) && <div className="gisx__mode" role="status">{picking === 'point' ? 'Tap the map to set the location' : picking === 'path' ? `Tap the map to add path points (${capDraft.path?.length ?? 0}) · Esc when done` : tool.mode === 'draw' && LAYER_BY_ID[tool.layer].geometry === 'point' ? 'Click the map to place it' : 'Click the map to add points · Esc to stop'}<button className="glink" onClick={() => { setTool({ mode: 'none' }); setPicking(false); }}>Done</button></div>}
          {flash && <div className="gisx__toast" role="status">{flash}</div>}
          {selectedConflict && panel !== 'conflicts' && <div className="gisx__float"><div className="ghead-row"><b>{selectedConflict.title}</b><button className="gicon" onClick={() => setSel(undefined)} aria-label="Close"><X size={14} /></button></div><ConflictDetail c={selectedConflict} /></div>}
          {menu && (
            <div className="gctx" style={{ left: menu.x, top: menu.y }} role="menu" onMouseLeave={() => setMenu(null)}>
              <p className="gctx__h">{menu.at[0].toFixed(6)}, {menu.at[1].toFixed(6)}</p>
              <button role="menuitem" onClick={() => { lookAt(menu.at, 12); setMenu(null); }}><Home size={14} /> Utilities at this property</button>
              <button role="menuitem" onClick={() => { void copyCoords(menu.at); setMenu(null); }}><Copy size={14} /> Copy coordinates</button>
              <button role="menuitem" onClick={() => { setCapDraft((d) => ({ ...d, position: menu.at, positionSource: 'map_pick', featureId: undefined })); open('capture'); setMenu(null); }}><Camera size={14} /> Field record here</button>
              <button role="menuitem" onClick={() => { setTool({ mode: 'measure_distance', points: [menu.at] }); open('tools'); setMenu(null); }}><Ruler size={14} /> Measure from here</button>
              <button role="menuitem" onClick={() => { map.current?.flyTo(menu.at); setMenu(null); }}><Crosshair size={14} /> Center here</button>
              <button role="menuitem" onClick={() => { setSel(undefined); askAi('Summarize the recorded infrastructure near this point, and list potential conflicts and low-confidence records.', menu.at); setMenu(null); }}><AiMark size={14} /> What’s near here? (AI)</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CaptureDetail({ c, features, onOpenReview, onSelect, me, onRemove }: { c: FieldCapture; features: GisFeature[]; onOpenReview: () => void; onSelect: (id: string) => void; me: { id: string; isManager: boolean }; onRemove: (c: FieldCapture) => void }) {
  const f = features.find((x) => x.id === c.featureId);
  return (
    <div className="gstack">
      <div><p className="geyebrow">Field record · {c.review ?? 'pending'} review</p><h3>{captureLabel(c.type)}</h3><p className="gsub">{c.by} · {new Date(c.at).toLocaleString()}</p></div>
      {c.note && <p>{c.note}</p>}
      <dl className="gfacts">
        {c.position && <div><dt>Location</dt><dd>{c.position[0].toFixed(6)}, {c.position[1].toFixed(6)}</dd></div>}
        <div><dt>Position from</dt><dd>{c.positionSource === 'device_gps' ? `Device GPS${typeof c.accuracyM === 'number' ? ` ±${Math.round(c.accuracyM)} m` : ''}` : c.positionSource === 'map_pick' ? 'Picked on the map' : 'Not stated'}</dd></div>
        {f && <div><dt>About</dt><dd><button className="glink" onClick={() => onSelect(f.id)}>{f.name}</button></dd></div>}
        {typeof c.depthM === 'number' && <div><dt>Depth</dt><dd>{(c.depthM * 3.2808).toFixed(2)} ft ({c.depthMethod ?? 'method not stated'})</dd></div>}
      </dl>
      {(c.review ?? 'pending') === 'pending' && <button className="btn btn--secondary btn--sm" onClick={onOpenReview}>Open review queue</button>}
      <RemoveCapture c={c} me={me} onRemove={onRemove} />
    </div>
  );
}
