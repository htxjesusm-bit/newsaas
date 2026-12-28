/**
 * One request per layer for the records in any box. The map reads records tile by tile and keeps them; the address report
 * and Ask Ractify look at one place once, so they ask each publisher directly.
 */
import { fetchJson, type BBox } from './publicGis.js';
import { normalizeArcGIS, type RefRecord } from './gisFetch.js';
import type { RefLayer } from './gisRegistry.js';
import { inventoryFields } from './inventoryFields.js';
import { whereOf } from './layerFilter.js';
import { isSocrata, querySocrata, socrataCount } from './socrata.js';

export type BoxLayer = Pick<RefLayer, 'id' | 'layer' | 'noun' | 'fields' | 'describe' | 'derive' | 'ask' | 'where'> & { url: string };

/** A city's server gets at most this many requests at a time from one search. */
const AT_ONCE = 8;
const lines = new Map<string, { busy: number; wait: (() => void)[] }>();
async function inLine<T>(url: string, run: () => Promise<T>): Promise<T> {
  const host = new URL(url).hostname, line = lines.get(host) ?? { busy: 0, wait: [] };
  lines.set(host, line);
  if (line.busy >= AT_ONCE) await new Promise<void>((r) => line.wait.push(r)); else line.busy++;
  try { return await run(); } finally { const next = line.wait.shift(); if (next) next(); else if (!--line.busy) lines.delete(host); }
}

const inBox = (box: BBox) => ({ geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', f: 'json' });
const filter = (l: BoxLayer) => l.where ?? whereOf(l.url, l.id);

export function countIn(l: BoxLayer, box: BBox, ms: number): Promise<number> {
  return inLine(l.url, async () => {
    if (isSocrata(l.url)) return socrataCount(l.url, box, ms);
    const d = await fetchJson(`${l.url}/query?${new URLSearchParams({ where: filter(l), ...inBox(box), returnCountOnly: 'true' })}`, {}, 100_000, ms, 0) as { count?: number };
    if (typeof d.count !== 'number') throw new Error('no count');
    return d.count;
  });
}

type Answer = { features?: Parameters<typeof normalizeArcGIS>[1]; error?: { message?: string }; objectIdFieldName?: string; fields?: { name: string; type: string }[]; exceededTransferLimit?: boolean };
export function recordsIn(l: BoxLayer, box: BBox, max: number, ms: number): Promise<{ records: RefRecord[]; truncated: boolean }> {
  return inLine(l.url, async () => {
    if (isSocrata(l.url)) { const r = await querySocrata(l.url, box, max); return { records: normalizeArcGIS(l, r.features, r.info, box), truncated: r.truncated }; }
    const ask = (limit: boolean) => fetchJson(`${l.url}/query?${new URLSearchParams({ where: filter(l), ...inBox(box), outFields: (inventoryFields(l.id) ?? l.ask)?.join(',') ?? '*', returnGeometry: 'true', outSR: '4326', ...(limit ? { resultRecordCount: String(max) } : {}) })}`, {}, 8_000_000, ms, 0) as Promise<Answer>;
    let d = await ask(true);
    if (d.error) d = await ask(false); // older servers refuse a record limit
    if (d.error) throw new Error(d.error.message ?? 'service error');
    const f = d.fields ?? [];
    return { records: normalizeArcGIS(l, d.features ?? [], { oid: d.objectIdFieldName ?? f.find((x) => x.type === 'esriFieldTypeOID')?.name, dates: new Set(f.filter((x) => x.type === 'esriFieldTypeDate').map((x) => x.name)) }, box), truncated: !!d.exceededTransferLimit };
  });
}
