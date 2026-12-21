import { waterPoint } from './waterPoints';
import type { BBox } from './reference';
import { closestPair } from './nearest';
import type { GisFeature, LatLng } from './types';

/**
 * What is known about water mains and storm drains in the area on screen, kept in plain states:
 *   mapped     actual pipe records are loaded here (water mains, storm pipes or their structures)
 *   nearby     none in view, but the same utility is on record just outside it: the view is small, not the record
 *   failed     a source that covers this view did not load, waits for a closer zoom or is turned off: nothing is
 *              claimed about what is published until it has answered
 *   territory  EPA confirms a water utility serves here, every source answered, and none holds a main in this view
 *   unknown    nothing on record: missing data, never proof that nothing is buried
 *   loading    records are still arriving
 * A service area is used only to name who serves the place; it is never a pipe and is never drawn as one.
 */
export type AreaState = 'mapped' | 'nearby' | 'failed' | 'territory' | 'unknown' | 'loading';
/** `search`: what the nationwide water system audit found for this utility, and when it looked. */
export interface WaterSystemHere { name: string; id?: string; search?: { on: string; mains: number; layers: number } }
/** A source layer covering the view, as the loader reports it. */
export interface SourceHere { layer: string; state: string; title: string; line: boolean }
type Why = 'error' | 'zoom' | 'off';
export interface AreaStatus {
  water: { state: AreaState; mains: number; supply: number; services: number; wells: number; inventory: number; structures: number; systems: WaterSystemHere[] | null; checked: number; nearestM?: number; why?: Why };
  storm: { state: AreaState; pipes: number; structures: number; checked: number; nearestM?: number; why?: Why };
}

const KEEP_UPPER = /^(MUD|WSC|SUD|PUD|FWSD|WCID|MWD|CWD|PWS|PWSD|USA|US|LLC|II|III|IV|HOA|RV|USAF|NAS|WD|UD|SD|WA|SA)$/;
/** EPA's names are written in capitals: "GILBERT, TOWN OF" → "Town of Gilbert", "CINCO MUD 12" → "Cinco MUD 12". */
export function systemName(name: string): string {
  const flipped = name.trim().replace(/^(.+?),\s*(CITY|TOWN|VILLAGE|BOROUGH|TOWNSHIP|COUNTY) OF$/i, '$2 of $1');
  if (name !== name.toUpperCase()) return flipped;
  return flipped.split(/(\s+|-|\/)/).map((w) => (KEEP_UPPER.test(w) ? w : /^(OF|AND|THE)$/.test(w) ? w.toLowerCase() : w.charAt(0) + w.slice(1).toLowerCase())).join('').replace(/^of\b/, 'Of');
}

