/**
 * Water systems as the unit of acquisition. EPA's community water system service areas (44,615 systems, 2025) say which
 * utility serves each place, including the many that publish nothing. For each system Ractify counts the real water
 * main records its catalog layers hold inside the service area, and searches for the missing ones by the utility's
 * own name.
 *
 * A service area is never a pipe: it is used to decide where to look and to tell "this utility serves here but its
 * pipes are not published" apart from "nothing known". Nothing here draws, copies or invents a main.
 */
import { networkFloor } from './usCoverage.js';

export const EPA_WATER_SYSTEMS = 'https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/Water_System_Boundaries/FeatureServer/0';
export const EPA_WATER_SYSTEMS_SOURCE = 'US EPA community water system service areas (2025)';

/**
 * Status of one system's mains:
 *   mapped   records of mains inside the service area at the network standard (1 per 250 residents served, at least 10)
 *   partial  some main records, fewer than that
 *   missing  service area known, no main record found: the utility's pipes are not published where Ractify can read them
 */
export type SystemStatus = 'mapped' | 'partial' | 'missing';
export const statusOf = (mains: number, pop: number): SystemStatus => (mains <= 0 ? 'missing' : mains >= networkFloor(pop) ? 'mapped' : 'partial');

/** One system in the generated report: PWSID, name, state, people served, box, main records found, layers holding them, modeled area. */
export type SystemRow = [id: string, name: string, st: string, pop: number, bbox: [number, number, number, number], mains: number, layers: number, modeled: 0 | 1];

/** Words in a system's name that say only what it is, not who: left out of its search. */
const GENERIC = /\b(water|works|system|systems|supply|utilities|utility|department|dept|dpw|public|municipal|authority|corporation|corp|company|co|inc|llc|district|dist|board|commission|services?|of|the|and|pws|wsc|sud|mud|pud|cwd|wtr)\b/gi;

/** The utility's own name: "CITY OF HOUSTON" → "Houston", "AQUA TEXAS INC" → "Aqua Texas". */
export function searchName(name: string): string {
  const core = name.replace(/\b(city|town|village|borough|township|county)\s+of\b/gi, ' ').replace(/\([^)]*\)/g, ' ').replace(/[^A-Za-z0-9' -]/g, ' ').replace(GENERIC, ' ').replace(/\s+/g, ' ').trim();
  return core.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** Water mains and their structures only: the services a water utility publishes. */
export const WATER_TERMS = '(water OR "water main" OR "water mains" OR "water line" OR "water lines" OR hydrant OR hydrants OR "water valve" OR "water distribution" OR "potable")';

/** ArcGIS Online question for one system, or null when its name is nothing but generic words. */
export function systemQuery(name: string, state: string | undefined, abbr: string): string | null {
  const n = searchName(name);
  // Tribal systems (EPA region instead of a state) and names of only generic words are not searched by name.
  if (n.length < 3 || !state) return null;
  return `("${n.replace(/"/g, '')}") AND ("${state}" OR ${abbr}) AND ${WATER_TERMS}`;
}

/** "TX" stays; tribal systems filed by EPA region ("R6") read "Tribal, EPA region 6". */
export const areaLabel = (st: string) => (/^R\d+$/.test(st) ? `Tribal, EPA region ${st.slice(1)}` : st);

/** Totals per state for the operations center. */
export function stateTotals(rows: SystemRow[]) {
  const by = new Map<string, { st: string; systems: number; pop: number; mapped: number; partial: number; missing: number; mappedPop: number; missingPop: number }>();
  for (const r of rows) {
    const t = by.get(r[2]) ?? by.set(r[2], { st: r[2], systems: 0, pop: 0, mapped: 0, partial: 0, missing: 0, mappedPop: 0, missingPop: 0 }).get(r[2])!;
    const s = statusOf(r[5], r[3]);
    t.systems++; t.pop += r[3]; t[s]++;
    if (s === 'mapped') t.mappedPop += r[3]; if (s === 'missing') t.missingPop += r[3];
  }
  return [...by.values()].sort((a, b) => a.st.localeCompare(b.st));
}
