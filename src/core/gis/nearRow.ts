import type { NearKind, ReportRow } from './addressReport';
import type { Nearest, ServiceId } from './nearest';
import type { GisFeature, Geometry, LatLng, LayerId } from './types';
import { PIPE_MATERIALS, utilityFacts } from './utilityKind.js';
import { recordedDepthFt } from './vertical.js';
import { far, heading, titled, upper1 } from './words.js';

/** One published record beside an address, described the same way by the server's report and by the map panel. */
export interface NearRecord { kind: NearKind; id: string; layer: LayerId; noun: string; label?: string; details: Record<string, string>; geometry: Geometry; distanceM: number; at: LatLng; provider: string }

export const KIND_LABEL: Record<NearKind, string> = { water: 'Water', sewer: 'Sewer', storm: 'Storm drain', gas: 'Gas and pipelines', electric: 'Electric', telecom: 'Phone, cable and fiber', well: 'Water well', septic: 'Septic system' };
/** National maps are drawn for whole states: a line on them can be hundreds of feet off. */
export const NATIONAL = /^U\.S\. Energy Information Administration|HIFLD/;
/** "Electric line (use not stated)" in a sentence. */
export const plainNoun = (noun: string) => noun.replace(/ \((use|utility) not stated\)$/i, ', use not stated').replace(/ \(.*\)$/, '');
/** Distances are measured from the walls of the building where there is one. */
export const onIt = (m: number) => m < 0.3, spot = (building: boolean) => (building ? 'under or over the building' : 'at this spot');

const oneDecimal = (n: number) => String(Math.round(n * 10) / 10);
/** Size, material, depth and year as the record states them. Placeholders ("Unknown - UNK") say nothing and are left out. */
function stated(n: NearRecord): string[] {
  if (n.kind === 'electric' && n.label) return [n.label];
  if (n.kind === 'well') return n.label ? [n.label.replace(/ · /g, ', ')] : [];
  const facts = utilityFacts(n.details).facts, get = (k: string) => { const v = facts.find((f) => f.key === k)?.value; return v && !/^unk|not (known|available)|^other$/i.test(v) ? v : undefined; };
  const size = get('diameter')?.replace(/(\d)\.0+(?=\D|$)/, '$1').replace(/^(\d+(?:\.\d+)?)\s*(?:"|”|in\.?|inch(?:es)?)$/i, '$1 in'), raw = get('material')?.replace(/^(.{6,}) - ([A-Z]{2,5})$/, '$2'), year = /(1[89]|20)\d\d/.exec(get('installed') ?? '')?.[0];
  const material = raw && (PIPE_MATERIALS[raw.toUpperCase()] ?? (/^(pvc|pe|abs)$/i.test(raw) ? raw.toUpperCase() : /^[A-Z0-9]{1,5}$/.test(raw) ? `material code ${raw}` : titled(raw)));
  const carries = n.kind === 'gas' && n.details.Commodity;
  const depth = recordedDepthFt({ layer: n.layer, name: n.noun, label: n.label ?? '', details: n.details, geometry: n.geometry, reference: { noun: n.noun } } as GisFeature)?.map(oneDecimal);
  return [carries && `carries ${carries.toLowerCase()}`, size, material && (/^[A-Z]{2,}|^material code/.test(material) ? material : material.toLowerCase()), depth && `${depth[0] === depth[1] ? depth[0] : `${depth[0]} to ${depth[1]}`} ft deep`, year && `installed ${year}`].filter((x): x is string => !!x);
}

export function nearRow(n: NearRecord, from: LatLng, building: boolean): ReportRow {
  const facts = stated(n), what = plainNoun(n.noun), line = n.geometry.kind === 'line', way = heading(from, n.at), stop = (s: string) => (/\.$/.test(s) ? s : `${s}.`);
  const owner = ['gas', 'electric', 'telecom'].includes(n.kind) ? utilityFacts(n.details).facts.find((f) => f.key === 'owner')?.value : undefined;
  const note = [
    facts.length ? `${upper1(facts.join(', '))}.` : line && ['water', 'sewer', 'storm'].includes(n.kind) ? 'Size, material, depth and year are not on the record.' : '',
    owner && /[a-z]{3}/i.test(owner) ? `Owner: ${stop(titled(owner))}` : '',
    `From ${stop(n.provider)}`,
    NATIONAL.test(n.provider) ? 'National map: the position is approximate.' : '',
  ].filter(Boolean).join(' ');
  return { label: KIND_LABEL[n.kind], value: onIt(n.distanceM) ? `${what}, ${spot(building)}` : `${what}, ${far(n.distanceM)} to the ${way}`, note, kind: n.kind, what, ...(line ? { line: true } : {}), record: n.id, distanceM: n.distanceM, way, at: n.at };
}

// ---------------------------------------------------------------- the map panel

/** `id`: the record on the map, to open it there. */
export interface PanelRow extends ReportRow { id?: string }
const SERVICES_OF: [NearKind, ServiceId[]][] = [['water', ['water']], ['sewer', ['sewer']], ['storm', ['storm']], ['gas', ['gas']], ['electric', ['electric']], ['telecom', ['fiber', 'telecom', 'conduit']], ['well', ['well']]];

/**
 * The closest record of each utility: the report's row, unless the map itself holds a better one, such as the company's own
 * line. A line comes before a structure, as in the report. `also` is what else is on record close by: poles, vaults and so on.
 */
export function panelRows(rows: ReportRow[], nearest: Partial<Record<ServiceId, Nearest>>, from: LatLng, building: boolean): { rows: PanelRow[]; also: Nearest[] } {
  const here = Object.values(nearest), out: PanelRow[] = [], used = new Set<string>(), isLine = (n: Nearest) => n.feature.geometry.kind === 'line';
  const same = (r: ReportRow) => here.find((n) => n.feature.id === `ref:${r.record}`)?.feature.id;
  for (const [kind, services] of SERVICES_OF) {
    const row = rows.find((r) => r.kind === kind), n = services.flatMap((s) => nearest[s] ?? []).sort((a, b) => Number(isLine(b)) - Number(isLine(a)) || a.distanceM - b.distanceM)[0];
    if (n && (!row || isLine(n) !== !!row.line ? !row || isLine(n) : n.distanceM < row.distanceM! - 0.5)) {
      const f = n.feature, noun = f.reference?.noun ?? (f.label || f.name);
      out.push({ ...nearRow({ kind, id: f.id, layer: f.layer, noun, label: f.label === noun ? undefined : f.label, details: f.details ?? {}, geometry: f.geometry, distanceM: n.distanceM, at: n.to, provider: f.reference ? f.reference.owner ?? f.reference.provider : 'your company’s records' }, from, building), id: f.id });
      used.add(f.id);
    } else if (row) { const id = same(row); out.push(id ? { ...row, id } : row); if (id) used.add(id); }
  }
  out.push(...rows.filter((r) => !r.kind || !SERVICES_OF.some(([k]) => k === r.kind)));
  return { rows: out, also: here.filter((n) => !used.has(n.feature.id)).sort((a, b) => a.distanceM - b.distanceM) };
}
