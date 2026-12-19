/**
 * Layers named only "Pipes", "Manholes" or "Mains" take their utility from the service's name. The publisher's own map may
 * file them under a group heading that says otherwise ("StormWater" inside a sanitary map). Reads every such layer's
 * headings and reports the ones that name another system.
 *   npx tsx scripts/check-us-groups.mts <out .json>
 */
import fs from 'node:fs';
import { US_ROWS, US_TEXT } from '../api/_lib/usCatalog.data.js';

const SYSTEM: [string, RegExp][] = [['storm', /storm|drainage|(^|[^a-z])(swr?mp|ms4|sdn?)([^a-z]|$)/i], ['sewer', /sewer|sanitary|waste ?water|(^|[^a-z])(ss|ww)([^a-z]|$)/i], ['water', /(^|[^a-z])(potable|domestic|drinking)|water ?(dist|main|system|util|net)|^water$|reclaimed/i]];
const said = (t: string) => { const s = t.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' '); return SYSTEM.filter(([, r]) => r.test(s)).map(([k]) => k); };
const by = new Map<string, { id: string; n: number; layer: string; title: string; at: number }[]>();
for (const r of US_ROWS) { const m = /^(.*\/(?:Map|Feature)Server)\/(\d+)$/i.exec(r[1]); if (!m || !/^(water|sewer|storm)$/.test(r[5]) || said(r[2]).length) continue; (by.get(m[1]) ?? by.set(m[1], []).get(m[1])!).push({ id: r[0], n: r[9], layer: r[5], title: r[2], at: Number(m[2]) }); }
console.log(by.size, 'services hold', [...by.values()].flat().length, 'layers whose own name does not say the system');
const todo = [...by], out: unknown[] = []; let silent = 0, grouped = 0;
await Promise.all(Array.from({ length: 24 }, async () => { for (let x = todo.pop(); x; x = todo.pop()) try {
  const d = await (await fetch(`${x[0]}?f=json`, { signal: AbortSignal.timeout(25_000) })).json() as { layers?: { id: number; name: string; parentLayerId?: number }[] }; if (!d.layers) throw new Error('no list');
  const all = new Map(d.layers.map((l) => [l.id, l]));
  for (const l of x[1]) { let heading = ''; for (let p = all.get(l.at)?.parentLayerId; p !== undefined && p >= 0; p = all.get(p)?.parentLayerId) { const name = all.get(p)?.name ?? ''; if (said(name).length) { heading = name; break; } } if (!heading) continue; grouped++; const k = said(heading); if (k.length === 1 && k[0] !== l.layer) out.push({ ...l, heading, is: k[0], service: x[0] }); }
} catch { silent++; } }));
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
console.log(grouped, 'sit under a heading that names a system;', out.length, 'under another system than listed;', silent, 'services did not answer');
