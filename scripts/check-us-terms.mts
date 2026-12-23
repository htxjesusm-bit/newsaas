/**
 * Reads the terms and notes of every listed service and layer again, in full, at the publisher: the catalog keeps only their
 * first words, and a publisher may add a condition later. The texts are saved, so a new rule can be tried without asking again. Ractify is a paid product, so terms that forbid selling the data (or passing it on for
 * profit) keep a service out, and so does a listing that is no longer public.
 *   npx tsx scripts/check-us-terms.mts <out.jsonl>                    (appends; run it again to ask only the services without an answer)
 *   npx tsx scripts/check-us-terms.mts <out.jsonl> report [<ids.json>]   (what to take out; the ids go to build-us-catalog.mts --dead=)
 */
import fs from 'node:fs';
import { US_ROWS, US_TEXT } from '../api/_lib/usCatalog.data.js';
import { fetchJson } from '../api/_lib/publicGis.js';
import { isSocrata } from '../api/_lib/socrata.js';
import { termsOf } from '../api/_lib/usApproval.js';
import { TERMS_READ } from '../api/_lib/usDecisions.js';

const [out, report, idsFile] = process.argv.slice(2);
type J = Record<string, any>; // publisher JSON, read field by field
const plain = (x: unknown) => String(x).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const svcOf = (u: string) => u.replace(/\/\d+$/, ''), services = new Map<string, typeof US_ROWS>();
for (const r of US_ROWS) if (!isSocrata(r[1])) { const s = svcOf(r[1]); (services.get(s) ?? services.set(s, []).get(s)!).push(r); }
const heard = new Map<string, J>(); if (fs.existsSync(out)) for (const l of fs.readFileSync(out, 'utf8').split('\n')) if (l) { const r = JSON.parse(l) as J; if (!r.err || !heard.has(r.s)) heard.set(r.s, r); }
if (report) {
  const ids: string[] = []; let good = 0, silent = 0; const why = new Map<string, number>();
  for (const [s, rows] of services) {
    const r = heard.get(s); if (!r || r.err) { silent++; continue; }
    const bad = rows.filter((x) => !TERMS_READ.includes(x[0])).flatMap((x) => { const t = termsOf(r.text, r.layers?.[x[0]]); return r.hidden ? [[x, 'its listing is not public'] as const] : t.state === 'restricted' ? [[x, t.quote!] as const] : []; });
    if (!bad.length) { good++; continue; }
    for (const [x, w] of bad) { why.set(w, (why.get(w) ?? 0) + 1); ids.push(x[0]); }
    console.log(`${US_TEXT[rows[0][4]]} | ${bad.length} layers, ${bad.reduce((n, [x]) => n + x[9], 0)} records | ${[...new Set(bad.map(([, w]) => w))].join(' / ')} | ${s}`);
  }
  console.log({ services: services.size, good, silent, layersToTakeOut: ids.length }, [...why].sort((a, b) => b[1] - a[1]).slice(0, 12));
  if (idsFile) fs.writeFileSync(idsFile, JSON.stringify(ids));
  process.exit(0);
}
const todo = [...services.keys()].filter((s) => !heard.has(s) || heard.get(s)!.err), queues = new Map<string, string[]>();
for (const s of todo) { const h = new URL(s).hostname; (queues.get(h) ?? queues.set(h, []).get(h)!).push(s); }
const save = (r: J) => fs.appendFileSync(out, `${JSON.stringify(r)}\n`), read: { s: string; item?: string; own: string[]; layers: Record<string, string> }[] = [];
const words = (d: J) => [d.copyrightText, d.serviceDescription, d.description].filter(Boolean).map(plain).filter((x, i, l) => x && l.indexOf(x) === i);
// 60 at a time in all, 6 to one ArcGIS Online host and 2 to an agency's own server. Each listed layer is asked for its own
// notes too: a town may write "do not publish beyond organization" on the layer and nothing on the service.
const lanes = [...queues].flatMap(([h, q]) => Array.from({ length: /arcgis\.com$/.test(h) ? 6 : 2 }, () => q)).sort((a, b) => b.length - a.length);
const ask = async (u: string) => { const d = await fetchJson(`${u}?f=json`, {}, 6_000_000, 20_000, 1) as J; if (d.error) throw new Error(d.error.message || 'refused'); return d; };
await Promise.all(Array.from({ length: 60 }, async () => { for (let q = lanes.shift(); q; q = lanes.shift()) for (let s = q.shift(); s; s = q.shift()) {
  try {
    const d = await ask(s), own = words(d), layers: Record<string, string> = {};
    // An agency's own server keeps its conditions on the service's info page ("For internal use only"), not in the service itself, and its item often lives in its own portal, not on arcgis.com.
    if (!/\/\/(services|tiles)\d*\.arcgis\.com/.test(s)) { const i = await fetchJson(`${s}/info/iteminfo?f=json`, {}, 2_000_000, 15_000, 0).catch(() => ({})) as J; for (const x of [i.licenseInfo, i.accessInformation, i.description, i.snippet]) { const w = x ? plain(x) : ''; if (w && !own.includes(w)) own.push(w); } }
    for (const r of services.get(s)!) { const l = await ask(r[1]).then(words, () => []); const t = l.filter((x) => !own.includes(x)).join(' . '); if (t) layers[r[0]] = t; }
    read.push({ s, item: d.serviceItemId, own, layers });
  } catch (e) { save({ s, err: (e as Error).message.slice(0, 90) }); }
} }));
// The public listing of each hosted service holds its terms; 80 listings per question. One that is not found is not public.
const listed = read.filter((r) => r.item), items = new Map<string, J>();
for (let i = 0; i < listed.length; i += 80) {
  const q = listed.slice(i, i + 80).map((r) => `id:${r.item}`).join(' OR ');
  for (let go = 0; go < 3; go++) try {
    const d = await fetchJson('https://www.arcgis.com/sharing/rest/search', { method: 'POST', body: new URLSearchParams({ q, num: '100', f: 'json' }) }, 12_000_000, 30_000, 0) as J; if (!d.results) throw new Error('no results');
    for (const x of d.results as J[]) items.set(x.id, x); break;
  } catch { await new Promise((r) => setTimeout(r, 1500)); }
}
for (const r of read) {
  const it = r.item ? items.get(r.item) ?? await fetchJson(`https://www.arcgis.com/sharing/rest/content/items/${r.item}?f=json`, {}, 2_000_000, 20_000, 1).catch(() => ({ error: { code: 0 } })) as J : undefined;
  const hosted = /^https:\/\/services[\w-]*\.arcgis\.com\//i.test(r.s), text = [it?.licenseInfo, it?.snippet, it?.description, ...r.own].filter(Boolean).map(plain).filter((x, i, l) => x && l.indexOf(x) === i).join(' . ');
  save({ s: r.s, text: text.slice(0, 20_000), layers: Object.keys(r.layers).length ? r.layers : undefined, hidden: hosted && r.item && it?.error && it.error.code ? true : undefined });
}
console.log(read.length, 'services read,', todo.length - read.length, 'without an answer,', items.size, 'listings');
