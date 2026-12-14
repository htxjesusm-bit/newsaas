/**
 * Utility research for the agent: records around a place or along a route, from the same registry, discovered layers,
 * caches and adapters as the map, plus the company's own map records and GIS Cloud. Distances and crossings are
 * computed here from geometry. Only physical records (points and lines) are returned: service areas, availability
 * polygons and franchise boundaries are never presented as utility lines.
 */
import { ALL_LAYERS, UNCONNECTED, type RefLayerId } from '../gisRegistry.js';
import { cellOf, discoverCell, layerTile, type DiscoveredLayer, type RefRecord, type TileResult } from '../gisFetch.js';
import { catalogLayersFor } from '../engine/serve.js';
import { cloudNear } from '../gisNearby.js';
import { tileAction } from '../tileAction.js';
import type { Db } from '../gisStore.js';
import { VERIFICATION, statusFrom } from '../verificationRules.js';
import { bboxAround, distanceBetween, fmtLatLng, geomPts, thin, validGeom, type BBox } from './geo.js';
import type { Geom, LatLng, ResultInput, Trust } from './types.js';

/** Utility types the agent can ask for, and the map layers each covers. */
export const UTILITY_TYPES: Record<string, string[]> = {
  water: ['water'], sewer: ['sewer'], storm: ['storm'], gas: ['gas', 'pipeline'], electric: ['electric', 'pole'],
  telecom: ['telecom', 'fiber_route', 'handhole', 'vault', 'cabinet', 'conduit', 'duct_bank'], fiber: ['fiber_route', 'telecom', 'handhole', 'vault', 'conduit', 'duct_bank', 'aerial'],
  other: ['utility', 'bore_path', 'trench'],
};
const COMPANY_UTILITY_LAYERS = new Set(Object.values(UTILITY_TYPES).flat());
const wanted = (types: string[] | undefined) => (types?.length ? new Set(types.flatMap((t) => UTILITY_TYPES[t] ?? [])) : null);

const tileXY = (lat: number, lng: number, z: number) => {
  const n = 2 ** z, r = (lat * Math.PI) / 180;
  return { x: Math.floor(((lng + 180) / 360) * n), y: Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n) };
};
function tilesFor(b: BBox, z: number, max: number): { x: number; y: number }[] | null {
  const a = tileXY(b[3], b[0], z), c = tileXY(b[1], b[2], z);
  if ((c.x - a.x + 1) * (c.y - a.y + 1) > max) return null;
  const out = [];
  for (let x = a.x; x <= c.x; x++) for (let y = a.y; y <= c.y; y++) out.push({ x, y });
  return out;
}
const withTimeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), ms))]);
const toGeom = (g: RefRecord['g']): Geom => (g.t === 'p' ? { kind: 'point', at: [g.c[1], g.c[0]] } : { kind: 'line', path: g.c.map((c) => [c[1], c[0]] as LatLng) });

const CLASS_TRUST: Record<string, Trust> = { official_record: 'source_reported', company_gis: 'unverified', regional_dataset: 'approximate', community: 'approximate', discovered: 'approximate' };
const CLASS_CONFIDENCE: Record<string, string> = {
  official_record: 'Official published record; position as published, not field verified.',
  regional_dataset: 'Regional dataset: positions may be off by hundreds of feet.',
  community: 'OpenStreetMap community data: unverified.',
  discovered: 'Discovered public layer; publisher not reviewed by Ractify.',
  company_gis: "Your company's GIS Cloud record; not field verified.",
};
const DEPTH = /depth|cover|invert|elev/i, SIZE = /diam|size|width/i, OWNER = /owner|operator|agency|company/i, INSTALL = /install|year|built|date/i;

function missingFacts(a: Record<string, string>, line: boolean) {
  const k = Object.keys(a).join(' ');
  return [!DEPTH.test(k) && 'depth', line && !SIZE.test(k) && 'size', !OWNER.test(k) && 'owner', !INSTALL.test(k) && 'install date'].filter(Boolean) as string[];
}

interface PublicRec { r: RefRecord; provider: string; cls: string; source: string; url?: string; fetchedAt: string }

