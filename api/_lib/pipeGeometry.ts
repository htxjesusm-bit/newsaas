/**
 * Whether a layer really holds pipes: mapped lines with geographic coordinates, not a name. A service area, a district
 * boundary or a water availability map is never a main, whatever its title says, including when its outline is
 * published as lines. Every water, sewer and storm line layer passes this before it is listed.
 */
export interface PipeSample { geometry?: { paths?: number[][][]; rings?: unknown; x?: number } | null; attributes?: Record<string, unknown> | null }
export interface PipeCheck {
  ok: boolean; reason: string;
  /** Records read, those that are lines with length, and vertices per line (median). */
  sampled: number; lines: number; vertices: number;
  /** Median length in metres of one path (a whole network saved as one record is many paths); share of lines that close on themselves, as boundaries do. */
  medianM: number; closed: number;
  /** Share of records stating a diameter, size or material. */
  facts: number;
  /** A real vertex from the middle record, [longitude, latitude]. */
  at?: [number, number];
}

const FACT = /diam|(^|_)size|pipe_?siz|mater|matl|mtrl|width/i;
const filled = (v: unknown) => v !== null && v !== undefined && !/^\s*(0|0\.0+|unk(nown)?|n\/?a|null|none)?\s*$/i.test(String(v));
const metres = (a: number[], b: number[]) => { const k = Math.PI / 180, y = (b[1] - a[1]) * k, x = (b[0] - a[0]) * k * Math.cos(((a[1] + b[1]) / 2) * k); return Math.hypot(x, y) * 6_371_000; };
const median = (v: number[]) => (v.length ? [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] : 0);

/** @param geometryType what the publisher's layer definition states. @param sample records read in WGS 84. */
export function checkPipes(geometryType: string | undefined, sample: PipeSample[]): PipeCheck {
  const none = { sampled: sample.length, lines: 0, vertices: 0, medianM: 0, closed: 0, facts: 0 };
  if (geometryType !== 'esriGeometryPolyline') return { ok: false, reason: `not line geometry (${geometryType ?? 'none'})`, ...none };
  if (!sample.length) return { ok: false, reason: 'no record returned', ...none };
  const read = sample.flatMap((s) => {
    const paths = (s.geometry?.paths ?? []).filter((p) => p.length > 1 && p.every((v) => Number.isFinite(v[0]) && Number.isFinite(v[1]) && Math.abs(v[0]) <= 180 && Math.abs(v[1]) <= 90));
    const parts = paths.map((p) => p.slice(1).reduce((m, v, i) => m + metres(p[i], v), 0)), len = parts.reduce((n, l) => n + l, 0);
    if (len < 0.05) return [];
    const first = paths[0][0], last = paths[paths.length - 1].at(-1)!;
    return [{ len, parts, n: paths.reduce((m, p) => m + p.length, 0), loop: len > 200 && metres(first, last) < 1, at: first }];
  });
  const facts = sample.filter((s) => Object.entries(s.attributes ?? {}).some(([k, v]) => FACT.test(k) && filled(v))).length / sample.length;
  const mid = read[Math.floor(read.length / 2)];
  const out = { sampled: sample.length, lines: read.length, vertices: median(read.map((r) => r.n)), medianM: Math.round(median(read.flatMap((r) => r.parts)) * 10) / 10, closed: read.length ? read.filter((r) => r.loop).length / read.length : 0, facts, ...(mid ? { at: [mid.at[0], mid.at[1]] as [number, number] } : {}) };
  if (read.length < sample.length / 2) return { ok: false, reason: 'most records have no line geometry', ...out };
  if (out.closed > 0.3) return { ok: false, reason: 'lines close on themselves: boundaries, not pipes', ...out };
  if (out.medianM > 5000 && facts < 0.2) return { ok: false, reason: 'lines kilometres long with no size or material: not street pipes', ...out };
  return { ok: true, reason: 'pipe lines with coordinates', ...out };
}
