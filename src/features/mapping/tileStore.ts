import type { TileResult } from '@/core/gis/reference';

/**
 * Browser copy of public reference tiles (IndexedDB), so revisiting an area draws at once instead of waiting for the
 * network. Only public records are kept here: never a company's own GIS Cloud data.
 *
 * Each entry keeps the server's TileResult unchanged, including fetchedAt (when the records were retrieved from the
 * publisher), so a copy never looks newer than it is. Entries past their freshness window are still drawn while a
 * fresh copy is requested. Entries older than MAX_AGE are deleted.
 */
export interface StoredTile { r: TileResult; ov: boolean; at: number }

const DB = 'ractify-gis-tiles';
const STORE = 'tiles';
/** Raised to 2 on 2026-12-17: older copies held King County's wastewater laterals as storm pipes. */
const VERSION = 2;
const MAX_AGE = 7 * 24 * 3600_000;
const MAX_ENTRIES = 5000;

/** How long a browser copy is used without asking the server again, by source class. */
export const FRESH_MS: Record<string, number> = { official_record: 12 * 3600_000, regional_dataset: 12 * 3600_000, discovered: 3 * 3600_000, community: 3600_000 };
export const freshFor = (cls: string) => FRESH_MS[cls] ?? 3600_000;

let opening: Promise<IDBDatabase | null> | null = null;
function open(): Promise<IDBDatabase | null> {
  if (opening) return opening;
  opening = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    let req: IDBOpenDBRequest;
    try { req = indexedDB.open(DB, VERSION); } catch { return resolve(null); }
    req.onupgradeneeded = () => { if (req.result.objectStoreNames.contains(STORE)) req.result.deleteObjectStore(STORE); const s = req.result.createObjectStore(STORE); s.createIndex('at', 'at'); };
    req.onsuccess = () => { const db = req.result; resolve(db); void prune(db); };
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
  return opening;
}

/** Deletes entries older than MAX_AGE, then the oldest beyond MAX_ENTRIES. */
async function prune(db: IDBDatabase) {
  await new Promise<void>((done) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const idx = tx.objectStore(STORE).index('at');
      idx.openCursor(IDBKeyRange.upperBound(Date.now() - MAX_AGE)).onsuccess = (e) => { const c = (e.target as IDBRequest<IDBCursorWithValue | null>).result; if (c) { c.delete(); c.continue(); } };
      tx.oncomplete = () => done(); tx.onerror = () => done(); tx.onabort = () => done();
    } catch { done(); }
  });
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const s = tx.objectStore(STORE);
    const count = s.count();
    count.onsuccess = () => {
      let extra = count.result - MAX_ENTRIES;
      if (extra <= 0) return;
      s.index('at').openCursor().onsuccess = (e) => { const c = (e.target as IDBRequest<IDBCursorWithValue | null>).result; if (c && extra-- > 0) { c.delete(); c.continue(); } };
    };
  } catch { /* best effort */ }
}

/** Stored tiles for these keys (missing keys are simply absent). Never throws. */
export async function getTiles(keys: string[]): Promise<Map<string, StoredTile>> {
  const out = new Map<string, StoredTile>();
  const db = await open();
  if (!db || !keys.length) return out;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readonly');
      const s = tx.objectStore(STORE);
      for (const k of keys) { const r = s.get(k); r.onsuccess = () => { const v = r.result as StoredTile | undefined; if (v && v.r && Array.isArray(v.r.records)) out.set(k, v); }; }
      tx.oncomplete = () => resolve(out); tx.onerror = () => resolve(out); tx.onabort = () => resolve(out);
    } catch { resolve(out); }
  });
}

const queue = new Map<string, StoredTile>();
let flushing: ReturnType<typeof setTimeout> | null = null;
/** Queues tiles for writing; written together shortly after, off the critical path. Error answers are not kept. */
export function putTile(key: string, r: TileResult, ov: boolean) {
  if (r.error || key.startsWith('gc:')) return;
  queue.set(key, { r: { records: r.records, truncated: r.truncated, fetchedAt: r.fetchedAt }, ov, at: Date.now() });
  if (flushing) return;
  flushing = setTimeout(async () => {
    flushing = null;
    const batch = [...queue]; queue.clear();
    const db = await open();
    if (!db) return;
    try { const tx = db.transaction(STORE, 'readwrite'); const s = tx.objectStore(STORE); for (const [k, v] of batch) s.put(v, k); } catch { /* storage full or unavailable */ }
  }, 400);
}
