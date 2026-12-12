import { diff, fromRows, toRows, type Diff, type Row } from './collections';
import type { DashboardData } from './types';

/** Storage key prefix for everything this app keeps in the browser. */
export const STORAGE_PREFIX = 'app.';

export interface Transport {
  upsert(rows: Row[]): Promise<void>;
  remove(collection: string, ids: string[]): Promise<void>;
}

/** Thrown by a transport when the server refused the change (permission, validation). Not retried. */
export class RejectedError extends Error {}

export type SyncStatus = 'saved' | 'saving' | 'offline' | 'error';
export interface SyncState { status: SyncStatus; pending: number; message?: string }

type Op = { kind: 'upsert'; row: Row } | { kind: 'delete'; collection: string; id: string };
const k = (collection: string, id: string) => `${collection}\u0000${id}`;

/**
 * Persistent, ordered-by-key write queue for one company and user. Edits are applied locally at once and
 * survive reloads and loss of connectivity; they are sent when the server is reachable.
 * The latest change to a record replaces any earlier unsent change to the same record.
 */
export class Outbox {
  private ops = new Map<string, Op>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private state: SyncState = { status: 'saved', pending: 0 };

  constructor(
    readonly storageKey: string,
    private transport: Transport,
    private onState: (s: SyncState) => void,
    private onRejected: (message: string, rows: string[]) => void,
    private storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null = typeof localStorage === 'undefined' ? null : localStorage,
  ) {
    try {
      const saved = JSON.parse(this.storage?.getItem(storageKey) ?? '[]') as [string, Op][];
      this.ops = new Map(saved);
    } catch { this.ops = new Map(); }
    this.emit(this.ops.size ? 'saving' : 'saved');
  }

  get pending() { return this.ops.size; }

  /** Unsent changes, applied over freshly loaded server data so offline edits are not lost on reload. */
  overlay(d: DashboardData, empty: () => DashboardData): DashboardData {
    if (!this.ops.size) return d;
    const rows = new Map(toRows(d).map((r) => [k(r.collection, r.id), r]));
    for (const [key, op] of this.ops) {
      if (op.kind === 'upsert') rows.set(key, op.row); else rows.delete(key);
    }
    return fromRows(empty(), [...rows.values()]);
  }

  enqueue(change: Diff) {
    for (const row of change.upserts) this.ops.set(k(row.collection, row.id), { kind: 'upsert', row });
    for (const d of change.deletes) this.ops.set(k(d.collection, d.id), { kind: 'delete', ...d });
    if (!change.upserts.length && !change.deletes.length) return;
    this.persist();
    void this.flush();
  }

  /** Convenience: queue whatever changed between two versions of the data. */
  track(prev: DashboardData, next: DashboardData) { if (prev !== next) this.enqueue(diff(prev, next)); }

  private running: Promise<void> | null = null;

  /** Sends everything queued. Concurrent calls share the same in-flight run. */
  flush(): Promise<void> {
    if (!this.ops.size) { this.emit('saved'); return Promise.resolve(); }
    this.running ??= this.run().finally(() => { this.running = null; });
    return this.running;
  }

  private async run() {
    try {
      while (this.ops.size) {
        this.emit('saving');
        const batch = [...this.ops.entries()];
        const ups = batch.filter(([, o]) => o.kind === 'upsert') as [string, Extract<Op, { kind: 'upsert' }>][];
        const dels = batch.filter(([, o]) => o.kind === 'delete') as [string, Extract<Op, { kind: 'delete' }>][];
        for (let i = 0; i < ups.length; i += 200) await this.send(ups.slice(i, i + 200), (part) => this.transport.upsert(part.map(([, o]) => o.row)));
        const byCol = new Map<string, [string, Extract<Op, { kind: 'delete' }>][]>();
        for (const e of dels) byCol.set(e[1].collection, [...(byCol.get(e[1].collection) ?? []), e]);
        for (const [col, list] of byCol) await this.send(list, (part) => this.transport.remove(col, part.map(([, o]) => o.id)));
      }
      this.emit('saved');
    } catch (e) {
      this.emit('offline', e instanceof Error ? e.message : undefined);
      this.retryLater();
    }
  }

  /** Sends a group; on rejection retries one by one so a single bad row does not block the rest. */
  private async send<T extends [string, Op]>(part: T[], fn: (p: T[]) => Promise<void>) {
    try {
      await fn(part);
      this.settle(part);
    } catch (e) {
      if (!(e instanceof RejectedError)) throw e;
      if (part.length === 1) {
        this.settle(part);
        this.onRejected(e.message, part.map(([key]) => key.replace('\u0000', ':')));
        return;
      }
      for (const one of part) await this.send([one], fn);
    }
  }

  /** Removes sent ops unless the record was changed again while the request was in flight. */
  private settle(part: [string, Op][]) {
    for (const [key, op] of part) if (this.ops.get(key) === op) this.ops.delete(key);
    this.persist();
  }

  private retryLater() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, 15_000);
  }

  private persist() {
    try {
      if (this.ops.size) this.storage?.setItem(this.storageKey, JSON.stringify([...this.ops.entries()]));
      else this.storage?.removeItem(this.storageKey);
    } catch { /* storage full or unavailable: changes stay in memory until sent */ }
  }

  private emit(status: SyncStatus, message?: string) {
    this.state = { status, pending: this.ops.size, message };
    this.onState(this.state);
  }

  dispose() { if (this.timer) clearTimeout(this.timer); }
}

/** Browser keys that can hold company data; cleared on sign-out (shared devices). */
export function clearLocalCompanyData(storage: Storage = localStorage) {
  for (const key of Object.keys(storage)) {
    if (key.startsWith(`${STORAGE_PREFIX}outbox.`) || key.startsWith(`${STORAGE_PREFIX}draft.`) || key.startsWith(`${STORAGE_PREFIX}mapviews.`)) storage.removeItem(key);
  }
}

export const pendingChanges = (storage: Storage = localStorage) =>
  Object.keys(storage).filter((key) => key.startsWith(`${STORAGE_PREFIX}outbox.`)).reduce((n, key) => {
    try { return n + (JSON.parse(storage.getItem(key) ?? '[]') as unknown[]).length; } catch { return n; }
  }, 0);
