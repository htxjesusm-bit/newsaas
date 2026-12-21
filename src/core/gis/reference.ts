/**
 * Public reference data in the browser: the server's source catalog, map-tile math, and conversion of public records
 * into read-only map features. Records are never written to company storage from here.
 */
import type { Confidence, GisFeature, LayerId, SourceClass } from './types';

export type BBox = [number, number, number, number]; // west, south, east, north

export interface CatalogLayer {
  id: string; title: string; layer: LayerId; noun: string; symbol?: string; geometry: 'line' | 'point';
  adapter: 'arcgis' | 'osm' | 'snapshot'; url?: string; tileZoom: number; minZoom: number; coverage: BBox;
  /** Zoom of simplified overview tiles (lines shown from this zoom up to minZoom); absent: detail zoom only. */
  overviewZoom?: number;
  /** Zoomed out, the publisher's map service draws this network as an image (see networkImages.ts). */
  overviewImage?: { service: string; ids: number[]; width: number; shows: string };
}
export interface CatalogSource {
  id: string; provider: string; name: string; homepage: string; class: SourceClass; confidence: Confidence;
  contents: string; coverageLabel: string; geometry: string; license: string; attribution: string; updated: string;
  crs: string; accuracy: string; limitations: string; access: string; layers: CatalogLayer[];
}
export interface UnconnectedSource {
  id: string; provider: string; name: string; homepage: string;
  status: 'restricted' | 'not_physical' | 'not_utility' | 'download_only' | 'requires_agreement'; contents: string; reason: string;
}
export interface SourceHealth { layerId: string; status: 'ok' | 'degraded' | 'down' | 'unknown'; lastChecked?: string; lastOk?: string; lastError?: string; lastEdit?: string; recordCount?: number; crs?: string; failures: number }
export interface Catalog { sources: CatalogSource[]; unconnected: UnconnectedSource[]; health?: SourceHealth[] }
export interface RefRecord {
  id: string; layer: LayerId; noun: string; name: string; label?: string; symbol?: string;
  g: { t: 'p'; c: [number, number] } | { t: 'l'; c: [number, number][] }; a: Record<string, string>;
  /** 1: simplified overview record (no attributes, generalized line). */
  s?: 1;
  /** Evidence kept with records served from the shared store: class, version, when stored, publisher's date, and
   * only what the source itself states about verification, accuracy and coordinate system. */
  e?: { cls: string; v: number; ret: string; upd?: string; vm?: string; acc?: string; crs?: string; url?: string };
  /** Fiber/telecom: placement, tier, status, owner, fiber count, each only as the record states it (see api/_lib/fiber.ts). */
  x?: FiberFacts;
}
export interface FiberFacts {
  place?: 'aerial' | 'underground' | 'submarine';
  tier?: 'long_haul' | 'middle_mile' | 'last_mile' | 'drop';
  status?: 'existing' | 'proposed' | 'abandoned';
  owner?: string;
  fibers?: number;
  from: Partial<Record<'place' | 'tier' | 'status' | 'owner' | 'fibers', string>>;
}
export const FIBER_PLACE = { aerial: 'Aerial (on poles)', underground: 'Underground', submarine: 'Submarine' } as const;
export const FIBER_TIER = { long_haul: 'Long-haul / backbone', middle_mile: 'Middle-mile', last_mile: 'Last-mile / distribution', drop: 'Service drop' } as const;
export const FIBER_STATUS = { existing: 'Existing', proposed: 'Proposed / planned', abandoned: 'Abandoned / inactive' } as const;

/** Evidence classes. Only field work makes a record verified; none of these public classes does. */
export const EVIDENCE_CLASS: Record<string, string> = {
  official_record: 'Official documented record',
  digitized_drawing: 'Digitized from a drawing',
  customer_record: 'Customer-provided record',
  field_collected: 'Field-collected',
  independently_verified: 'Independently verified',
  ai_inferred: 'AI-inferred (not a location)',
  unverified_observation: 'Unverified observation',
};
export interface TileResult { records: RefRecord[]; truncated: boolean; fetchedAt: string; error?: string }
export interface DiscoveredLayer {
  id: string; url: string; title: string; service: string; owner: string; layer: LayerId; noun: string; geometry: 'line' | 'point'; countInCell: number;
  crs?: string; copyright?: string; lastEdit?: string;
  /** Ractify's review of the layer: approved (content and terms checked) or pending. Never field verification. */
  reviewed?: 'approved' | 'pending';
  /** Served from Ractify's store, collected on a schedule, instead of live from the publisher. */
  stored?: boolean;
  /** Area that holds the layer's records, and the publisher's stated terms, when the nationwide catalog has them. */
  extent?: BBox; terms?: string;
}

