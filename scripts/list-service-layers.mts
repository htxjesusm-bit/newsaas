/**
 * Every layer of a list of services with the group it sits in: "Mains" inside the group "Water" is a water main, which
 * the layer's own name and the service title do not say. Names only. Resumable.
 *   npx tsx scripts/list-service-layers.mts <services.json: string[]> <out.jsonl>
 */
import fs from 'node:fs';
import { fetchJson } from '../api/_lib/publicGis.js';

const [inFile, out] = process.argv.slice(2);
type Named = { id: number; name: string; parentLayerId?: number; parentLayer?: { id: number } | null; geometryType?: string; type?: string; subLayerIds?: number[] | null };
const done = new Set(fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => (JSON.parse(l) as { svc: string }).svc) : []);
const byHost = new Map<string, string[]>();
for (const u of JSON.parse(fs.readFileSync(inFile, 'utf8')) as string[]) if (!done.has(u)) { const h = new URL(u).hostname; (byHost.get(h) ?? byHost.set(h, []).get(h)!).push(u); }
const busy = new Map<string, number>(); let n = 0, left = [...byHost.values()].reduce((s, l) => s + l.length, 0);
console.log('services', left);
await Promise.all(Array.from({ length: 40 }, async () => {
  for (;;) {
    const pick = [...byHost].find(([h, l]) => l.length && (busy.get(h) ?? 0) < (/\.arcgis\.com$/.test(h) ? 8 : 3));
    if (!pick) { if (![...byHost.values()].some((l) => l.length)) return; await new Promise((r) => setTimeout(r, 100)); continue; }
    const [h, l] = pick, u = l.shift()!; byHost.delete(h); byHost.set(h, l); busy.set(h, (busy.get(h) ?? 0) + 1);
    let row: object;
    try {
      const d = await fetchJson(`${u}?f=json`, {}, 6_000_000, 15_000, 0) as { layers?: Named[]; error?: { message?: string } } & Named;
      const up = new Map((d.layers ?? []).map((x) => [x.id, x]));
      const path = (x: Named): string => { const p = up.get(x.parentLayerId ?? -1); return p ? `${path(p)}${p.name} / ` : ''; };
      row = d.error ? { svc: u, err: String(d.error.message).slice(0, 80) } : { svc: u, ls: d.layers ? d.layers.filter((x) => !x.subLayerIds?.length && x.type !== 'Group Layer' && !/Polygon|Multipatch/i.test(x.geometryType ?? '')).map((x) => [x.id, x.name, path(x), x.geometryType ?? '']) : [[-1, d.name, d.parentLayer ? '?' : '', d.geometryType ?? '']] };
    } catch (e) { row = { svc: u, err: (e as Error).message.slice(0, 80) }; }
    fs.appendFileSync(out, `${JSON.stringify(row)}\n`); busy.set(h, busy.get(h)! - 1);
    if (++n % 2000 === 0) console.log(n, '/', left);
  }
}));
console.log('done', n); process.exit(0);
