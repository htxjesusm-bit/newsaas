/**
 * Finds tables that hold more than one system under one name: sewer lines that also carry the storm drains, or the
 * other way round. Each storm and sewer layer is asked how many records it has under every column that can name the system.
 *   npx tsx scripts/check-us-mixed.mts <out.jsonl> [--rows=<preview.json>]        (appends; carries on where it stopped)
 *   npx tsx scripts/check-us-mixed.mts <out.jsonl> report                         (the tables that hold both)
 *
 * Until 2026-12-23 it knew a dozen column names and compared the stored values only. Omaha keeps the system as a number
 * (SWR_TYPE 1 = Storm), so 64,747 of its storm drains were listed as sewers. Now the publisher's own meaning of a number
 * is read from the column's coded values or the layer's subtypes, whatever the column is called.
 */
import fs from 'node:fs';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';
import { whereOf } from '../api/_lib/layerFilter.js';
import { systemOf } from '../api/_lib/mixedSystems.js';

type Row = typeof US_ROWS[number];
/** One column's answer. `by`: what the publisher calls the value, how many records, and the stored value where it is a code. */
type Found = { id: string; url: string; layer: string; title: string; col: string; n: number; by: [string, number, (string | number)?][] };
const [out, mode] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const both = (names: string[]) => { const s = new Set(names.map(systemOf)); return s.has('storm') && s.has('sewer'); };

if (mode === 'report') {
  for (const l of fs.readFileSync(out, 'utf8').split('\n').filter(Boolean)) {
    const m = JSON.parse(l) as Found; if (!m.by) continue;
    const other = m.by.filter(([v]) => systemOf(v) === (m.layer === 'storm' ? 'sewer' : 'storm')).reduce((s, [, c]) => s + c, 0), all = m.by.reduce((s, [, c]) => s + c, 0);
    if (other >= 20 && other >= all * 0.02) console.log(m.id, m.layer, m.title, '|', new URL(m.url).hostname, '|', m.col, `| ${other} of ${all} |`, m.by.slice(0, 9).map(([v, c]) => `${v}:${c}`).join(' '));
  }
  process.exit(0);
}

const from = process.argv.find((a) => a.startsWith('--rows='))?.slice(7);
const rows = from ? (JSON.parse(fs.readFileSync(from, 'utf8')) as { rows: { row: Row }[] }).rows.map((y) => y.row) : [...US_ROWS];
/** Columns worth asking where the publisher gives no meanings, the ones most likely to name the system first. */
const NAMES = [/^(water_?type|system|system_?type|sys_?type|sewer_?type|swr_?type|utility_?type|util_?type|network_?type|waste_?type|type_?of_?(sewer|system)|sewer_?system|utility|network|service|service_?type|use_?type|flow_?type|content|carries)$/i,
  /^(type_?|sub_?type(cd)?|asset_?type|line_?type|pipe_?type|main_?type|mh_?type|manhole_?type|struct(ure)?_?type|struc?_?type|feature_?type|feat_?type|facility_?type|category|class|layer|descriptio?n?)$/i];
const done = new Set(fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => (JSON.parse(l) as { id: string }).id) : []);
const queues = new Map<string, Row[]>();
for (const r of rows) if ((r[5] === 'storm' || r[5] === 'sewer') && !done.has(r[0]) && /\/(Map|Feature)Server\/\d+$/i.test(r[1])) { const u = new URL(r[1]), k = /arcgis\.com$/.test(u.hostname) ? u.hostname + u.pathname.split('/')[1] : u.hostname; (queues.get(k) ?? queues.set(k, []).get(k)!).push(r); }
// The publishers with the most layers first: one server is asked one thing at a time by up to three workers.
const lists = [...queues.values()].sort((a, b) => b.length - a.length); let n = 0, silent = 0;
console.log(lists.reduce((s, l) => s + l.length, 0), 'layers to ask');
type Json = Record<string, any>; // publisher JSON, checked field by field
const get = async (u: string, body?: Record<string, string>): Promise<Json> => (await fetch(u, { ...(body ? { method: 'POST', body: new URLSearchParams({ ...body, f: 'json' }) } : {}), signal: AbortSignal.timeout(15_000) })).json();
const ask = async (r: Row) => {
  const d = await get(`${r[1]}?f=json`); if (!Array.isArray(d.fields)) throw new Error('no answer');
  const oid = d.objectIdField ?? d.fields.find((f: Json) => f.type === 'esriFieldTypeOID')?.name;
  const means = new Map<string, Map<string, string>>();
  for (const f of d.fields as Json[]) if (Array.isArray(f.domain?.codedValues)) means.set(f.name, new Map(f.domain.codedValues.map((c: Json) => [String(c.code), String(c.name ?? '')])));
  const kinds = (Array.isArray(d.types) && d.types.length ? d.types : d.subtypes) as Json[] | undefined, by = d.typeIdField || d.subtypeField;
  if (kinds?.length && by) { const f = (d.fields as Json[]).find((x) => x.name.toLowerCase() === String(by).toLowerCase()); if (f) means.set(f.name, new Map(kinds.map((t) => [String(t.id ?? t.code), String(t.name ?? '')]))); }
  const named = (re: RegExp) => (d.fields as Json[]).filter((f) => re.test(f.name) && /String|Integer/.test(f.type) && !means.has(f.name)).map((f) => f.name as string);
  const cols = [...[...means].filter(([, m]) => both([...m.values()])).map(([c]) => c), ...named(NAMES[0]), ...named(NAMES[1])].slice(0, 5);
  const found: Found[] = [];
  for (const c of cols) {
    const a = await get(`${r[1]}/query`, { where: whereOf(r[1], r[0]), groupByFieldsForStatistics: c, outStatistics: JSON.stringify([{ statisticType: 'count', onStatisticField: oid, outStatisticFieldName: 'n_of' }]) }).catch(() => ({}) as Json);
    if (!Array.isArray(a.features) || a.features.length > 400) continue;
    found.push({ id: r[0], url: r[1], layer: r[5], title: r[2], col: c, n: r[9], by: (a.features as { attributes: Json }[]).map((f) => {
      const e = Object.entries(f.attributes), v = e.find(([k]) => k.toLowerCase() === c.toLowerCase())?.[1] ?? '', count = Number(e.find(([k]) => k.toLowerCase() === 'n_of')?.[1] ?? 0), name = means.get(c)?.get(String(v));
      return name === undefined ? [String(v), count] : [name, count, v];
    }) });
    if (both(found.at(-1)!.by.map(([v]) => v))) return [found.at(-1)!]; // this column tells the two apart
  }
  return found.slice(0, 1);
};
const running = new Map<Row[], number>();
await Promise.all(Array.from({ length: 48 }, async () => {
  for (;;) {
    const l = lists.find((x) => x.length && (running.get(x) ?? 0) < 3); if (!l) { if (lists.every((x) => !x.length)) return; await new Promise((k) => setTimeout(k, 100)); continue; }
    const r = l.shift()!; running.set(l, (running.get(l) ?? 0) + 1);
    try { const f = await ask(r); fs.appendFileSync(out, `${JSON.stringify(f[0] ?? { id: r[0], url: r[1], layer: r[5], title: r[2], col: '', n: r[9], by: [] })}\n`); n++; } catch { silent++; }
    running.set(l, running.get(l)! - 1); if ((n + silent) % 1000 === 0) console.log(n, silent);
  }
}));
console.log('done:', n, 'answered,', silent, 'without an answer'); process.exit(0);