/** Company map records as stored (service role, already filtered by company and role). */
export interface CompanyFeature { id: string; name?: string; label?: string; layer?: string; geometry?: unknown; confidence?: string; constructionStatus?: string; evidence?: never; collectionMethod?: string; details?: Record<string, unknown>; source?: string; quality?: { level?: string }; projectId?: string; owner?: string; status?: string; depthFt?: number; updatedAt?: string }

export interface UtilitySearch { from: Geom; radiusM: number; types?: string[] }
export interface UtilityDeps { cache: Db | null; companyId: string; companyFeatures: CompanyFeature[]; discover?: boolean; waitMs?: number }

export async function searchUtilities(s: UtilitySearch, d: UtilityDeps): Promise<{ results: ResultInput[]; checked: string[]; unavailable: string[]; truncated: boolean }> {
  const pts = geomPts(s.from);
  const b = bboxAround(pts, s.radiusM);
  const center: LatLng = [(b[1] + b[3]) / 2, (b[0] + b[2]) / 2];
  const want = wanted(s.types);
  const waitMs = d.waitMs ?? 10_000;
  const found: PublicRec[] = [];
  const checked: string[] = [], unavailable: string[] = [];
  let truncated = false;

  // Built-in public sources (registry), each at its own tile zoom.
  const reg = ALL_LAYERS.filter((l) => l.coverage[0] < b[2] && l.coverage[2] > b[0] && l.coverage[1] < b[3] && l.coverage[3] > b[1] && (!want || want.has(l.layer)));
  await Promise.all(reg.map(async (l) => {
    const tiles = tilesFor(b, l.tileZoom, 16);
    const name = `${l.source.provider}: ${l.title}`;
    if (!tiles) { unavailable.push(`${name} (area too large; search a smaller area)`); return; }
    checked.push(name);
    const got = await withTimeout(Promise.all(tiles.map((t) => layerTile(l, l.source.class, l.tileZoom, t.x, t.y, d.cache))), waitMs);
    if (got === 'timeout') { unavailable.push(`${name} (did not answer in time)`); return; }
    for (const t of got) {
      if (t.error && !t.records.length) unavailable.push(`${name} (${t.error})`);
      if (t.truncated) truncated = true;
      for (const r of t.records) found.push({ r, provider: l.source.provider, cls: l.source.class, source: `${l.source.name}: ${l.title}`, url: l.url ?? l.source.homepage, fetchedAt: t.fetchedAt });
    }
  }));

  // Local layers found by discovery (catalogued, or searched now), served like the map does (store when harvested).
  if (d.discover !== false) {
    const cell = cellOf(center[0], center[1]);
    const [cat, disc] = await Promise.all([
      catalogLayersFor(d.cache, cell).catch(() => ({ layers: [] as DiscoveredLayer[], blocked: new Set<string>() })),
      withTimeout(discoverCell(cell, d.cache).catch(() => [] as DiscoveredLayer[]), 12_000),
    ]);
    const layers = [...new Map([...cat.layers, ...(disc === 'timeout' ? [] : disc)].filter((l) => !cat.blocked.has(l.id) && (!want || want.has(l.layer))).map((l) => [l.id, l])).values()].slice(0, 12);
    if (disc === 'timeout') unavailable.push('Search for local utility layers (did not answer in time)');
    const tiles = layers.length ? tilesFor(b, 16, 9) : [];
    if (layers.length && !tiles) unavailable.push('Local utility layers (area too large; search a smaller area)');
    for (const l of layers) checked.push(`${l.owner || new URL(l.url).hostname}: ${l.title} (discovered)`);
    if (tiles?.length) {
      const results: Record<string, TileResult>[] = [];
      const got = await withTimeout(Promise.all(tiles.map(async (t) => results.push((await tileAction({ z: 16, x: t.x, y: t.y, layers: [], discovered: layers }, d.cache)).results))), waitMs + 5000);
      if (got === 'timeout') unavailable.push('Some local utility layers (did not answer in time)');
      for (const res of results) for (const [id, t] of Object.entries(res)) {
        const l = layers.find((x) => x.id === id);
        if (!l) continue;
        if (t.error && !t.records.length) unavailable.push(`${l.title} (${t.error})`);
        for (const r of t.records) found.push({ r, provider: l.owner || new URL(l.url).hostname, cls: r.e?.cls ?? 'discovered', source: `${l.owner || new URL(l.url).hostname}: ${l.title}`, url: r.e?.url ?? l.url, fetchedAt: t.fetchedAt });
      }
    }
  }

  // The company's GIS Cloud account.
  const gc = await cloudNear(d.companyId, center, Math.min(500, s.radiusM + 50)).catch(() => ({ records: [], unavailable: ['GIS Cloud (lookup failed)'] }));
  unavailable.push(...gc.unavailable);

  const results: ResultInput[] = [];
  const seen = new Set<string>();
  for (const f of found) {
    if (seen.has(f.r.id)) continue;
    seen.add(f.r.id);
    if (want && !want.has(f.r.layer)) continue;
    const g = toGeom(f.r.g);
    const sep = distanceBetween(s.from, g);
    if (sep.m > s.radiusM) continue;
    const status = statusFrom({ publicClass: f.cls, publicProvider: f.provider, details: f.r.a, retrievedAt: f.fetchedAt }).status;
    const attrs = { ...f.r.a };
    if (f.r.x) for (const [k, v] of Object.entries(f.r.x)) if (v !== undefined && v !== null && v !== '') attrs[k] = String(v);
    results.push({
      kind: 'utility', title: `${f.r.noun}${f.r.name && f.r.name !== f.r.noun ? `: ${f.r.name}` : ''}`, subtitle: f.r.label, geometry: thin(g), distanceM: sep.m, crosses: sep.crosses,
      location: g.kind === 'point' ? fmtLatLng(g.at) : undefined, dates: [], organization: f.provider, sourceName: f.source, sourceUrl: f.r.e?.url ?? f.url,
      lastUpdated: f.r.e?.upd, retrievedAt: f.fetchedAt, verification: VERIFICATION[status].label, trust: CLASS_TRUST[f.cls] ?? 'approximate',
      confidence: CLASS_CONFIDENCE[f.cls] ?? 'Source standing unknown.', missing: missingFacts(f.r.a, g.kind !== 'point'), attributes: { 'Utility type': f.r.layer, ...Object.fromEntries(Object.entries(attrs).slice(0, 14)) },
    });
  }
  for (const r of gc.records) {
    if (!r.geometry || (want && !want.has(r.layer ?? ''))) continue;
    const g = r.geometry as Geom;
    const sep = distanceBetween(s.from, g);
    if (sep.m > s.radiusM) continue;
    results.push({
      kind: 'utility', title: `${r.noun}: ${r.name ?? ''}`.trim(), geometry: thin(g), distanceM: sep.m, crosses: sep.crosses, dates: [], organization: r.provider, sourceName: r.provider,
      verification: VERIFICATION.records_based.label, trust: 'unverified', confidence: CLASS_CONFIDENCE.company_gis, missing: missingFacts(r.attrs, g.kind !== 'point'), attributes: { 'Utility type': r.layer ?? '', ...r.attrs },
    });
  }

  // The company's own map records (utilities and routes, not project areas).
  for (const f of d.companyFeatures) {
    if (!f.layer || !COMPANY_UTILITY_LAYERS.has(f.layer) || (want && !want.has(f.layer)) || !validGeom(f.geometry) || f.geometry.kind === 'polygon') continue;
    const sep = distanceBetween(s.from, f.geometry);
    if (sep.m > s.radiusM) continue;
    const status = statusFrom({ confidence: f.confidence, constructionStatus: f.constructionStatus, evidence: f.evidence, collectionMethod: f.collectionMethod, details: f.details, source: f.source, qualityLevel: f.quality?.level } as never).status;
    const attributes: Record<string, string> = { 'Utility type': f.layer };
    for (const [k, v] of [['Owner', f.owner], ['Status', f.status ?? f.constructionStatus], ['Confidence', f.confidence], ['Source', f.source], ['Quality level', f.quality?.level], ['Depth (ft)', f.depthFt]] as [string, unknown][]) if (v !== undefined && v !== null && v !== '') attributes[k] = String(v);
    results.push({
      kind: 'utility', title: `${f.label || f.layer}: ${f.name ?? f.id}`, geometry: thin(f.geometry), distanceM: sep.m, crosses: sep.crosses, dates: f.updatedAt ? [{ label: 'Updated', value: f.updatedAt.slice(0, 10) }] : [],
      organization: f.owner ?? 'Your company', sourceName: 'Your company map records', verification: VERIFICATION[status].label, trust: status === 'verified' ? 'verified' : 'unverified',
      confidence: status === 'verified' ? 'Field verified record.' : 'Company record without documented field verification.', missing: [f.depthFt === undefined && 'depth', !f.owner && 'owner'].filter(Boolean) as string[],
      attributes, open: { kind: 'feature', id: f.id },
    });
  }
  results.sort((a, b) => (a.crosses === b.crosses ? (a.distanceM ?? 0) - (b.distanceM ?? 0) : a.crosses ? -1 : 1));
  return { results: balanced(results, 80), checked: [...new Set(checked)], unavailable: [...new Set(unavailable)], truncated: truncated || results.length > 80 };
}

