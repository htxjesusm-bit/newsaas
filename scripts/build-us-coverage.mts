/**
 * Turns the counts from scripts/audit-us-coverage.mts into api/_lib/usCoverage.data.ts, read by the coverage report.
 *   npx tsx scripts/build-us-coverage.mts <work folder> [layer definitions .jsonl from audit-us-catalog.mts] [--add]
 * --add: the work folder counted new layers only; their counts are joined to the last committed report, so building
 *   twice gives the same answer and "change since" always compares with what was last published.
 * The work folder also holds counties-pop.json and places-pop.json (Census 2020 population by GEOID).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { COVERAGE_KINDS, kindOf, levelOf, networkFloor, snapshot, type AreaRow } from '../api/_lib/usCoverage.js';
import { SOURCES } from '../api/_lib/gisRegistry.js';
import { US_ROWS, US_TEXT } from '../api/_lib/usCatalog.data.js';
import { asText } from './dataFile.mjs';

const add = process.argv.includes('--add');
const DATA = 'api/_lib/usCoverage.data.ts', LAST = 'api/_lib/usCoverage.last.ts';
fs.writeFileSync(LAST, execFileSync('git', ['show', `HEAD:${DATA}`], { maxBuffer: 64 * 1024 * 1024 }));
const { COUNTED_ON, COUNTIES, COVER_TEXT, PLACES } = await (import('../api/_lib/usCoverage.last.js' as string) as Promise<{ COUNTED_ON: string; COUNTIES: AreaRow[]; COVER_TEXT: string[]; PLACES: AreaRow[] }>).finally(() => fs.unlinkSync(LAST));
// --wrong=<folder with the earlier counts>,<layer ids .json>,<catalog that listed them>: layers since found not to be
// utility records. Where the last report's figure for a kind was theirs, it is taken back out.
const wrongArg = process.argv.find((a) => a.startsWith('--wrong='))?.slice(8).split(',');
const [dir, defs] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const lines = (f: string) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const layers = new Map<string, { kind: number; owner: string; edit: string; depth: boolean }>();
// Depth needs a number from the record: a depth or cover column, or a pipe invert.
const DEPTH = /depth|bury|cover(_|$|dep)|inv(ert)?(_|el|$)|_inv|^inv/i;
const depth = new Set(lines(defs ?? '').filter((d) => (d.f ?? []).some((f: [string, unknown, string]) => DEPTH.test(f[0]) && !/date|type|source|discover|recover|manhole.?cover|lid/i.test(f[0]))).map((d) => d.id as string));
for (const r of US_ROWS) layers.set(r[0], { kind: kindOf(r[5], US_TEXT[r[6]], r[7] === 'l'), owner: US_TEXT[r[4]], edit: r[11] || '', depth: depth.has(r[0]) });
for (const s of SOURCES) for (const l of s.layers) layers.set(l.id, { kind: kindOf(l.layer, l.noun, l.geometry === 'line'), owner: s.provider, edit: '', depth: false });

const wrong = new Map<string, Map<string, number[]>>();
if (wrongArg) {
  const [was, idsFile, catalog] = wrongArg, ids = new Set((JSON.parse(fs.readFileSync(idsFile, 'utf8')) as string[]).filter((i) => !layers.has(i)));
  const old = await import(new URL(catalog, `file://${process.cwd()}/`).href) as { US_ROWS: typeof US_ROWS; US_TEXT: string[] };
  const kinds = new Map(old.US_ROWS.filter((r) => ids.has(r[0])).map((r) => [r[0], kindOf(r[5], old.US_TEXT[r[6]], r[7] === 'l')]));
  for (const f of ['counties', 'places']) for (const { k, n } of lines(`${was}/${f}.jsonl`) as { k: string; n: number }[]) { const [id, area] = k.split('|'), kind = kinds.get(id); if (kind === undefined || kind < 0 || !n) continue; const w = wrong.get(`${f}|${area}`) ?? wrong.set(`${f}|${area}`, new Map()).get(`${f}|${area}`)!; w.set(id, [kind, n]); }
}
const text: string[] = []; const at = new Map<string, number>();
const t = (s: string) => { if (!at.has(s)) { at.set(s, text.length); text.push(s); } return at.get(s)!; };
let taken = 0, kept = 0;
function rows(kind: 'counties' | 'places'): AreaRow[] {
  const pop = JSON.parse(fs.readFileSync(`${dir}/${kind}-pop.json`, 'utf8')) as Record<string, number>;
  const sum = new Map<string, { n: number[]; owners: Map<string, number>; edit: string; depth: boolean; layers: number }>();
  for (const { k, n } of lines(`${dir}/${kind}.jsonl`) as { k: string; n: number }[]) {
    const [id, area] = k.split('|'); const l = layers.get(id); if (!l || l.kind < 0 || !n) continue;
    const a = sum.get(area) ?? sum.set(area, { n: COVERAGE_KINDS.map(() => 0), owners: new Map(), edit: '', depth: false, layers: 0 }).get(area)!;
    // Two publishers often list the same pipes (a city and its county), so the largest single layer counts, not the sum.
    a.n[l.kind] = Math.max(a.n[l.kind], n); a.layers++; a.owners.set(l.owner, (a.owners.get(l.owner) ?? 0) + n); if (l.edit > a.edit) a.edit = l.edit; a.depth ||= l.depth;
  }
  if (add) return (kind === 'counties' ? COUNTIES : PLACES).map((was) => {
    const bad = [...(wrong.get(`${kind}|${was[0]}`)?.values() ?? [])].filter(([i, n]) => was[3]?.[i] === n);
    const r = !bad.length ? was : [was[0], was[1], was[2], was[3]!.map((v, i) => (bad.some(([k]) => k === i) ? 0 : v)), Math.max(0, (was[4] ?? 0) - bad.length), ...was.slice(5)] as unknown as AreaRow;
    if (bad.length) taken++;
    const a = sum.get(r[0]), old = (r[7] ?? []).map((i) => COVER_TEXT[i]);
    if (!a && !r[3]) return r;
    const owners = [...old, ...(a ? [...a.owners].sort((x, y) => y[1] - x[1]).map(([o]) => o).filter((o) => !old.includes(o)) : [])].slice(0, 8);
    return [r[0], r[1], r[2], COVERAGE_KINDS.map((_, i) => Math.max(r[3]?.[i] ?? 0, a?.n[i] ?? 0)), (r[4] ?? 0) + (a?.layers ?? 0), r[5] || a?.depth ? 1 : 0, [r[6] || '', a?.edit ?? ''].sort()[1] || 0, kind === 'counties' ? owners.map((o) => t(o)) : []] as unknown as AreaRow;
  });
  const last = new Map((kind === 'counties' ? COUNTIES : PLACES).map((r) => [r[0], r])), left = new Map<string, Set<number>>();
  if (fs.existsSync(`${dir}/${kind}.left.json`)) for (const k of JSON.parse(fs.readFileSync(`${dir}/${kind}.left.json`, 'utf8')) as string[]) { const [id, area] = k.split('|'), i = layers.get(id)?.kind ?? -1; if (i >= 0) (left.get(area) ?? left.set(area, new Set()).get(area)!).add(i); }
  // A layer silent for a county was not even asked for that county's cities.
  if (kind === 'places' && fs.existsSync(`${dir}/counties.left.json`)) {
    const mute = new Set((JSON.parse(fs.readFileSync(`${dir}/counties.left.json`, 'utf8')) as string[]).map((k) => k.split('|')[0])), boxes = [...US_ROWS.filter((r) => mute.has(r[0])).map((r) => [r[0], r[8]] as const), ...SOURCES.flatMap((s) => s.layers.filter((l) => mute.has(l.id)).map((l) => [l.id, l.coverage] as const))];
    for (const a of JSON.parse(fs.readFileSync(`${dir}/places.json`, 'utf8')) as { id: string; b: number[] }[]) for (const [id, b] of boxes) { const i = layers.get(id)?.kind ?? -1; if (i >= 0 && b && a.b[0] <= b[2] && a.b[2] >= b[0] && a.b[1] <= b[3] && a.b[3] >= b[1]) (left.get(a.id) ?? left.set(a.id, new Set()).get(a.id)!).add(i); }
  }
  return (JSON.parse(fs.readFileSync(`${dir}/${kind}.json`, 'utf8')) as { id: string; name: string }[]).map(({ id, name }) => {
    let a = sum.get(id);
    // A publisher that did not answer today takes nothing away: its kind keeps the last report's figure there if that is higher.
    for (const i of left.get(id) ?? []) { const was = last.get(id)?.[3]?.[i] ?? 0; if (was > (a?.n[i] ?? 0)) { a ??= { n: COVERAGE_KINDS.map(() => 0), owners: new Map((last.get(id)![7] ?? []).map((o) => [COVER_TEXT[o], 1])), edit: String(last.get(id)![6] || ''), depth: !!last.get(id)![5], layers: last.get(id)![4] ?? 1 }; a.n[i] = was; kept++; } }
    return [id, name, pop[id] ?? 0, ...(a ? [a.n, a.layers, a.depth ? 1 : 0, a.edit || 0, kind === 'counties' ? [...a.owners].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([o]) => t(o)) : []] : [])] as unknown as AreaRow;
  });
}
const c = rows('counties'), p = rows('places');
if (kept) console.log('figures kept from the last report because a publisher was silent:', kept);
if (wrongArg) console.log('areas with a wrong figure taken out:', taken);
/** Kinds the last report did not count are left out, so they never look like a rise from zero. */
const counted = Math.max(...COUNTIES.map((r) => r[3]?.length ?? 0));
// Always against the last published report (read from HEAD above), so a full rebuild keeps "change since" too.
const before = { on: COUNTED_ON, ...snapshot(COUNTIES, PLACES, counted) };
fs.writeFileSync(DATA, `// Generated by scripts/build-us-coverage.mts. Do not edit by hand.\nimport type { AreaRow } from './usCoverage.js';\nexport const COUNTED_ON = '${new Date().toISOString().slice(0, 10)}';\n/** The audit before this one, in the same terms. */\nexport const BEFORE: { on: string; places: number[]; counties: number[]; kinds: number[] } | null = ${JSON.stringify(before)};\nexport const COVER_TEXT: string[] = ${asText(JSON.stringify(text))};\nexport const COUNTIES: AreaRow[] = ${asText(JSON.stringify(c))};\nexport const PLACES: AreaRow[] = ${asText(JSON.stringify(p))};\n`);
const part = (r: AreaRow[], f: (x: AreaRow) => boolean) => { const y = r.filter(f); return `${y.length} of ${r.length} (${Math.round((100 * y.reduce((s, x) => s + x[2], 0)) / r.reduce((s, x) => s + x[2], 0))}% of residents)`; };
for (const [name, r] of [['counties', c], ['cities', p]] as const) {
  console.log(name, 'any record:', part(r, (x) => levelOf(x[3], x[2]) !== 'none'));
  COVERAGE_KINDS.forEach((k, i) => console.log('  ', k, part(r, (x) => (x[3]?.[i] ?? 0) >= networkFloor(x[2]))));
  console.log('   water, sewer and storm lines:', part(r, (x) => levelOf(x[3], x[2]) === 'all'), '| depth fields:', part(r, (x) => !!x[5]));
}
console.log(Math.round(fs.statSync('api/_lib/usCoverage.data.ts').size / 1024), 'KB');
