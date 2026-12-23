/**
 * Coverage report: public records found per state, county and city (counts asked from each publisher inside the Census
 * boundary). A zero means no public record was found, never that nothing is buried there. How much of a network a
 * publisher has mapped is not stated anywhere, so no "percent complete" is claimed.
 */
import { US_STATES } from './engine/states.js';

export const COVERAGE_KINDS = ['Water mains', 'Water services and structures', 'Sewer mains', 'Sewer laterals and structures', 'Storm mains', 'Storm drains and structures', 'Electric lines', 'Gas mains', 'Fiber optic', 'Telecommunications', 'Conduits and duct banks', 'Utility poles and street lights', 'Handholes', 'Vaults', 'Cabinets', 'Splice closures'] as const;
/** The first six decide an area's level; the others are reported beside them and never make up for missing water or sewer. */
const LEVEL_KINDS = 6;
/** GEOID, name, population 2020, then, where anything was found: largest layer per kind, layers, depth fields, newest edit, publishers. */
export type AreaRow = [string, string, number, number[]?, number?, (0 | 1)?, (string | 0)?, number[]?];

/** Index in COVERAGE_KINDS, or -1 for other utilities. House connections and culverts are not mains. */
export function kindOf(layer: string, noun: string, line: boolean): number {
  if (layer === 'utility' || /^septic /i.test(noun)) return -1; // a private system is not a public sewer
  if (/conduit|duct ?bank/i.test(noun) || layer === 'conduit' || layer === 'duct_bank') return line ? 10 : -1;
  // Street-level networks only: transmission lines and interstate pipelines pass through a town without serving it.
  if (layer === 'electric' || layer === 'gas') return !line || /transmission|interstate|pipeline/i.test(noun) ? -1 : layer === 'electric' ? 6 : 7;
  if (['telecom', 'fiber_route', 'aerial'].includes(layer)) return !line ? -1 : /fiber|fibre/i.test(noun) || layer === 'fiber_route' ? 8 : 9;
  const asset = ['pole', 'handhole', 'vault', 'cabinet', 'splice_closure'].indexOf(layer);
  if (asset >= 0) return 11 + asset;
  const i = ['water', 'sewer', 'storm'].indexOf(layer);
  return i < 0 || /reclaimed|non-potable/i.test(noun) ? -1 : i * 2 + (line && !/valve|hydrant|meter|structure|lateral|service|culvert/i.test(noun) ? 0 : 1);
}

export type Level = 'all' | 'some' | 'none';
/**
 * Fewer records than this are strays, such as a neighbor's pipe crossing the city limit, not the area's own network.
 * Cities with a mapped network have about one pipe record for every 15 to 30 residents; this asks for a tenth of that.
 */
export const networkFloor = (residents: number) => Math.max(10, residents / 250);
/** all: water, sewer and storm lines were found as networks; some: any other record; none: no public record was found. */
export const levelOf = (n: number[] | undefined, residents: number): Level => { const f = networkFloor(residents); return !n ? 'none' : n[0] >= f && n[2] >= f && n[4] >= f ? 'all' : n.slice(0, LEVEL_KINDS).some((x) => x >= 10) ? 'some' : 'none'; };
const missing = (n: number[] | undefined, residents: number) => COVERAGE_KINDS.slice(0, LEVEL_KINDS).filter((_, i) => (n?.[i] ?? 0) < networkFloor(residents));
export const FIPS: Record<string, string> = { '01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', '10': 'DE', '11': 'DC', '12': 'FL', '13': 'GA', '15': 'HI', '16': 'ID', '17': 'IL', '18': 'IN', '19': 'IA', '20': 'KS', '21': 'KY', '22': 'LA', '23': 'ME', '24': 'MD', '25': 'MA', '26': 'MI', '27': 'MN', '28': 'MS', '29': 'MO', '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH', '34': 'NJ', '35': 'NM', '36': 'NY', '37': 'NC', '38': 'ND', '39': 'OH', '40': 'OK', '41': 'OR', '42': 'PA', '44': 'RI', '45': 'SC', '46': 'SD', '47': 'TN', '48': 'TX', '49': 'UT', '50': 'VT', '51': 'VA', '53': 'WA', '54': 'WV', '55': 'WI', '56': 'WY', '72': 'PR' };

/** Areas by level and places by kind, so one audit can be compared with the next. */
export const snapshot = (counties: AreaRow[], places: AreaRow[], kinds = COVERAGE_KINDS.length) => {
  const by = (r: AreaRow[]) => (['all', 'some', 'none'] as const).map((l) => r.filter((x) => levelOf(x[3], x[2]) === l).length);
  return { places: by(places), counties: by(counties), kinds: COVERAGE_KINDS.slice(0, kinds).map((_, i) => places.filter((r) => (r[3]?.[i] ?? 0) >= networkFloor(r[2])).length) };
};
const brief = (rows: AreaRow[]) => {
  const at = (l: Level) => rows.filter((r) => levelOf(r[3], r[2]) === l);
  const pop = (r: AreaRow[]) => r.reduce((s, x) => s + x[2], 0);
  const share = (r: AreaRow[]) => (pop(rows) ? Math.round((100 * pop(r)) / pop(rows)) : 0);
  return { total: rows.length, all: at('all').length, some: at('some').length, none: at('none').length, allPop: share(at('all')), nonePop: share(at('none')), depth: rows.filter((r) => r[5]).length };
};