export const SOURCE_CLASS: Record<SourceClass, { label: string; hint: string }> = {
  official_record: { label: 'Official published record', hint: 'Published by the owning agency; general reference only, not verified in the field.' },
  regional_dataset: { label: 'Regional dataset', hint: 'State or national map; positions can be off by hundreds of feet.' },
  community: { label: 'Community mapped', hint: 'OpenStreetMap volunteers; incomplete and unverified.' },
  company_gis: { label: 'Company GIS (GIS Cloud)', hint: 'Your company’s own GIS Cloud data, loaded with its API key and visible only to your company. Records-based: not field verified unless verification is documented.' },
  discovered: { label: 'Discovered public layer', hint: 'Found automatically in a public GIS catalog for this area; publisher and quality not reviewed.' },
};

/** Discovered layers are loaded at the same detail as city layers. */
export const DISCOVERED_TILE_ZOOM = 16;
export const DISCOVERED_MIN_ZOOM = 15.5;
export const DISCOVERY_MIN_ZOOM = 13;
/** Discovered line layers also get simplified overview tiles at this zoom. */
export const DISCOVERED_OVERVIEW_ZOOM = 14;

// ---------------------------------------------------------------- tiles

export const lngToX = (lng: number, z: number) => Math.floor(((lng + 180) / 360) * 2 ** z);
export const latToY = (lat: number, z: number) => { const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z); };
export function tileBBox(z: number, x: number, y: number): BBox {
  const n = 2 ** z;
  const lat = (j: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / n))) * 180) / Math.PI;
  return [(x / n) * 360 - 180, lat(y + 1), ((x + 1) / n) * 360 - 180, lat(y)];
}
/** Tiles covering a view, or null when there would be more than `max` (zoom in first). */
export function tilesFor(b: BBox, z: number, max = 36): { x: number; y: number }[] | null {
  const x0 = lngToX(b[0], z), x1 = lngToX(b[2], z), y0 = latToY(b[3], z), y1 = latToY(b[1], z);
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > max) return null;
  const out: { x: number; y: number }[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push({ x, y });
  return out;
}
export const intersects = (a: BBox, b: BBox) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
export const cellKey = (lat: number, lng: number) => `${Math.floor(lng / 0.2)}:${Math.floor(lat / 0.2)}`;

// ---------------------------------------------------------------- records → map features

export interface RefOrigin { sourceId: string; layerId: string; sourceName: string; provider: string; class: SourceClass; confidence: Confidence; license: string; accuracy: string; limitations: string; updated: string; homepage?: string; owner?: string; attribution: string; reviewed?: 'approved' | 'pending' }

export function originOf(src: CatalogSource, layerId: string): RefOrigin {
  return { sourceId: src.id, layerId, sourceName: src.name, provider: src.provider, class: src.class, confidence: src.confidence, license: src.license, accuracy: src.accuracy, limitations: src.limitations, updated: src.updated, homepage: src.homepage, attribution: src.attribution };
}
export function originOfDiscovered(d: DiscoveredLayer): RefOrigin {
  const host = (() => { try { return new URL(d.url).hostname; } catch { return d.url; } })();
  return {
    sourceId: `disc:${d.id}`, layerId: d.id, sourceName: `${d.service || d.title} (${d.title})`, provider: d.owner ? `${d.owner} on ${host}` : host, class: 'discovered', confidence: 'unknown',
    license: d.terms ? `Publisher’s terms: ${d.terms}` : 'Published as a public layer; terms not stated in the catalog. Check with the publisher before relying on it.', accuracy: 'Not stated.',
    limitations: d.reviewed === 'approved'
      ? 'Found automatically and passed Ractify’s checks (official publisher, stated terms, utility records). Completeness and currency are the publisher’s; not verified in the field.'
      : 'Found automatically; the publisher, completeness and currency have not been reviewed.',
    updated: d.lastEdit ? `Publisher’s last edit ${d.lastEdit.slice(0, 10)}` : 'Not stated by the publisher', homepage: d.url, owner: d.owner,
    attribution: d.copyright || (d.owner ? `${d.owner} (${host})` : host), reviewed: d.reviewed,
  };
}

