import { LAYER_BY_ID } from '@/core/gis/meta';
import type { LayerId } from '@/core/gis/types';
import { TRUST_LABEL, type ResearchResult, type ResearchTurn } from './research';

/**
 * Research results as a report: grouped by utility, then by kind of record, nearest first. Every value comes from the
 * record; names and codes are only made readable (the source's own code stays visible, a missing unit is said).
 */
const get = (r: ResearchResult, key: RegExp) => { for (const [k, v] of Object.entries(r.attributes)) if (key.test(k) && v.trim()) return v.trim(); return undefined; };

const SIZE = /^(pipe[ _]?)?(diam(eter)?|size)$/i, MATERIAL = /^(pipe[ _]?)?(material|matl?)$/i, INSTALLED = /^(in service|install(ed|ation)?([ _]?(date|year))?|year (built|installed))$/i;
/** Common pipe material codes. The code is kept next to the name. */
const MATERIALS: Record<string, string> = {
  CI: 'Cast iron', CIP: 'Cast iron', DI: 'Ductile iron', DIP: 'Ductile iron', RCP: 'Reinforced concrete', VCP: 'Vitrified clay', AC: 'Asbestos cement', ACP: 'Asbestos cement',
  CMP: 'Corrugated metal', STL: 'Steel', HDPE: 'Polyethylene', PCCP: 'Prestressed concrete',
};
const upper1 = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface Size { text: string; inches?: number; noUnit?: boolean }
export function sizeOf(r: ResearchResult): Size | undefined {
  const v = get(r, SIZE);
  if (!v || /^0+(\.0+)?\b/.test(v)) return undefined;
  const m = /^(\d+(?:\.\d+)?)\s*("|”|in\b|inch(?:es)?\b)?\.?$/i.exec(v);
  if (!m) return { text: v };
  const n = Number(m[1]);
  return m[2] ? { text: `${n} in`, inches: n } : { text: String(n), noUnit: true };
}
export function materialOf(r: ResearchResult): string | undefined {
  const v = get(r, MATERIAL);
  if (!v || /^(unk(nown)?|n\/?a|null|none|other)$/i.test(v)) return undefined;
  const name = MATERIALS[v.toUpperCase()];
  if (name) return `${name} (${v.toUpperCase()})`;
  const coded = /^(.{6,}) - ([A-Z]{2,5})$/.exec(v); // "Polyvinyl Chloride - PVC"
  return coded ? coded[2] : v;
}
export const installedOf = (r: ResearchResult) => r.dates.find((d) => INSTALLED.test(d.label))?.value ?? get(r, INSTALLED);
/** Agencies store addresses in capitals: "801 SMITH ST" reads "801 Smith St" (directions and road codes stay). */
export function addressOf(r: ResearchResult): string | undefined {
  const v = get(r, /^(street[ _]?)?address$/i);
  if (!v || v !== v.toUpperCase()) return v;
  return v.replace(/[A-Z][A-Z']*/g, (w) => (/^(N|S|E|W|NE|NW|SE|SW|FM|RM|CR|SH|US|IH)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase())).replace(/(\d)(St|Nd|Rd|Th)\b/g, (_, d: string, e: string) => d + e.toLowerCase());
}
export const feet = (m: number) => `${Math.round(m * 3.2808).toLocaleString('en-US')} ft`;

/** What it is ("Water main") and which one ("3542670"): titles repeat the first in the second. */
export function nameOf(r: ResearchResult): { noun: string; name: string } {
  const i = r.title.indexOf(': ');
  if (i < 0) return { noun: r.title, name: r.title };
  // The company's own records may carry only the map layer ("water: Main 1").
  const head = r.title.slice(0, i), full = r.title.slice(i + 2).trim(), noun = LAYER_BY_ID[head as LayerId]?.noun ?? head;
  const id = /(?:^|\s)#?([A-Z]{0,4}-?\d[\w-]*)$/i.exec(full);
  const rest = full.toLowerCase().startsWith(noun.toLowerCase()) ? full.slice(noun.length).trim() : id && full.split(/\s+/).length <= 3 && noun.toLowerCase().includes(full.split(/\s+/)[0].toLowerCase()) ? id[1] : full;
  return { noun, name: rest || full };
}
const plural = (s: string) => {
  const m = /^(.*?)( \(.*\))?$/.exec(s)!, w = m[1];
  return `${/(s|x|ch|sh)$/i.test(w) ? `${w}es` : /[^aeiou]y$/i.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`}${m[2] ?? ''}`;
};

/** "ICM_Conduits_Reference_Layer" from an account named "C19268": readable, and honest that no publisher is named. */
export function sourceOf(r: ResearchResult): { name: string; org?: string } {
  const raw = r.sourceName ?? 'Source not stated', org = r.organization?.trim();
  const coded = !!org && /^[A-Z]{0,3}\d+$/i.test(org);
  const name = (org && raw.startsWith(`${org}: `) ? raw.slice(org.length + 2) : raw).replace(/_/g, ' ');
  return { name, org: coded ? 'Publisher not named' : org };
}

/** Fields worth reading, and the source's untouched database fields. */
export function fieldsOf(r: ResearchResult): { main: [string, string][]; raw: [string, string][] } {
  const main: [string, string][] = [], raw: [string, string][] = [], name = nameOf(r).name;
  for (const [k, v] of Object.entries(r.attributes)) {
    if (k === 'Utility type' || !v) continue;
    if (/_/.test(k) || (k.length > 3 && k === k.toUpperCase()) || k === k.toLowerCase()) raw.push([k, v]);
    else if (![SIZE, MATERIAL, INSTALLED, /^address$/i].some((x) => x.test(k)) && v !== name) main.push([k, k === 'Placement' ? upper1(v) : v === 'POT' ? 'Potable (POT)' : v]);
  }
  return { main, raw };
}

/** What a kind of record is, in plain words. Only for kinds whose name settles it. */
const PLAIN: [RegExp, string][] = [
  [/hydrant/i, 'Each one has a water pipe running to it.'],
  [/^water.*(service|lateral)/i, 'Pipes that bring water from the main to a building.'],
  [/^(sewer|sanitary|wastewater).*(service|lateral)/i, 'Pipes that carry waste from a building to the sewer main.'],
  [/force main/i, 'Sewer pipes under pressure from a pump. A break sprays.'],
  [/^(gravity )?(sewer|sanitary|wastewater).* mains?$|^gravity sewer/i, 'The main sewer pipes. Waste flows downhill in them.'],
  [/^water main/i, 'The main water pipes that feed the area. They are under pressure.'],
  [/manhole/i, 'Shafts with a cover that lead down to the pipes.'],
  [/^storm.*(inlet|catch)|catch basin/i, 'Openings that take rainwater off the street.'],
  [/^storm/i, 'Pipes that carry rainwater away.'],
  [/^gas (main|line)/i, 'Pipes that carry natural gas under pressure.'],
  [/use not stated/i, 'The record does not say what is inside. Treat it as in use until it is checked.'],
  [/valve/i, 'Shut-off points on a pipe.'],
  [/handhole|vault/i, 'Underground boxes where cables are reached.'],
];
export const plainWords = (title: string) => PLAIN.find(([k]) => k.test(title))?.[1];

export interface RecordSet { title: string; records: ResearchResult[] }
export interface Section { id: string; title: string; color?: string; count: number; summary: string; sets: RecordSet[]; cited: boolean; closest?: { id: string; distance: string; crosses: boolean; what: string } }

/** Map layers that belong to one line of a report. */
const SECTION: Record<string, string> = { pipeline: 'gas', pole: 'electric', fiber_route: 'telecom', aerial: 'telecom', conduit: 'telecom', duct_bank: 'telecom', handhole: 'telecom', vault: 'telecom', cabinet: 'telecom', bore_path: 'utility', trench: 'utility' };
const SECTION_TITLE: Record<string, string> = { water: 'Water', sewer: 'Sewer', storm: 'Storm drainage', gas: 'Gas and pipelines', electric: 'Electric', telecom: 'Fiber and telecom', utility: 'Other utilities', source: 'Data sources', company_record: 'Your company records', project: 'Projects', dataset: 'Datasets', opportunity: 'Other records' };
const byDistance = (a: ResearchResult, b: ResearchResult) => Number(!!b.crosses) - Number(!!a.crosses) || (a.distanceM ?? 1e9) - (b.distanceM ?? 1e9);

/** The record nearest to the place, in a few words: "24 in cast iron water main". */
function closestOf(rs: ResearchResult[]): Section['closest'] {
  const r = rs.filter((x) => x.kind === 'utility' && (x.crosses || x.distanceM !== undefined)).sort(byDistance)[0];
  if (!r) return undefined;
  const size = sizeOf(r), material = materialOf(r)?.replace(/ \([A-Z]+\)$/, '');
  const noun = nameOf(r).noun.replace(/ \(use not stated\)$/i, ', use not stated').replace(/ \(.*\)$/, '').toLowerCase();
  return { id: r.id, distance: r.crosses ? 'Crosses your route' : feet(r.distanceM!), crosses: !!r.crosses, what: upper1([size && !size.noUnit && size.text, material && (/^[A-Z]{2,}$/.test(material) ? material : material.toLowerCase()), noun].filter(Boolean).join(' ')) };
}

export function buildSections(results: ResearchResult[], cited: string[]): Section[] {
  const is = new Set(cited), groups = new Map<string, ResearchResult[]>();
  for (const r of results) {
    if (r.kind === 'place') continue; // the searched place is the report's heading
    const layer = r.attributes['Utility type'];
    const id = r.kind === 'utility' ? (SECTION[layer] ?? (SECTION_TITLE[layer] ? layer : 'utility')) : r.kind;
    groups.set(id, [...(groups.get(id) ?? []), r]);
  }
  const hits = (rs: ResearchResult[]) => rs.filter((r) => is.has(r.id)).length;
  return [...groups].map(([id, rs]) => {
    const sets = new Map<string, ResearchResult[]>();
    for (const r of [...rs].sort(byDistance)) { const t = r.kind === 'utility' ? plural(nameOf(r).noun) : SECTION_TITLE[r.kind] ?? 'Records'; sets.set(t, [...(sets.get(t) ?? []), r]); }
    const sizes = rs.map((r) => sizeOf(r)?.inches).filter((n): n is number => n !== undefined);
    const near = Math.min(...rs.map((r) => r.distanceM ?? Infinity)), crossing = rs.filter((r) => r.crosses).length;
    const lo = Math.min(...sizes), hi = Math.max(...sizes);
    const summary = [`${rs.length} record${rs.length === 1 ? '' : 's'}`, sizes.length ? (lo === hi ? `${lo} in` : `${lo} to ${hi} in`) : '', crossing ? `${crossing} cross${crossing === 1 ? 'es' : ''} the route` : Number.isFinite(near) ? `closest ${feet(near)}` : ''].filter(Boolean).join(' · ');
    return { id, title: SECTION_TITLE[id] ?? 'Other records', color: LAYER_BY_ID[id as LayerId]?.color, count: rs.length, summary, cited: hits(rs) > 0, closest: closestOf(rs),
      sets: [...sets].map(([title, records]) => ({ title, records })).sort((a, b) => hits(b.records) - hits(a.records) || b.records.length - a.records.length) };
  }).sort((a, b) => Number(a.id === 'source') - Number(b.id === 'source') || hits(b.sets.flatMap((s) => s.records)) - hits(a.sets.flatMap((s) => s.records)) || b.count - a.count);
}

/** Facts the sources leave out, e.g. depth on 80 of 80 records, most common first. */
export function notOnRecord(results: ResearchResult[]): { fact: string; missing: number; of: number }[] {
  const rs = results.filter((r) => r.kind === 'utility'), n = new Map<string, number>();
  for (const r of rs) for (const f of r.missing) n.set(f, (n.get(f) ?? 0) + 1);
  return [...n].map(([fact, missing]) => ({ fact: upper1(fact), missing, of: rs.length })).sort((a, b) => b.missing - a.missing);
}

export interface ReportSource { name: string; org?: string; url?: string; updated?: string; records: number; trust: string }
export function sourcesOf(results: ResearchResult[]): ReportSource[] {
  const m = new Map<string, ReportSource>();
  for (const r of results) {
    if (r.kind === 'source' || r.kind === 'place' || (!r.sourceName && !r.sourceUrl)) continue;
    const key = r.sourceUrl ?? r.sourceName!, had = m.get(key);
    if (had) { had.records++; if (r.lastUpdated && r.lastUpdated > (had.updated ?? '')) had.updated = r.lastUpdated; } else m.set(key, { ...sourceOf(r), url: r.sourceUrl, updated: r.lastUpdated, records: 1, trust: TRUST_LABEL[r.trust] });
  }
  return [...m.values()].sort((a, b) => b.records - a.records);
}

/** The server keeps at most this many utility records per search, the closest of each kind. */
export const RECORD_LIMIT = 80;

/** The searched place: the area of the answer, or the address found. */
export const placeOf = (t: Pick<ResearchTurn, 'area' | 'results'>) => t.area?.label ?? t.results.find((r) => r.kind === 'place')?.title;

const cell = (v: unknown) => { const s = v === undefined || v === null ? '' : String(v); const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s; return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
/** The report's records as a spreadsheet (cells that look like formulas are made text). */
export function reportCsv(results: ResearchResult[], cited: string[]): string {
  const head = ['No.', 'Utility', 'Type', 'Record', 'Size', 'Material', 'Installed', 'Address', 'Distance (ft)', 'Crosses route', 'How reliable', 'Verification', 'Not on record', 'Organization', 'Source', 'Source link', 'Source updated'];
  const rows = buildSections(results, cited).flatMap((s) => s.sets.flatMap((set) => set.records.map((r) => {
    const n = nameOf(r), z = sizeOf(r), src = sourceOf(r);
    return [r.id.slice(1), s.title, n.noun, n.name, z && (z.noUnit ? `${z.text} (unit not stated)` : z.text), materialOf(r), installedOf(r), addressOf(r), r.distanceM === undefined ? '' : Math.round(r.distanceM * 3.2808), r.crosses ? 'Yes' : '', TRUST_LABEL[r.trust], r.verification, r.missing.join(', '), src.org, src.name, r.sourceUrl, r.lastUpdated];
  })));
  return [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}
