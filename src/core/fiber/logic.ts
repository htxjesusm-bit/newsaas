import type { Cable, FiberData, NetNode, Splice, StrandEnd, StrandState } from './types';

/** TIA-598 style 12-color sequence. Always confirm against the cable manufacturer datasheet. */
export const FIBER_COLORS = [
  { name: 'Blue', hex: '#1d4ed8' }, { name: 'Orange', hex: '#f97316' }, { name: 'Green', hex: '#16a34a' },
  { name: 'Brown', hex: '#7c4a21' }, { name: 'Slate', hex: '#64748b' }, { name: 'White', hex: '#ffffff' },
  { name: 'Red', hex: '#dc2626' }, { name: 'Black', hex: '#111827' }, { name: 'Yellow', hex: '#eab308' },
  { name: 'Violet', hex: '#7c3aed' }, { name: 'Rose', hex: '#f472b6' }, { name: 'Aqua', hex: '#06b6d4' },
] as const;
export const COLOR_NOTE = 'Standard 12-color sequence (TIA-598 style). Tube and ribbon marking varies by manufacturer, so confirm against the cable datasheet before splicing.';

export const strandColor = (n: number) => FIBER_COLORS[(n - 1) % 12];
export const tubeOf = (n: number) => Math.floor((n - 1) / 12) + 1;
export const tubeColor = (tube: number) => FIBER_COLORS[(tube - 1) % 12];
export const strandLabel = (n: number) => `${n} · T${tubeOf(n)} ${tubeColor(tubeOf(n)).name} / ${strandColor(n).name}`;

export const STRAND_STATE: Record<StrandState | 'unrecorded', { label: string; tone: 'success' | 'info' | 'danger' | 'neutral' | 'warning' }> = {
  used: { label: 'Used', tone: 'info' },
  reserved: { label: 'Reserved', tone: 'warning' },
  damaged: { label: 'Damaged', tone: 'danger' },
  available: { label: 'Available', tone: 'success' },
  unrecorded: { label: 'Not recorded', tone: 'neutral' },
};

export const cableById = (d: FiberData, id: string) => d.cables.find((c) => c.id === id);
export const nodeById = (d: FiberData, id?: string) => (id ? d.nodes.find((n) => n.id === id) : undefined);

const isStrand = (b: Splice['b']): b is StrandEnd => 'cableId' in b;

/** Splices in which this strand appears, from either side. */
export function splicesFor(d: FiberData, cableId: string, strand: number) {
  return d.splices.filter((s) => (s.a.cableId === cableId && s.a.strand === strand) || (isStrand(s.b) && s.b.cableId === cableId && s.b.strand === strand));
}

export interface StrandView { strand: number; state: StrandState | 'unrecorded'; assignment?: string; source: string; spliced: boolean }

/** Strand state comes only from a recorded strand entry or a splice record. Anything else is "Not recorded". */
export function strandViews(d: FiberData, cable: Cable): StrandView[] {
  const rec = new Map(d.strands.filter((s) => s.cableId === cable.id).map((s) => [s.strand, s]));
  return Array.from({ length: cable.fiberCount }, (_, i) => {
    const strand = i + 1;
    const spliced = splicesFor(d, cable.id, strand).length > 0;
    const r = rec.get(strand);
    if (r) return { strand, state: r.state, assignment: r.assignment, source: `Strand record, ${r.by}`, spliced };
    if (spliced) return { strand, state: 'used', source: 'Implied by splice record', spliced };
    return { strand, state: 'unrecorded', source: 'No record', spliced };
  });
}

export function capacity(d: FiberData, cable: Cable) {
  const v = strandViews(d, cable);
  const n = (s: StrandView['state']) => v.filter((x) => x.state === s).length;
  return { total: cable.fiberCount, used: n('used'), reserved: n('reserved'), damaged: n('damaged'), available: n('available'), unrecorded: n('unrecorded') };
}

export interface Hop {
  cable: Cable;
  strand: number;
  /** Node reached at the end of this hop, if documented. */
  node?: NetNode;
  splice?: Splice;
}
export interface Trace {
  hops: Hop[];
  /** Why the documented path stops. */
  end: string;
  /** Names of GIS features along the path, for display on the map. */
  gisNames: string[];
}

/**
 * Follows recorded splices only. The trace never guesses a connection: when a record is missing it stops
 * and says why. Direction: from the start strand we move toward the cable's destination node.
 */
