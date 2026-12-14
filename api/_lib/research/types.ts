/**
 * Shared types for the AI research agent. Results are built by the server from real records (company data, public
 * GIS services, procurement APIs); the language model only cites them by id and never supplies their facts.
 */
export type LatLng = [number, number];
export type Geom = { kind: 'point'; at: LatLng } | { kind: 'line'; path: LatLng[] } | { kind: 'polygon'; ring: LatLng[] };

/**
 * How far a result can be trusted, shown on every result card:
 *  verified         company record with documented field verification
 *  source_reported  as published by the named source (official record, procurement notice, project database)
 *  approximate      a position or match that is approximate (geocoded address, regional dataset, discovered layer)
 *  unverified       a company record without field verification, or a source of unknown standing
 */
export type Trust = 'verified' | 'source_reported' | 'approximate' | 'unverified';

export type ResultKind = 'utility' | 'project' | 'opportunity' | 'dataset' | 'company_record' | 'place' | 'source';

export interface ResearchResult {
  /** Short id the model cites, e.g. r4. */
  id: string;
  kind: ResultKind;
  title: string;
  subtitle?: string;
  location?: string;
  geometry?: Geom;
  /** Plan-view distance from the searched place or route, computed by the server. */
  distanceM?: number;
  crosses?: boolean;
  dates: { label: string; value: string }[];
  organization?: string;
  sourceName?: string;
  sourceUrl?: string;
  lastUpdated?: string;
  retrievedAt: string;
  /** Verification status as the app computes it, e.g. "Records-based". */
  verification: string;
  trust: Trust;
  confidence: string;
  missing: string[];
  attributes: Record<string, string>;
  /** A Ractify record this result opens. */
  open?: { kind: 'feature' | 'project'; id: string };
}

export interface ToolLogEntry { tool: string; args: Record<string, unknown>; ms: number; ok: boolean; summary: string; results: string[] }

export type ResultInput = Omit<ResearchResult, 'id' | 'retrievedAt'> & { retrievedAt?: string };

/** Results of one research run, deduplicated by a stable key. */
export class Registry {
  private byKey = new Map<string, ResearchResult>();
  private n = 0;
  constructor(private readonly now = () => new Date().toISOString()) {}
  add(key: string, r: ResultInput): ResearchResult {
    const had = this.byKey.get(key);
    if (had) {
      // The same record found again: keep the nearer distance and any crossing.
      if (r.distanceM !== undefined && (had.distanceM === undefined || r.distanceM < had.distanceM)) had.distanceM = r.distanceM;
      if (r.crosses) had.crosses = true;
      return had;
    }
    const out: ResearchResult = { ...r, id: `r${++this.n}`, retrievedAt: r.retrievedAt ?? this.now() };
    this.byKey.set(key, out);
    return out;
  }
  get(id: string) { return [...this.byKey.values()].find((r) => r.id === id); }
  all() { return [...this.byKey.values()]; }
}

/** One line per result for the model: id, what, where, source, trust, and the facts it may cite. */
export function brief(r: ResearchResult): string {
  const facts = [
    r.subtitle, r.location && `location: ${r.location}`, r.distanceM !== undefined && (r.crosses ? 'crosses the route in plan view' : `${r.distanceM.toFixed(0)} m (${(r.distanceM * 3.2808).toFixed(0)} ft) away in plan view`),
    ...r.dates.map((d) => `${d.label}: ${d.value}`), r.organization && `organization: ${r.organization}`, r.sourceName && `source: ${r.sourceName}`,
    r.lastUpdated && `source updated: ${r.lastUpdated}`, `verification: ${r.verification}`, `trust: ${r.trust}`,
    r.missing.length && `missing: ${r.missing.join(', ')}`,
    Object.keys(r.attributes).length && `attributes: ${Object.entries(r.attributes).slice(0, 10).map(([k, v]) => `${k}=${v}`).join('; ')}`,
  ].filter(Boolean);
  return `[${r.id}] ${r.kind}: ${r.title}${facts.length ? ` — ${facts.join('; ')}` : ''}`;
}
