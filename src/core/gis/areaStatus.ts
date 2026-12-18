import type { BBox } from './reference';
import type { GisFeature } from './types';

/**
 * What is known about water mains and storm drains in the area on screen, kept in four plain states:
 *   mapped     actual pipe records are loaded here (water mains, storm pipes or their structures)
 *   territory  EPA confirms a water utility serves here, but none of its main records were found
 *   unknown    nothing on record: missing data, never proof that nothing is buried
 *   loading    records are still arriving
 * A service area is used only to name who serves the place; it is never a pipe and is never drawn as one.
 */
export type AreaState = 'mapped' | 'territory' | 'unknown' | 'loading';
export interface WaterSystemHere { name: string; id?: string }
export interface AreaStatus {
  water: { state: AreaState; mains: number; services: number; structures: number; systems: WaterSystemHere[] | null };
  storm: { state: AreaState; pipes: number; structures: number };
}

const KEEP_UPPER = /^(MUD|WSC|SUD|PUD|FWSD|WCID|MWD|CWD|PWS|PWSD|USA|US|LLC|II|III|IV|HOA|RV|USAF|NAS|WD|UD|SD|WA|SA)$/;
/** EPA's names are written in capitals: "GILBERT, TOWN OF" → "Town of Gilbert", "CINCO MUD 12" → "Cinco MUD 12". */
export function systemName(name: string): string {
  const flipped = name.trim().replace(/^(.+?),\s*(CITY|TOWN|VILLAGE|BOROUGH|TOWNSHIP|COUNTY) OF$/i, '$2 of $1');
  if (name !== name.toUpperCase()) return flipped;
  return flipped.split(/(\s+|-|\/)/).map((w) => (KEEP_UPPER.test(w) ? w : /^(OF|AND|THE)$/.test(w) ? w.toLowerCase() : w.charAt(0) + w.slice(1).toLowerCase())).join('').replace(/^of\b/, 'Of');
}

const SERVICE = /\b(service|lateral|meter|connection|lead)\b/i;
const touches = (f: GisFeature, b: BBox) => {
  const pts = f.geometry.kind === 'point' ? [f.geometry.at] : f.geometry.kind === 'line' ? f.geometry.path : f.geometry.ring;
  return pts.some(([lat, lng]) => lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3]);
};
const nounOf = (f: GisFeature) => `${f.reference?.noun ?? ''} ${f.name}`;

/**
 * @param systems water systems whose EPA service area holds the view's centre: null when not known yet, [] when none.
 * @param loading records for this view are still loading.
 */
export function areaStatus(features: GisFeature[], bounds: BBox, systems: WaterSystemHere[] | null, loading: boolean): AreaStatus {
  let mains = 0, services = 0, wStructures = 0, pipes = 0, sStructures = 0;
  for (const f of features) {
    if ((f.layer !== 'water' && f.layer !== 'storm') || f.geometry.kind === 'polygon' || !touches(f, bounds)) continue;
    if (/reclaimed|non-potable|irrigation/i.test(nounOf(f))) continue;
    const line = f.geometry.kind === 'line';
    if (f.layer === 'water') { if (!line) wStructures++; else if (SERVICE.test(nounOf(f))) services++; else mains++; }
    else if (line) pipes++; else sStructures++;
  }
  const water: AreaState = mains > 0 ? 'mapped' : loading ? 'loading' : systems?.length ? 'territory' : 'unknown';
  const storm: AreaState = pipes + sStructures > 0 ? 'mapped' : loading ? 'loading' : 'unknown';
  return { water: { state: water, mains, services, structures: wStructures, systems }, storm: { state: storm, pipes, structures: sStructures } };
}

/** The chip's words, and the longer explanation behind it. */
export function areaStatusText(s: AreaStatus): { water: string; waterTip: string; storm: string; stormTip: string } {
  const n = (x: number) => x.toLocaleString('en-US');
  const sys = s.water.systems?.slice(0, 2).map((x) => systemName(x.name)).join(' or ');
  const water = s.water.state === 'mapped' ? `Water mains: ${n(s.water.mains)} mapped`
    : s.water.state === 'loading' ? 'Water mains: loading…'
    : s.water.state === 'territory' ? 'Water: served, pipes not published' : 'Water mains: unknown';
  const waterTip = s.water.state === 'mapped' ? `${n(s.water.mains)} water main records${s.water.services ? `, ${n(s.water.services)} service lines` : ''}${s.water.structures ? `, ${n(s.water.structures)} hydrants, valves and fittings` : ''} in view, from their publishers' own records.${sys ? ` Served by ${sys} (EPA).` : ''}`
    : s.water.state === 'territory' ? `EPA's service areas show ${sys} serving this spot, but none of its water main records were found in any public source Ractify can read. The pipes exist; their locations are not published. Ractify keeps searching for this utility's records.`
    : s.water.state === 'loading' ? 'Records for this area are still loading.'
    : s.water.systems ? 'No water main record found, and this spot lies outside every community water system on EPA\'s map (buildings may use wells). Unknown, not empty.' : 'No water main record found here. Unknown, not empty.';
  const storm = s.storm.state === 'mapped' ? `Storm drains: ${n(s.storm.pipes)} pipes, ${n(s.storm.structures)} structures` : s.storm.state === 'loading' ? 'Storm drains: loading…' : 'Storm drains: unknown';
  const stormTip = s.storm.state === 'mapped' ? 'Storm pipes, culverts, inlets, catch basins, manholes and outfalls in view, from their publishers\' own records.'
    : s.storm.state === 'loading' ? 'Records for this area are still loading.'
    : 'No storm drainage record found here. Unknown, not empty: many cities and road agencies do not publish their drainage.';
  return { water, waterTip, storm, stormTip };
}