export function traceStrand(d: FiberData, start: StrandEnd, towards: 'dest' | 'origin' = 'dest'): Trace {
  const hops: Hop[] = [];
  const seen = new Set<string>();
  let cur: StrandEnd = start;
  let dir = towards;
  let end = 'Documented path ends here.';
  for (let guard = 0; guard < 40; guard++) {
    const cable = cableById(d, cur.cableId);
    if (!cable) { end = 'A referenced cable is missing from the records.'; break; }
    const key = `${cable.id}:${cur.strand}`;
    if (seen.has(key)) { end = 'Stopped: the records loop back to a strand already traced.'; break; }
    seen.add(key);
    const nodeId = dir === 'dest' ? cable.destNodeId : cable.originNodeId;
    const node = nodeById(d, nodeId);
    const hop: Hop = { cable, strand: cur.strand, node };
    hops.push(hop);
    if (cur.strand > cable.fiberCount) { end = `Strand ${cur.strand} exceeds this cable’s ${cable.fiberCount}-fiber count. Record needs correction.`; break; }
    if (!node) { end = `No ${dir === 'dest' ? 'destination' : 'origin'} node is documented for ${cable.name}${(dir === 'dest' ? cable.destNote : cable.originNote) ? ` (${dir === 'dest' ? cable.destNote : cable.originNote})` : ''}.`; break; }
    const sp = d.splices.find((s) => s.nodeId === node.id && ((s.a.cableId === cable.id && s.a.strand === cur.strand) || (isStrand(s.b) && s.b.cableId === cable.id && s.b.strand === cur.strand)));
    if (!sp) { end = `No splice or termination is recorded for strand ${cur.strand} at ${node.name}.`; break; }
    hop.splice = sp;
    const other: StrandEnd | { termination: string } = sp.a.cableId === cable.id && sp.a.strand === cur.strand ? sp.b : sp.a;
    if (!isStrand(other)) { end = `Terminates at ${other.termination} (${node.name}).`; break; }
    const next = cableById(d, other.cableId);
    if (!next) { end = 'The spliced cable is missing from the records.'; break; }
    dir = next.originNodeId === node.id ? 'dest' : next.destNodeId === node.id ? 'origin' : 'dest';
    if (next.originNodeId !== node.id && next.destNodeId !== node.id) { hops.push({ cable: next, strand: other.strand }); end = `${next.name} is spliced at ${node.name}, but that node is not recorded as one of its ends.`; break; }
    cur = other;
  }
  const gisNames = hops.flatMap((h) => [h.cable.gisName, h.node?.gisName]).filter((x): x is string => !!x);
  return { hops, end, gisNames: [...new Set(gisNames)] };
}

export interface SearchHit { kind: 'Cable' | 'Closure / node' | 'Strand' | 'Test' | 'Note'; title: string; sub: string; to: string }

/** Technical search across cable IDs, strand numbers ("144-01 #12"), nodes, tests and notes. */
export function searchFiber(d: FiberData, q: string): SearchHit[] {
  const t = q.trim().toLowerCase();
  if (!t) return [];
  const hits: SearchHit[] = [];
  const strandQ = /^(.*?)[\s#:]+(\d{1,3})$/.exec(t);
  for (const c of d.cables) {
    if ([c.name, c.manufacturer, c.model, c.owner, c.cableType].join(' ').toLowerCase().includes(t)) hits.push({ kind: 'Cable', title: c.name, sub: `${c.fiberCount}F · ${c.manufacturer} ${c.model}`, to: `/fiber/cables/${c.id}` });
    if (strandQ && c.name.toLowerCase().includes(strandQ[1].trim()) && Number(strandQ[2]) <= c.fiberCount) {
      const n = Number(strandQ[2]);
      hits.push({ kind: 'Strand', title: `${c.name} strand ${n}`, sub: strandLabel(n), to: `/fiber/cables/${c.id}?tab=strands&strand=${n}` });
    }
    for (const a of d.strands.filter((s) => s.cableId === c.id && s.assignment?.toLowerCase().includes(t))) hits.push({ kind: 'Strand', title: `${c.name} strand ${a.strand}`, sub: `Assigned: ${a.assignment}`, to: `/fiber/cables/${c.id}?tab=strands&strand=${a.strand}` });
  }
  for (const n of d.nodes) if ([n.name, n.model, n.location, n.kind].join(' ').toLowerCase().includes(t)) hits.push({ kind: 'Closure / node', title: n.name, sub: `${n.kind} · ${n.location}`, to: `/fiber/closures/${n.id}` });
  for (const x of d.tests) {
    const c = cableById(d, x.cableId);
    if ([c?.name, x.technician, x.type, x.strands].join(' ').toLowerCase().includes(t)) hits.push({ kind: 'Test', title: `${x.type} on ${c?.name ?? 'cable'}`, sub: `${x.date} · ${x.technician}`, to: '/fiber/testing' });
  }
  for (const c of d.cables) for (const e of c.installRecords) if (e.text.toLowerCase().includes(t)) hits.push({ kind: 'Note', title: c.name, sub: e.text, to: `/fiber/cables/${c.id}?tab=history` });
  for (const n of d.nodes) for (const e of n.history) if (e.text.toLowerCase().includes(t)) hits.push({ kind: 'Note', title: n.name, sub: e.text, to: `/fiber/closures/${n.id}?tab=history` });
  return hits;
}