const SERVICE = /\b(service|lateral|meter|connection|lead)\b/i;
/** Aqueducts and irrigation supply: real water pipes, but not the mains that serve the street. */
const SUPPLY = /aqueduct|supply pipe|irrigation|livestock|penstock/i;
/** Whether a straight piece of line meets the box, even with both its ends outside (Liang-Barsky). */
function crosses([ay, ax]: [number, number], [by, bx]: [number, number], [w, s, e, n]: BBox): boolean {
  let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay;
  for (const [p, q] of [[-dx, ax - w], [dx, e - ax], [-dy, ay - s], [dy, n - ay]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}
const touches = (f: GisFeature, b: BBox) => {
  if (f.geometry.kind === 'line') { const p = f.geometry.path; return p.some((x, i) => i > 0 && crosses(p[i - 1], x, b)); }
  const pts = f.geometry.kind === 'point' ? [f.geometry.at] : f.geometry.ring;
  return pts.some(([lat, lng]) => lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3]);
};
const nounOf = (f: GisFeature) => `${f.reference?.noun ?? ''} ${f.name}`;
/** Why a line layer of this utility has not shown its records: a failure counts before a closer zoom, and that before a switch. */
const whyOf = (sources: SourceHere[], layer: string): Why | undefined => (['error', 'zoom', 'off'] as const).find((w) => sources.some((s) => s.layer === layer && s.line && s.state === w && !SERVICE.test(s.title)));

/**
 * @param systems water systems whose EPA service area holds the view's centre: null when not known yet, [] when none.
 * @param loading records for this view are still loading.
 * @param sources every layer that could hold records here and how its loading went.
 */
/** Records farther than this from the middle of the view say nothing about it (a mile). */
const NEAR_M = 1609;

export function areaStatus(features: GisFeature[], bounds: BBox, systems: WaterSystemHere[] | null, loading: boolean, sources: SourceHere[] = []): AreaStatus {
  const centre: LatLng = [(bounds[1] + bounds[3]) / 2, (bounds[0] + bounds[2]) / 2];
  const near: Record<'water' | 'storm', GisFeature[]> = { water: [], storm: [] };
  let mains = 0, supply = 0, services = 0, wells = 0, inventory = 0, wStructures = 0, pipes = 0, sStructures = 0;
  for (const f of features) {
    if ((f.layer !== 'water' && f.layer !== 'storm') || f.geometry.kind === 'polygon') continue;
    const noun = nounOf(f);
    if (/reclaimed|non-potable/i.test(noun)) continue;
    const line = f.geometry.kind === 'line';
    if (!touches(f, bounds)) { if (line && !(f.layer === 'water' && (SUPPLY.test(noun) || SERVICE.test(noun)))) near[f.layer].push(f); continue; }
    if (f.layer === 'water') {
      const kind = waterPoint(f);
      if (kind === 'well') wells++;
      else if (kind === 'inventory') inventory++;
      else if (!line) wStructures++;
      else if (SUPPLY.test(noun)) supply++;
      else if (SERVICE.test(noun)) services++;
      else mains++;
    }
    else if (line) pipes++; else sStructures++;
  }
  const nearest = (fs: GisFeature[]) => { const m = Math.min(...fs.map((f) => (f.geometry.kind === 'line' ? closestPair([centre], f.geometry.path).distanceM : Infinity))); return m <= NEAR_M ? m : undefined; };
  const wNear = mains ? undefined : nearest(near.water), sNear = pipes + sStructures ? undefined : nearest(near.storm);
  const answered = (layer: string) => sources.filter((s) => s.layer === layer && s.state === 'ok').length;
  const wWhy = mains ? undefined : whyOf(sources, 'water'), sWhy = pipes + sStructures ? undefined : whyOf(sources, 'storm');
  const water: AreaState = mains > 0 ? 'mapped' : loading ? 'loading' : wWhy ? 'failed' : wNear !== undefined ? 'nearby' : systems?.length ? 'territory' : 'unknown';
  const storm: AreaState = pipes + sStructures > 0 ? 'mapped' : loading ? 'loading' : sWhy ? 'failed' : sNear !== undefined ? 'nearby' : 'unknown';
  return {
    water: { state: water, mains, supply, services, wells, inventory, structures: wStructures, systems, checked: answered('water'), ...(water === 'failed' ? { why: wWhy } : {}), ...(water === 'nearby' ? { nearestM: wNear } : {}) },
    storm: { state: storm, pipes, structures: sStructures, checked: answered('storm'), ...(storm === 'failed' ? { why: sWhy } : {}), ...(storm === 'nearby' ? { nearestM: sNear } : {}) },
  };
}

const n = (x: number) => x.toLocaleString('en-US');
const many = (x: number, one: string, more = `${one}s`) => `${n(x)} ${x === 1 ? one : more}`;
const dateOf = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
const WHY: Record<Why, [chip: string, tip: string]> = {
  error: ['a source did not load', 'A public source that covers this view did not answer, so nothing can be said yet about what it holds. It is being asked again.'],
  zoom: ['zoom in to load', 'Public sources cover this view; their records load closer in.'],
  off: ['source turned off', 'A public source that covers this view is turned off under Data sources.'],
};

/** The chip's words, and the longer explanation behind it. */
const feet = (m: number) => { const ft = m * 3.28084; return ft < 1000 ? `${n(Math.max(10, Math.round(ft / 10) * 10))} ft` : `${(ft / 5280).toFixed(1)} mi`; };
/** A utility whose service territory holds the spot: named so people know whom to ask, never drawn as a pipe. */
export interface ServedBy { kind: 'sewer' | 'electric' | 'gas'; name: string }
const servedText = (served: ServedBy[]) => { const s = served.slice(0, 4).map((x) => `${systemName(x.name).replace(/\bwwtp\b/i, 'WWTP')} (${x.kind})`); return s.length ? ` Also serving this spot: ${s.join(', ')}.` : ''; };
const ASK = 'Contact the utility for its records, and call 811 before digging.';
export function areaStatusText(s: AreaStatus, served: ServedBy[] = []): { water: string; waterTip: string; storm: string; stormTip: string } {
  const { water: w, storm: d } = s, named = w.systems?.slice(0, 2) ?? [];
  const sys = named.map((x) => systemName(x.name)).join(' or ');
  const found = [w.structures ? many(w.structures, 'hydrant, valve or fitting', 'hydrants, valves and fittings') : '', w.services ? many(w.services, 'service line') : '', w.supply ? many(w.supply, 'aqueduct or supply pipe') : ''].filter(Boolean).join(', ');
  const search = named.find((x) => x.search)?.search, elsewhere = named.reduce((m, x) => m + (x.search?.mains ?? 0), 0);
  const checked = `Checked: ${many(w.checked, 'public water layer')} here${search ? `, and public map catalogs under the utility's own name (${dateOf(search.on)})` : ''}.`;
  const sites = [w.wells ? many(w.wells, 'well record') : '', w.inventory ? many(w.inventory, 'service inventory point') : ''].filter(Boolean).join(', ');
  const water = w.state === 'mapped' ? `Water mains: ${n(w.mains)} mapped`
    : w.state === 'loading' ? 'Water mains: loading…'
    : w.state === 'failed' ? `Water mains: ${WHY[w.why!][0]}`
    : w.state === 'nearby' ? `Water mains: none recorded in view, nearest ${feet(w.nearestM!)} away`
    : sites ? `Water: ${sites}, no main record in view`
    : w.state === 'unknown' ? w.systems ? 'Water: no community system here, may use wells' : 'Water mains: locations not available here'
    : elsewhere ? 'Water mains: none recorded in this view'
    : w.structures ? `Water: ${many(w.structures, 'structure')} mapped, main records not available` : `Water mains: records not available from ${systemName(named[0].name)}`;
  const waterTip = w.state === 'mapped' ? `${many(w.mains, 'water main record')}${found ? `, ${found}` : ''} in view, from their publishers' own records.${sys ? ` Served by ${sys} (EPA).` : ''}`
    : w.state === 'loading' ? 'Records for this area are still loading.'
    : w.state === 'failed' ? WHY[w.why!][1]
    : w.state === 'nearby' ? `No water main record crosses this view. The nearest one on record is about ${feet(w.nearestM!)} from its centre. A street without a record here may still have a main.${sys ? ` Served by ${sys} (EPA).` : ''}`
    : w.state === 'territory' ? `EPA's service areas show ${sys} serving this spot. ${elsewhere ? `Its area holds ${many(elsewhere, 'main record')} elsewhere, but none in this view: these streets may be missing from its published map.` : `A service territory does not mean a pipe crosses this spot. There is no public source with main locations in this view. ${ASK}`}${found ? ` In view: ${found}.` : ''} ${checked} Ractify keeps searching for this utility's records.`
    : w.systems ? `No water main record found, and this spot lies outside every community water system on EPA's map (buildings may use wells). This does not mean there are no pipes.${servedText(served)} Call 811 before digging.` : `No water main record found here. This does not mean there are no pipes.${servedText(served)} Call 811 before digging.`;
  const storm = d.state === 'mapped' ? `Storm drains: ${many(d.pipes, 'pipe')}, ${many(d.structures, 'structure')}` : d.state === 'loading' ? 'Storm drains: loading…' : d.state === 'failed' ? `Storm drains: ${WHY[d.why!][0]}` : d.state === 'nearby' ? `Storm drains: none recorded in view, nearest ${feet(d.nearestM!)} away` : 'Storm drains: locations not available here';
  const stormTip = d.state === 'mapped' ? 'Storm pipes, culverts, inlets, catch basins, manholes and outfalls in view, from their publishers\' own records.'
    : d.state === 'loading' ? 'Records for this area are still loading.'
    : d.state === 'failed' ? WHY[d.why!][1]
    : d.state === 'nearby' ? `No storm drainage record lies in this view. The nearest pipe on record is about ${feet(d.nearestM!)} from its centre.`
    : `No storm drainage record found here. This does not mean there are no drains: many cities and road agencies do not publish their drainage. Checked: ${many(d.checked, 'public storm layer')} here. Ask the city, county or road agency, and call 811 before digging.`;
  const siteInfo = sites ? ` Also in view: ${sites}. These points may be approximate. They do not show pipe routes or confirm which building is served.` : '';
  return { water, waterTip: waterTip + siteInfo, storm, stormTip };
}