export function toFeature(r: RefRecord, o: RefOrigin, retrievedAt: string): GisFeature {
  const geometry = r.g.t === 'p' ? { kind: 'point' as const, at: [r.g.c[1], r.g.c[0]] as [number, number] } : { kind: 'line' as const, path: r.g.c.map((c) => [c[1], c[0]] as [number, number]) };
  return {
    id: `ref:${r.id}`, companyId: '', layer: r.layer,
    name: r.s ? `${r.noun} route (simplified)` : r.name || `${r.noun} ${r.id.split(':').slice(1).join(':')}`,
    label: r.s ? (Number(r.a.n) > 1 ? `${r.a.n} ${r.noun.toLowerCase()} records joined for this zoom` : `${r.noun}, simplified for this zoom`) : r.label || r.noun,
    // A record that states it is proposed is drawn as proposed whatever the source's general confidence.
    confidence: r.x?.status === 'proposed' ? 'proposed' : o.confidence, source: `${o.provider}: ${o.sourceName}`, status: o.class === 'company_gis' ? 'GIS Cloud record (not field verified)' : 'Public record (not verified)',
    geometry, details: r.s ? { 'Source records in this route': r.a.n ?? '1' } : r.a, connectedTo: [], documents: [], history: [], thirdParty: true, symbol: r.symbol,
    collectionMethod: o.class === 'company_gis' ? 'other' : 'public_dataset', attribution: o.attribution,
    reference: { ...(r.s ? { simplified: true } : {}), sourceId: o.sourceId, layerId: o.layerId, sourceName: o.sourceName, provider: o.provider, class: o.class, noun: r.noun, license: o.license, accuracy: o.accuracy, limitations: o.limitations, updated: o.updated, homepage: o.homepage, owner: o.owner, retrievedAt, ...(o.reviewed === 'approved' ? { reviewed: true } : {}), ...(r.x ? { fiber: r.x } : {}),
      ...(r.e ? { evidence: { cls: r.e.cls, version: r.e.v, storedAt: r.e.ret, publisherUpdated: r.e.upd, verificationMethod: r.e.vm, statedAccuracy: r.e.acc, sourceCrs: r.e.crs, url: r.e.url } } : {}) },
  };
}

/** A copy of a public record for a company's own records (keeps its source; never marked verified). */
export function copyForCompany(f: GisFeature, projectId: string | undefined, by: string): Omit<GisFeature, 'id' | 'companyId' | 'history'> {
  const ref = f.reference!;
  const { reference: _r, id: _i, companyId: _c, history: _h, ...rest } = f;
  return {
    ...rest, projectId, status: 'Copied from public record', confidence: f.confidence === 'recorded' ? 'recorded' : f.confidence,
    details: { ...f.details, 'Public source': `${ref.provider}: ${ref.sourceName}`, 'Public record id': f.id.replace(/^ref:/, ''), 'Retrieved': ref.retrievedAt.slice(0, 10) },
    evidence: [{ id: `ev-${Date.now().toString(36)}`, kind: 'documented', at: new Date().toISOString(), by, method: `Copied from ${ref.provider} (${ref.sourceName}), retrieved ${ref.retrievedAt.slice(0, 10)}; not verified` }],
    createdAt: new Date().toISOString(),
  };
}

/**
 * Folds community (OpenStreetMap) points into an official record of the same layer within `meters` (the same hydrant
 * or manhole mapped twice). Returns the kept features and how many were folded. Lines are handled by foldCopies.
 */