/** At most `max` results, nearest first, sharing places across utility types so one dense type (storm inlets) cannot hide the others. */
export function balanced(sorted: ResultInput[], max: number): ResultInput[] {
  if (sorted.length <= max) return sorted;
  const byType = new Map<string, ResultInput[]>();
  for (const r of sorted) { const t = r.attributes['Utility type'] ?? ''; byType.set(t, [...(byType.get(t) ?? []), r]); }
  const keep = new Set<ResultInput>();
  for (let i = 0; keep.size < max; i++) {
    let added = false;
    for (const list of byType.values()) if (i < list.length && keep.size < max) { keep.add(list[i]); added = true; }
    if (!added) break;
  }
  return sorted.filter((r) => keep.has(r));
}

/** Who publishes utility records for an area, what each contains and its limits; and researched sources that are not connected. */
export async function sourcesForArea(at: LatLng, cache: Db | null): Promise<ResultInput[]> {
  const [lat, lng] = at;
  const out: ResultInput[] = [];
  const bySource = new Map<string, (typeof ALL_LAYERS)[number][]>();
  for (const l of ALL_LAYERS) if (lng >= l.coverage[0] && lng <= l.coverage[2] && lat >= l.coverage[1] && lat <= l.coverage[3]) bySource.set(l.source.id, [...(bySource.get(l.source.id) ?? []), l]);
  for (const ls of bySource.values()) {
    const s = ls[0].source;
    out.push({
      kind: 'source', title: s.name, subtitle: s.contents, organization: s.provider, sourceName: s.attribution, sourceUrl: s.homepage, lastUpdated: s.updated, location: s.coverageLabel, dates: [],
      verification: s.class === 'official_record' ? 'Official records' : s.class === 'community' ? 'Community data' : 'Regional dataset', trust: CLASS_TRUST[s.class] ?? 'approximate',
      confidence: `${s.accuracy}. ${s.limitations}`, missing: [], attributes: { Layers: ls.map((l) => l.title).join(', '), License: s.license, 'Coordinate system': s.crs },
    });
  }
  const cat = await catalogLayersFor(cache, cellOf(lat, lng)).catch(() => ({ layers: [] as DiscoveredLayer[] }));
  for (const l of cat.layers.slice(0, 15)) out.push({
    kind: 'source', title: l.title, subtitle: `${l.noun} (${l.geometry})`, organization: l.owner || new URL(l.url).hostname, sourceName: 'Discovered public layer', sourceUrl: l.url, lastUpdated: l.lastEdit, dates: [],
    verification: l.reviewed === 'approved' ? 'Reviewed and approved' : 'Not reviewed', trust: 'approximate', confidence: CLASS_CONFIDENCE.discovered, missing: [], attributes: { 'Utility type': l.layer, ...(l.copyright ? { Copyright: l.copyright.slice(0, 160) } : {}) },
  });
  for (const u of UNCONNECTED) out.push({
    kind: 'source', title: `${u.name} (not connected)`, subtitle: u.contents, organization: u.provider, sourceUrl: u.homepage, dates: [], verification: `Not connected: ${u.status.replace(/_/g, ' ')}`, trust: 'unverified',
    confidence: u.reason, missing: [], attributes: {},
  });
  return out;
}

export const isUtilityLayer = (l: string): l is RefLayerId => COMPANY_UTILITY_LAYERS.has(l);
