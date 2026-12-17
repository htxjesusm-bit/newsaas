/**
 * Coverage report: public records found per state, county and city (counts asked from each publisher inside the Census
 * boundary). A zero means no public record was found, never that nothing is buried there. How much of a network a
 * publisher has mapped is not stated anywhere, so no "percent complete" is claimed.
 */
import { US_STATES } from './engine/states.js';

export const COVERAGE_KINDS = ['Water mains', 'Water services and structures', 'Sewer mains', 'Sewer laterals and structures', 'Storm mains', 'Storm drains and structures'] as const;
/** GEOID, name, population 2020, then, where anything was found: largest layer per kind, layers, depth fields, newest edit, publishers. */
export type AreaRow = [string, string, number, number[]?, number?, (0 | 1)?, (string | 0)?, number[]?];

/** Index in COVERAGE_KINDS, or -1 for other utilities. House connections and culverts are not mains. */
export function kindOf(layer: string, noun: string, line: boolean): number {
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
export const levelOf = (n: number[] | undefined, residents: number): Level => { const f = networkFloor(residents); return !n ? 'none' : n[0] >= f && n[2] >= f && n[4] >= f ? 'all' : n.some((x) => x >= 10) ? 'some' : 'none'; };
const missing = (n: number[] | undefined, residents: number) => COVERAGE_KINDS.filter((_, i) => (n?.[i] ?? 0) < networkFloor(residents));
export const FIPS: Record<string, string> = { '01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', '10': 'DE', '11': 'DC', '12': 'FL', '13': 'GA', '15': 'HI', '16': 'ID', '17': 'IL', '18': 'IN', '19': 'IA', '20': 'KS', '21': 'KY', '22': 'LA', '23': 'ME', '24': 'MD', '25': 'MA', '26': 'MI', '27': 'MN', '28': 'MS', '29': 'MO', '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH', '34': 'NJ', '35': 'NM', '36': 'NY', '37': 'NC', '38': 'ND', '39': 'OH', '40': 'OK', '41': 'OR', '42': 'PA', '44': 'RI', '45': 'SC', '46': 'SD', '47': 'TN', '48': 'TX', '49': 'UT', '50': 'VT', '51': 'VA', '53': 'WA', '54': 'WV', '55': 'WI', '56': 'WY', '72': 'PR' };

const brief = (rows: AreaRow[]) => {
  const at = (l: Level) => rows.filter((r) => levelOf(r[3], r[2]) === l);
  const pop = (r: AreaRow[]) => r.reduce((s, x) => s + x[2], 0);
  const share = (r: AreaRow[]) => (pop(rows) ? Math.round((100 * pop(r)) / pop(rows)) : 0);
  return { total: rows.length, all: at('all').length, some: at('some').length, none: at('none').length, allPop: share(at('all')), nonePop: share(at('none')), depth: rows.filter((r) => r[5]).length };
};

/** Nation by state, or one state by county and city. */
export async function coverageReport(state?: string) {
  const { COUNTIES, PLACES, COUNTED_ON, COVER_TEXT } = await import('./usCoverage.data.js');
  const fips = Object.entries(FIPS).find(([, a]) => a === state)?.[0];
  const line = (r: AreaRow) => ({ id: r[0], name: r[1], population: r[2], level: levelOf(r[3], r[2]), records: r[3] ?? COVERAGE_KINDS.map(() => 0), missing: missing(r[3], r[2]), layers: r[4] ?? 0, depth: !!r[5], lastEdit: r[6] || null, sources: (r[7] ?? []).map((i) => COVER_TEXT[i]) });
  const biggest = (a: AreaRow, b: AreaRow) => b[2] - a[2];
  if (fips) return { countedOn: COUNTED_ON, kinds: COVERAGE_KINDS, state, counties: COUNTIES.filter((r) => r[0].startsWith(fips)).sort(biggest).map(line), places: PLACES.filter((r) => r[0].startsWith(fips)).sort(biggest).map(line) };
  const name = new Map(US_STATES.map((s) => [s.abbr, s.name]));
  return { countedOn: COUNTED_ON, kinds: COVERAGE_KINDS, nation: { counties: brief(COUNTIES), places: brief(PLACES) },
    states: Object.entries(FIPS).map(([f, abbr]) => { const c = COUNTIES.filter((r) => r[0].startsWith(f)); return { state: abbr, name: name.get(abbr) ?? abbr, counties: brief(c), places: brief(PLACES.filter((r) => r[0].startsWith(f))), missing: COVERAGE_KINDS.filter((_, i) => !c.some((r) => (r[3]?.[i] ?? 0) >= networkFloor(r[2]))) }; }).sort((a, b) => b.places.nonePop - a.places.nonePop) };
}
