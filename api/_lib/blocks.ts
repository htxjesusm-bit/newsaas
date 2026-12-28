/**
 * What is known about the census block of an address: the companies that offer wired phone, cable and fiber service there
 * (FCC National Broadband Map filings) and when the homes around it were built and how they are heated (Census Bureau
 * survey). Two small files made by scripts/build-address-snapshots.py. Service at an address is not a line on a map:
 * nothing here says where a cable runs.
 */
import { readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import { page, pathFor, readIndex, type PageIndex } from './usSnapshots.js';

/** The archive asks to be cited: Hasan, Nabi and Wen, "The National Broadband Map Archive", 2025, https://broadband.cs.vt.edu. */
export const SERVICE_SOURCE = 'Federal Communications Commission (through the National Broadband Map Archive, Virginia Tech)';

class Reader {
  constructor(private b: Buffer, public at = 0) {}
  next(): number { let n = 0, m = 1; for (;;) { const x = this.b[this.at++]; if (x === undefined) throw new Error('Incomplete block data'); n += (x & 127) * m; if (x < 128) return n; m *= 128; } }
  byte(): number { return this.b[this.at++]; }
  list(n: number): number[] { return Array.from({ length: n }, () => this.next()); }
}

type ServiceIndex = PageIndex & { blocks: number; companies: string[] };
let service: Promise<ServiceIndex> | null = null;
const serviceIndex = () => (service ??= (readIndex('service-blocks') as Promise<ServiceIndex>).catch((e) => { service = null; throw e; }));

export async function serviceRecords() { const i = await serviceIndex(); return { count: i.count, blocks: i.blocks, companies: i.companies.length, asOf: i.date }; }

/** Addresses the company reports service at, in this block, by kind of wire. */
export interface Company { name: string; copper: number; cable: number; fiber: number }
const KIND = ['copper', 'cable', 'fiber'] as const;
export async function companiesAt(block: string): Promise<{ asOf: string; companies: Company[] }> {
  if (!/^\d{15}$/.test(block)) throw new Error('Not a census block');
  const idx = await serviceIndex(), data = await page(idx, Number(block.slice(0, 5))), none = { asOf: idx.date, companies: [] };
  if (!data) return none;
  const r = new Reader(data), names = r.list(r.next()), sets = Array.from({ length: r.next() }, () => r.list(r.next())), n = r.next(), want = Number(block.slice(5));
  let at = -1, last = 0;
  for (let i = 0; i < n; i++) { last += r.next(); if (last === want) at = i; }
  if (at < 0) return none;
  const which = r.list(n), top = r.list(n);
  for (let i = 0; i < at; i++) r.list(sets[which[i]].length);
  const by = new Map<string, Company>();
  for (const v of sets[which[at]]) {
    const name = idx.companies[names[Math.floor(v / 3)]], c = by.get(name) ?? { name, copper: 0, cable: 0, fiber: 0 };
    c[KIND[v % 3]] += top[at] - r.next();
    by.set(name, c);
  }
  const all = (c: Company) => c.copper + c.cable + c.fiber;
  return { asOf: idx.date, companies: [...by.values()].sort((a, b) => all(b) - all(a) || a.name.localeCompare(b.name)) };
}

/** Median year the homes were built (1939 stands for "1939 or earlier") and the share heated by each fuel, in percent. */
export interface Homes { years: string; built?: number; homes: number; gas: number; bottled: number; electric: number; oil: number }
let survey: Promise<{ years: string; keys: Float64Array; year: Uint8Array; homes: Uint32Array; share: Uint8Array[] }> | null = null;
async function readSurvey() {
  const b = inflateSync(await readFile(pathFor('homes')), { maxOutputLength: 16_000_000 }), size = b.readUInt32LE();
  const head = JSON.parse(b.subarray(4, 4 + size).toString()) as { version: number; name: string; count: number; years: string }, n = head.count;
  if (head.version !== 1 || head.name !== 'homes' || !n) throw new Error('Invalid homes file');
  const r = new Reader(b, 4 + size), keys = new Float64Array(n);
  for (let i = 0, last = 0; i < n; i++) keys[i] = last += r.next();
  const year = Uint8Array.from({ length: n }, () => r.byte()), homes = Uint32Array.from({ length: n }, () => r.next()), share = [0, 1, 2, 3].map(() => Uint8Array.from({ length: n }, () => r.byte()));
  return { years: head.years, keys, year, homes, share };
}
export async function homesAt(block: string): Promise<Homes | null> {
  const s = await (survey ??= readSurvey().catch((e) => { survey = null; throw e; }));
  const group = block.slice(0, 12), key = Number(group.startsWith('09') ? `09000${group.slice(5)}` : group);
  let lo = 0, hi = s.keys.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (s.keys[mid] < key) lo = mid + 1; else hi = mid; }
  if (s.keys[lo] !== key) return null;
  const [gas, bottled, electric, oil] = s.share.map((x) => x[lo]);
  return { years: s.years, built: s.year[lo] ? 1900 + s.year[lo] : undefined, homes: s.homes[lo], gas, bottled, electric, oil };
}
