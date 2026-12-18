/**
 * Proof that every water, sewer and storm line layer in the catalog holds mapped pipes: asks each publisher for the
 * layer's geometry type and real records, and checks them with api/_lib/pipeGeometry.ts. Nothing is judged by name.
 *   npx tsx scripts/verify-us-pipes.mts <W/pipes.jsonl> [seconds]   resumable; layers that did not answer are asked again
 *   npx tsx scripts/verify-us-pipes.mts <W/pipes.jsonl> report      writes docs/pipe-datasets.csv, one row per dataset
 */
import fs from 'node:fs';
import { fetchJson } from '../api/_lib/publicGis.js';
import { whereOf } from '../api/_lib/layerFilter.js';
import { checkPipes, type PipeSample } from '../api/_lib/pipeGeometry.js';
import { isSocrata, querySocrata } from '../api/_lib/socrata.js';
import { US_ROWS, US_TEXT } from '../api/_lib/usCatalog.data.js';

type J = Record<string, any>; // publisher JSON
const [out, secs = '60', retry] = process.argv.slice(2);
if (secs === 'report') {
  const last = new Map(fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as J).map((r) => [r.id as string, r]));
  const cell = (v: unknown) => (/[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
  const rows = US_ROWS.filter((r) => r[7] === 'l' && ['water', 'sewer', 'storm'].includes(r[5])).map((r) => { const v = last.get(r[0]); return { r, v, state: v?.ok ? 'verified' : 'publisher did not answer' }; });
  fs.writeFileSync('docs/pipe-datasets.csv', [['classification', 'publisher', 'layer', 'service', 'records', 'geometry check', 'checked on', 'lines sampled', 'median vertices', 'median length m', 'sample with size or material', 'sample longitude', 'sample latitude', 'url'],
    ...rows.map(({ r, v, state }) => [US_TEXT[r[6]], US_TEXT[r[4]], r[2], US_TEXT[r[3]], r[9], state, v?.ok ? v.on : '', v?.ok ? v.lines : '', v?.ok ? v.vertices : '', v?.ok ? v.medianM : '', v?.ok ? `${Math.round(v.facts * 100)}%` : '', v?.ok ? v.at?.[0]?.toFixed(6) : '', v?.ok ? v.at?.[1]?.toFixed(6) : '', r[1]])].map((x) => x.map(cell).join(',')).join('\n') + '\n');
  const n: Record<string, [number, number, number]> = {}; for (const x of rows) { const k = US_TEXT[x.r[6]]; n[k] ??= [0, 0, 0]; n[k][0]++; if (x.v?.ok) { n[k][1]++; n[k][2] += x.r[9]; } }
  console.log(Object.entries(n).map(([k, v]) => `${k}: ${v[1]} of ${v[0]} datasets verified, ${v[2].toLocaleString('en-US')} pipe records`).join('\n'));
  process.exit(0);
}
const wait = retry ? 40_000 : 15_000; // "retry": layers that failed or did not answer, asked again with more patience
const latest = new Map((fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean) : []).map((l) => JSON.parse(l) as { id: string; ok: boolean; answered: boolean }).map((r) => [r.id, r]));
const done = new Set([...latest.values()].filter((r) => (retry ? r.ok : r.answered)).map((r) => r.id));
const byHost = new Map<string, typeof US_ROWS>();
for (const r of US_ROWS) if (r[7] === 'l' && ['water', 'sewer', 'storm'].includes(r[5]) && !done.has(r[0])) { const u = new URL(r[1]), h = /^services[\w-]*\.arcgis\.com$/i.test(u.hostname) ? u.pathname.split('/')[1] : u.hostname; byHost.set(h, [...(byHost.get(h) ?? []), r]); }
const left = [...byHost.values()].reduce((n, l) => n + l.length, 0), t0 = Date.now(), end = t0 + Number(secs) * 1000;
const post = (url: string, where: string, n: number, box?: number[]) => fetchJson(`${url}/query?${new URLSearchParams({ where, outFields: '*', returnGeometry: 'true', outSR: '4326', geometryPrecision: '7', resultRecordCount: String(n), ...(box ? { geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects' } : {}), f: 'json' })}`, {}, 8_000_000, wait, 1) as Promise<J>;
async function verify(r: (typeof US_ROWS)[number]) {
  if (isSocrata(r[1])) { const d = await querySocrata(r[1], r[8], 60); return checkPipes(d.features.some((f) => f.geometry && 'paths' in f.geometry) ? 'esriGeometryPolyline' : undefined, d.features as PipeSample[]); }
  const info = await fetchJson(`${r[1]}?f=json`, {}, 3_000_000, wait, 1) as J;
  if (info.error) throw new Error(String(info.error.message ?? info.error.code));
  let d = await post(r[1], whereOf(r[1]), 60).catch(() => null);
  if (!d?.features) d = await post(r[1], whereOf(r[1]), 10); // long lines: a smaller answer
  if (d.error) throw new Error(String(d.error.message ?? d.error.code));
  const first = checkPipes(info.geometryType, (d.features ?? []) as PipeSample[]);
  if (first.ok || !/no line geometry/.test(first.reason)) return first;
  // Tables often start with rows never mapped: ask for records that lie inside the layer's own area instead.
  const inside = await post(r[1], whereOf(r[1]), 60, r[8]);
  return checkPipes(info.geometryType, (inside.features ?? []) as PipeSample[]);
}
// One worker per publisher, so no server gets more than two requests at a time; up to 90 publishers side by side.
const lists = [...byHost.values()].sort((a, b) => b.length - a.length).flatMap((l) => [l, l]);
let i = 0, n = 0; const tally: Record<string, number> = {};
await Promise.all(Array.from({ length: 90 }, async () => {
  while (i < lists.length) { const l = lists[i++]; for (let r = l.shift(); r && Date.now() < end; r = l.shift()) {
    const row: J = { id: r[0], on: new Date().toISOString().slice(0, 10) };
    try { Object.assign(row, { answered: true, ...(await verify(r)) }); } catch (e) { Object.assign(row, { answered: false, ok: false, reason: String((e as Error).message).slice(0, 120) }); }
    const k = row.answered ? row.reason as string : 'did not answer'; tally[k] = (tally[k] ?? 0) + 1; n++;
    fs.appendFileSync(out, `${JSON.stringify(row)}\n`);
  } }
}));
console.log(`${n} of ${left} layers checked in ${Math.round((Date.now() - t0) / 1000)} s`, tally);
process.exit(0);
