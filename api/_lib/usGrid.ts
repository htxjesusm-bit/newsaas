/**
 * Geographic coverage of all land, lived in or not: 0.1 degree squares over the 50 states, DC and Puerto Rico. Two
 * things are kept apart: the map opens everywhere, and a square counts as covered only where a publisher has a record.
 */
import { US_STATES } from './engine/states.js';
import { COUNTIES } from './usCoverage.data.js';
import { FIPS } from './usCoverage.js';

/** The same categories for every place in the country, in the order the map lists them. */
export const GRID_KINDS = ['Water', 'Sewer', 'Storm', 'Electric', 'Gas and pipelines', 'Fiber optic', 'Telecommunications', 'Conduits and duct banks', 'Utility poles and street lights', 'Handholes', 'Vaults', 'Cabinets', 'Splice closures', 'Other utilities'] as const;
export function gridKindOf(layer: string, noun = ''): number {
  if (layer === 'utility') return 13; // "conduit, use not stated" may carry water: never counted as a telecom or electric duct
  if (/conduit|duct ?bank/i.test(noun) || layer === 'conduit' || layer === 'duct_bank') return 7;
  if (layer === 'telecom') return /fiber|fibre/i.test(noun) ? 5 : 6;
  return ({ water: 0, sewer: 1, storm: 2, electric: 3, gas: 4, pipeline: 4, fiber_route: 5, aerial: 6, pole: 8, handhole: 9, vault: 10, cabinet: 11, splice_closure: 12, utility: 13 } as Record<string, number>)[layer] ?? -1;
}

type Run = [number, number, number, string, number];
/** The 13 categories looked for everywhere; "other utilities" is kept but never adds to a score. */
export const WANTED = 13;
export const kindsIn = (m: number) => { let n = 0; for (let i = 0; i < WANTED; i++) if (m & (1 << i)) n++; return n; };
/** `byCount[n]`: squares where n of the 13 categories have a record. `score`: categories found, of all that were looked for. */
export interface GridTotals { squares: number; any: number; local: number; kinds: number[]; none: number; byCount: number[]; score: number }
/** `local`: water, sewer or storm, the networks that serve property. The rest may only pass through. */
export function totals(runs: Run[]): GridTotals {
  const t: GridTotals = { squares: 0, any: 0, local: 0, none: 0, kinds: GRID_KINDS.map(() => 0), byCount: Array(WANTED + 1).fill(0), score: 0 };
  for (const [, , n, , m] of runs) { t.squares += n; t.byCount[kindsIn(m)] += n; if (m) t.any += n; else t.none += n; if (m & 7) t.local += n; GRID_KINDS.forEach((_, i) => { if (m & (1 << i)) t.kinds[i] += n; }); }
  t.score = t.squares ? t.byCount.reduce((s, n, i) => s + n * i, 0) / (t.squares * WANTED) : 0;
  return t;
}
/** The nation and each state, or one state's counties with the runs of squares to draw. */
export async function gridReport(state?: string) {
  const { GRID, GRID_ON, GRID_PARTLY, GRID_SILENT } = await import('./usGrid.data.js');
  const fips = Object.entries(FIPS).find(([, a]) => a === state)?.[0];
  if (fips) { const runs = GRID.filter((r) => r[3].startsWith(fips)), byCounty = new Map<string, Run[]>(), names = new Map(COUNTIES.map((c) => [c[0], c[1]]));
    for (const r of runs) (byCounty.get(r[3]) ?? byCounty.set(r[3], []).get(r[3])!).push(r);
    const counties = [...byCounty].map(([id, rs]) => ({ id, name: names.get(id) ?? id, ...totals(rs) }));
    return { counties, countedOn: GRID_ON, kinds: GRID_KINDS, state, total: totals(runs), runs: runs.map(([x, y, n, c, m]) => [x, y, n, m, c]) }; }
  const name = new Map(US_STATES.map((s) => [s.abbr, s.name]));
  const by = new Map<string, Run[]>(); for (const r of GRID) { const f = r[3].slice(0, 2); (by.get(f) ?? by.set(f, []).get(f)!).push(r); }
  return { countedOn: GRID_ON, kinds: GRID_KINDS, partly: GRID_PARTLY, silent: GRID_SILENT.length, nation: totals(GRID), states: Object.entries(FIPS).map(([f, abbr]) => ({ state: abbr, name: name.get(abbr) ?? abbr, ...totals(by.get(f) ?? []) })) };
}

/** Connected publishers with their layers and kinds, and the layers that did not answer on the day of the audit. */
export async function connections() {
  const [{ GRID_ON, GRID_SILENT }, { US_ROWS, US_TEXT }, { SOURCES, UNCONNECTED }] = await Promise.all([import('./usGrid.data.js'), import('./usCatalog.data.js'), import('./gisRegistry.js')]);
  const silent = new Set(GRID_SILENT), by = new Map<string, { name: string; layers: number; records: number; kinds: Set<string>; edit: string }>(), failed: { id: string; title: string; provider: string; url: string }[] = [];
  const add = (id: string, title: string, name: string, layer: string, noun: string, url: string, records: number, edit: string) => {
    const p = by.get(name) ?? by.set(name, { name, layers: 0, records: 0, kinds: new Set(), edit: '' }).get(name)!, k = gridKindOf(layer, noun);
    p.layers++; p.records += records; if (k >= 0) p.kinds.add(GRID_KINDS[k]); if (edit > p.edit) p.edit = edit;
    if (silent.has(id)) failed.push({ id, title, provider: name, url });
  };
  for (const r of US_ROWS) add(r[0], r[2], US_TEXT[r[4]], r[5], US_TEXT[r[6]], r[1], r[9], r[11] || '');
  for (const s of SOURCES) for (const l of s.layers) add(l.id, l.title, s.provider, l.layer, l.noun, l.url ?? '', 0, '');
  const yearAgo = new Date(Date.parse(GRID_ON) - 365 * 86400_000).toISOString().slice(0, 10), dated = US_ROWS.filter((r) => r[11]);
  return {
    checkedOn: GRID_ON, layers: [...by.values()].reduce((n, p) => n + p.layers, 0), failed,
    updates: { recent: dated.filter((r) => String(r[11]) >= yearAgo).length, older: dated.filter((r) => String(r[11]) < yearAgo).length, unknown: US_ROWS.length - dated.length },
    providers: [...by.values()].sort((a, b) => b.layers - a.layers).map((p) => ({ ...p, kinds: [...p.kinds], edit: p.edit || null })),
    notConnected: UNCONNECTED.map((u) => ({ name: u.name, status: u.status, reason: u.reason })),
  };
}
