/** Keep only coordinates inside Texas land block groups. TIGER_CACHE can hold previously fetched Census files. */
import fs from 'node:fs';
import { blockGroups, within, type Bg } from './censusAreas.mjs';

const dir = process.argv[2];
const index = new Map<number, Bg[]>();
const key = (x: number, y: number) => x * 1000 + y;
for (const groups of (await blockGroups('48')).values()) for (const g of groups) {
  const [west, south, east, north] = g.b.map(v => Math.floor(v * 10));
  for (let x = west; x <= east; x++) for (let y = south; y <= north; y++) {
    const k = key(x, y);
    if (!index.has(k)) index.set(k, []);
    index.get(k)!.push(g);
  }
}
const areas = new Map<string, number>();
const accepted: string[] = [];
for (const line of fs.readFileSync(dir + '/tx-input.csv', 'utf8').trim().split('\n')) {
  const [x, y] = line.split(',', 2).map(v => Number(v) / 1e6);
  const area = index.get(key(Math.floor(x * 10), Math.floor(y * 10)))?.find(g => within(x, y, g));
  if (!area) continue;
  areas.set(area.id, (areas.get(area.id) ?? 0) + 1);
  accepted.push(line);
}
fs.writeFileSync(dir + '/tx-checked.csv', accepted.join('\n') + '\n');
fs.writeFileSync(dir + '/tx-areas.json', JSON.stringify(Object.fromEntries(areas)));
console.log(accepted.length, 'positions in', areas.size, 'Texas block groups across', new Set([...areas.keys()].map(id => id.slice(0, 5))).size, 'counties');