/** Houston, Texas: the benchmark the owner chose. Its public records are water, sewer and storm networks; electric, gas,
 * fiber and telecom companies there publish no lines, so those kinds are not part of the standard. */
export const BENCHMARK_ID = '4835000';
/** Underground lines that the 3D view draws as pipes. Electric and telecom lines are drawn in 3D only where the
 * record says underground, which a count cannot tell, so they make an area "2D only" here. */
const IN_3D = [0, 2, 4, 7, 8, 10];
/**
 * How close an area comes to Houston, kind by kind, in records per resident: 1 means as dense as Houston or denser.
 * Only kinds Houston has as networks count, each weighted the same. Null for places without residents.
 */
export function vsBenchmark(n: number[] | undefined, residents: number, bench: AreaRow): number | null {
  const hp = bench[2], hn = bench[3] ?? [];
  const kinds = hn.flatMap((v, i) => (v >= networkFloor(hp) ? [i] : []));
  if (!residents || !kinds.length) return null;
  return kinds.reduce((s, i) => s + Math.min(1, ((n?.[i] ?? 0) / residents) / (hn[i] / hp)), 0) / kinds.length;
}
export const rendersIn = (n: number[] | undefined) => ({ in2d: !!n?.some((x) => x > 0), in3d: IN_3D.some((i) => (n?.[i] ?? 0) > 0) });

/** Nation by state, or one state by county and city. */
export async function coverageReport(state?: string) {
  const { COUNTIES, PLACES, COUNTED_ON, COVER_TEXT, BEFORE } = await import('./usCoverage.data.js');
  const fips = Object.entries(FIPS).find(([, a]) => a === state)?.[0];
  const bench = PLACES.find((r) => r[0] === BENCHMARK_ID)!;
  const score = (rows: AreaRow[]) => { const p = rows.filter((r) => r[2] > 0), pop = p.reduce((s, r) => s + r[2], 0); return pop ? p.reduce((s, r) => s + r[2] * (vsBenchmark(r[3], r[2], bench) ?? 0), 0) / pop : 0; };
  const line = (r: AreaRow) => ({ vsHouston: vsBenchmark(r[3], r[2], bench), ...rendersIn(r[3]), id: r[0], name: r[1], population: r[2], level: levelOf(r[3], r[2]), records: COVERAGE_KINDS.map((_, i) => r[3]?.[i] ?? 0), missing: missing(r[3], r[2]), layers: r[4] ?? 0, depth: !!r[5], lastEdit: r[6] || null, sources: (r[7] ?? []).map((i) => COVER_TEXT[i]) });
  const biggest = (a: AreaRow, b: AreaRow) => b[2] - a[2];
  const benchmark = { name: 'Houston, Texas', population: bench[2], records: COVERAGE_KINDS.map((_, i) => bench[3]?.[i] ?? 0), standard: COVERAGE_KINDS.filter((_, i) => (bench[3]?.[i] ?? 0) >= networkFloor(bench[2])) };
  if (fips) return { countedOn: COUNTED_ON, kinds: COVERAGE_KINDS, benchmark, state, counties: COUNTIES.filter((r) => r[0].startsWith(fips)).sort(biggest).map(line), places: PLACES.filter((r) => r[0].startsWith(fips)).sort(biggest).map(line) };
  const name = new Map(US_STATES.map((s) => [s.abbr, s.name]));
  // Houston beside the country: the 50 largest places, and every place of 25,000+ residents under half of Houston's standard.
  const withState = (r: AreaRow) => ({ ...line(r), state: FIPS[r[0].slice(0, 2)] ?? '' });
  const bigPlaces = PLACES.filter((r) => r[2] >= 25_000).sort(biggest);
  const below = bigPlaces.filter((r) => r[0] !== BENCHMARK_ID && (vsBenchmark(r[3], r[2], bench) ?? 0) < 0.5);
  const comparison = { houston: withState(bench), largest: bigPlaces.slice(0, 50).map(withState), // [name, state, residents, share of Houston's standard, layers, kinds with no record among Houston's standard]
    below: below.map((r) => [r[1], FIPS[r[0].slice(0, 2)] ?? '', r[2], Math.floor((vsBenchmark(r[3], r[2], bench) ?? 0) * 100) / 100, r[4] ?? 0, missing(r[3], r[2]).length] as const), checked: bigPlaces.length - 1 };
  return { countedOn: COUNTED_ON, kinds: COVERAGE_KINDS, benchmark, comparison, vsHouston: score(PLACES), before: BEFORE, now: snapshot(COUNTIES, PLACES), nation: { counties: brief(COUNTIES), places: brief(PLACES) },
    states: Object.entries(FIPS).map(([f, abbr]) => { const c = COUNTIES.filter((r) => r[0].startsWith(f)); const p = PLACES.filter((r) => r[0].startsWith(f)); return { state: abbr, name: name.get(abbr) ?? abbr, vsHouston: score(p), records: COVERAGE_KINDS.map((_, i) => c.reduce((s, r) => s + (r[3]?.[i] ?? 0), 0)), in3d: c.filter((r) => rendersIn(r[3]).in3d).length, counties: brief(c), places: brief(PLACES.filter((r) => r[0].startsWith(f))), missing: COVERAGE_KINDS.filter((_, i) => !c.some((r) => (r[3]?.[i] ?? 0) >= networkFloor(r[2]))) }; }).sort((a, b) => b.places.nonePop - a.places.nonePop) };
}