export function foldDuplicates(fs: GisFeature[], meters = 4): { kept: GisFeature[]; folded: number } {
  const cell = (lat: number, lng: number) => `${Math.round(lat * 4000)}:${Math.round(lng * 4000)}`; // ~28 m cells
  const official = new Map<string, { at: [number, number]; layer: string }[]>();
  for (const f of fs) {
    if (f.reference?.class !== 'official_record' || f.geometry.kind !== 'point') continue;
    const [la, ln] = f.geometry.at; const k = cell(la, ln);
    official.set(k, [...(official.get(k) ?? []), { at: f.geometry.at, layer: f.layer }]);
  }
  if (!official.size) return { kept: fs, folded: 0 };
  let folded = 0;
  const kept = fs.filter((f) => {
    if (f.reference?.class !== 'community' || f.geometry.kind !== 'point') return true;
    const [la, ln] = f.geometry.at; const ci = Math.round(la * 4000), cj = Math.round(ln * 4000);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of official.get(`${ci + i}:${cj + j}`) ?? []) {
      if (o.layer !== f.layer) continue;
      const dy = (o.at[0] - la) * 111_320, dx = (o.at[1] - ln) * 111_320 * Math.cos((la * Math.PI) / 180);
      if (Math.hypot(dx, dy) <= meters) { folded++; return false; }
    }
    return true;
  });
  return { kept, folded };
}

/**
 * The same pipe published by two agencies (a city and its flood district, a state and a water district) is shown once.
 * Only records of one utility from different owners count, and for a line both of its ends must agree within `meters`:
 * two parallel mains never share both ends. The copy with a recorded depth is kept, then the one with more facts.
 */
export function foldCopies(fs: GisFeature[], meters = 2.5): { kept: GisFeature[]; folded: number } {
  const CELL = 1 / 20_000; // ~5.5 m, so a match is always in a neighboring cell
  const ends = (f: GisFeature): [number, number][] => (f.geometry.kind === 'point' ? [f.geometry.at] : f.geometry.kind === 'line' && f.geometry.path.length > 1 ? [f.geometry.path[0], f.geometry.path[f.geometry.path.length - 1]] : []);
  const near = (a: [number, number], b: [number, number]) => Math.hypot((a[0] - b[0]) * 111_320, (a[1] - b[1]) * 111_320 * Math.cos((a[0] * Math.PI) / 180)) <= meters;
  const owner = (f: GisFeature) => f.reference!.owner || f.reference!.provider;
  const candidates = fs.filter((f) => f.reference && !f.reference.simplified && (f.reference.class === 'discovered' || f.reference.class === 'official_record'));
  if (new Set(candidates.map(owner)).size < 2) return { kept: fs, folded: 0 };
  const facts = (f: GisFeature) => (f.depthM != null ? 1000 : 0) + Object.values(f.details ?? {}).filter((v) => v !== '' && v != null).length;
  const score = new Map(candidates.map((f) => [f.id, facts(f)]));
  const seen = new Map<string, { f: GisFeature; e: [number, number][] }[]>();
  const drop = new Set<string>();
  for (const f of [...candidates].sort((a, b) => score.get(b.id)! - score.get(a.id)! || (a.id < b.id ? -1 : 1))) {
    const e = ends(f);
    if (!e.length) continue;
    const kind = `${f.layer}|${f.geometry.kind}|${f.geometry.kind === 'point' ? f.reference!.noun : ''}`;
    const same = (o: { f: GisFeature; e: [number, number][] }) => owner(o.f) !== owner(f)
      && (e.length === 1 ? near(e[0], o.e[0]) : (near(e[0], o.e[0]) && near(e[1], o.e[1])) || (near(e[0], o.e[1]) && near(e[1], o.e[0])));
    const ci = Math.round(e[0][0] / CELL), cj = Math.round(e[0][1] / CELL);
    let copy = false;
    for (let i = -1; i <= 1 && !copy; i++) for (let j = -1; j <= 1 && !copy; j++) copy = !!seen.get(`${kind}|${ci + i}|${cj + j}`)?.some(same);
    if (copy) { drop.add(f.id); continue; }
    for (const p of e) { const k = `${kind}|${Math.round(p[0] / CELL)}|${Math.round(p[1] / CELL)}`; const l = seen.get(k); if (l) l.push({ f, e }); else seen.set(k, [{ f, e }]); }
  }
  return drop.size ? { kept: fs.filter((f) => !drop.has(f.id)), folded: drop.size } : { kept: fs, folded: 0 };
}
