import type { BBox } from './reference';
import type { GisFeature } from './types';

/**
 * What is known about water mains and storm drains in the area on screen, kept in plain states:
 *   mapped     actual pipe records are loaded here (water mains, storm pipes or their structures)
 *   failed     a source that covers this view did not load, waits for a closer zoom or is turned off: nothing is
 *              claimed about what is published until it has answered
 *   territory  EPA confirms a water utility serves here, every source answered, and none holds a main in this view
 *   unknown    nothing on record: missing data, never proof that nothing is buried
 *   loading    records are still arriving
 * A service area is used only to name who serves the place; it is never a pipe and is never drawn as one.
 */
export type AreaState = 'mapped' | 'failed' | 'territory' | 'unknown' | 'loading';
/** `search`: what the nationwide water system audit found for this utility, and when it looked. */
export interface WaterSystemHere { name: string; id?: string; search?: { on: string; mains: number; layers: number } }
/** A source layer covering the view, as the loader reports it. */
export interface SourceHere { layer: string; state: string; title: string; line: boolean }
type Why = 'error' | 'zoom' | 'off';
export interface AreaStatus {
  water: { state: AreaState; mains: number; supply: number; services: number; structures: number; systems: WaterSystemHere[] | null; checked: number; why?: Why };
  storm: { state: AreaState; pipes: number; structures: number; checked: number; why?: Why };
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
export function areaStatus(features: GisFeature[], bounds: BBox, systems: WaterSystemHere[] | null, loading: boolean, sources: SourceHere[] = []): AreaStatus {
  let mains = 0, supply = 0, services = 0, wStructures = 0, pipes = 0, sStructures = 0;
  for (const f of features) {
    if ((f.layer !== 'water' && f.layer !== 'storm') || f.geometry.kind === 'polygon' || !touches(f, bounds)) continue;
    const noun = nounOf(f);
    if (/reclaimed|non-potable/i.test(noun)) continue;
    const line = f.geometry.kind === 'line';
    if (f.layer === 'water') { if (!line) wStructures++; else if (SUPPLY.test(noun)) supply++; else if (SERVICE.test(noun)) services++; else mains++; }
    else if (line) pipes++; else sStructures++;
  }
  const answered = (layer: string) => sources.filter((s) => s.layer === layer && s.state === 'ok').length;
  const wWhy = mains ? undefined : whyOf(sources, 'water'), sWhy = pipes + sStructures ? undefined : whyOf(sources, 'storm');
  const water: AreaState = mains > 0 ? 'mapped' : loading ? 'loading' : wWhy ? 'failed' : systems?.length ? 'territory' : 'unknown';
  const storm: AreaState = pipes + sStructures > 0 ? 'mapped' : loading ? 'loading' : sWhy ? 'failed' : 'unknown';
  return {
    water: { state: water, mains, supply, services, structures: wStructures, systems, checked: answered('water'), ...(water === 'failed' ? { why: wWhy } : {}) },
    storm: { state: storm, pipes, structures: sStructures, checked: answered('storm'), ...(storm === 'failed' ? { why: sWhy } : {}) },
  };
}

const n = (x: number) => x.toLocaleString('en-US');
const many = (x: number, one: string, more = `${one}s`) => `${n(x)} ${x === 1 ? one : more}`;
const dateOf = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
const WHY: Record<Why, [chip: string, tip: string]> = {
  error: ['a source did not load', 'A public source that covers this view did not answer, so nothing can be said yet about what it holds. It is asked again as the map moves.'],
  zoom: ['zoom in to load', 'Public sources cover this view; their records load closer in.'],
  off: ['source turned off', 'A public source that covers this view is turned off under Data sources.'],
};

/** The chip's words, and the longer explanation behind it. */
export function areaStatusText(s: AreaStatus): { water: string; waterTip: string; storm: string; stormTip: string } {
  const { water: w, storm: d } = s, named = w.systems?.slice(0, 2) ?? [];
  const sys = named.map((x) => systemName(x.name)).join(' or ');
  const found = [w.structures ? many(w.structures, 'hydrant, valve or fitting', 'hydrants, valves and fittings') : '', w.services ? many(w.services, 'service line') : '', w.supply ? many(w.supply, 'aqueduct or supply pipe') : ''].filter(Boolean).join(', ');
  const search = named.find((x) => x.search)?.search, elsewhere = named.reduce((m, x) => m + (x.search?.mains ?? 0), 0);
  const checked = `Checked: ${many(w.checked, 'public water layer')} here${search ? `, and public map catalogs under the utility's own name (${dateOf(search.on)})` : ''}.`;
  const water = w.state === 'mapped' ? `Water mains: ${n(w.mains)} mapped`
    : w.state === 'loading' ? 'Water mains: loading…'
    : w.state === 'failed' ? `Water mains: ${WHY[w.why!][0]}`
    : w.state === 'unknown' ? 'Water mains: unknown'
    : elsewhere ? 'Water: no mains recorded in this view'
    : w.structures ? `Water: ${many(w.structures, 'structure')} mapped, mains not published` : 'Water: served, pipes not published';
  const waterTip = w.state === 'mapped' ? `${many(w.mains, 'water main record')}${found ? `, ${found}` : ''} in view, from their publishers' own records.${sys ? ` Served by ${sys} (EPA).` : ''}`
    : w.state === 'loading' ? 'Records for this area are still loading.'
    : w.state === 'failed' ? WHY[w.why!][1]
    : w.state === 'territory' ? `EPA's service areas show ${sys} serving this spot. ${elsewhere ? `Its area holds ${many(elsewhere, 'main record')} elsewhere, but none in this view: these streets may be missing from its published map.` : 'None of its water main records were found in any public source Ractify can read. The pipes exist; their locations are not published.'}${found ? ` In view: ${found}.` : ''} ${checked} Ractify keeps searching for this utility's records.`
    : w.systems ? 'No water main record found, and this spot lies outside every community water system on EPA\'s map (buildings may use wells). Unknown, not empty.' : 'No water main record found here. Unknown, not empty.';
  const storm = d.state === 'mapped' ? `Storm drains: ${many(d.pipes, 'pipe')}, ${many(d.structures, 'structure')}` : d.state === 'loading' ? 'Storm drains: loading…' : d.state === 'failed' ? `Storm drains: ${WHY[d.why!][0]}` : 'Storm drains: unknown';
  const stormTip = d.state === 'mapped' ? 'Storm pipes, culverts, inlets, catch basins, manholes and outfalls in view, from their publishers\' own records.'
    : d.state === 'loading' ? 'Records for this area are still loading.'
    : d.state === 'failed' ? WHY[d.why!][1]
    : `No storm drainage record found here. Unknown, not empty: many cities and road agencies do not publish their drainage. Checked: ${many(d.checked, 'public storm layer')} here.`;
  return { water, waterTip, storm, stormTip };
}
