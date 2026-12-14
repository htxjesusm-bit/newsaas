/**
 * Conflation: finds records from different sources that may describe the same asset, measures how well they agree
 * (position, shape, overlap, size, material, dates) and stores each pair as a reviewable match. Source records are
 * never edited, merged away or deleted; a unified view is built from confirmed and probable matches while every
 * source record stays as published. Deterministic rules decide the relation; AI may add a written assessment to a
 * pair, but it never confirms a match or turns a record into a verified location.
 */
import type { Db } from '../gisStore.js';
import { enqueue, type Job, type JobContext, type JobOutcome } from './jobs.js';

export type Relation = 'same_asset_probable' | 'partial_overlap' | 'parallel_nearby' | 'attribute_conflict';
export interface Candidate {
  a_layer: string; a_id: string; b_layer: string; b_id: string; category: string; geometry: string;
  distance_m: number; hausdorff_m: number | null; overlap_ratio: number | null; a_length_m?: number | null; b_length_m?: number | null;
  a_attributes: Record<string, string>; b_attributes: Record<string, string>; a_updated: string | null; b_updated: string | null;
  a_class?: string; b_class?: string; a_agency?: string; b_agency?: string;
}
export interface PairResult { relation: Relation; score: number; agree: Record<string, string>; conflict: Record<string, string[]>; newer: 'a' | 'b' | null }

const pick = (a: Record<string, string>, re: RegExp) => Object.entries(a).find(([k]) => re.test(k))?.[1];
/** Size in inches from values like "8 in", "8", '8"', "12 IN". */
export const inches = (v?: string) => { const m = /(\d+(?:\.\d+)?)/.exec(v ?? ''); const n = m ? Number(m[1]) : NaN; return Number.isFinite(n) && n > 0 && n < 400 ? n : null; };
const MATERIAL: [RegExp, string][] = [
  [/^(pvc|c-?900|c-?905|polyvinyl)/, 'PVC'], [/^(di|dip|ductile)/, 'ductile iron'], [/^(ci|cip|cast)/, 'cast iron'], [/^(ac|acp|asbestos)/, 'asbestos cement'],
  [/^(hdpe|pe|poly(ethylene)?)$/, 'polyethylene'], [/^(vcp|vc|clay|vitrified)/, 'vitrified clay'], [/^(rcp|rc|reinforced|concrete|cp|pcc)/, 'concrete'],
  [/^(stl|steel|st)$/, 'steel'], [/^(cu|copper)/, 'copper'], [/^(brick)/, 'brick'],
];
export const material = (v?: string) => {
  const t = (v ?? '').trim().toLowerCase();
  if (!t || /^(unk|unknown|other|n\/?a|none|\?)/.test(t)) return null;
  return MATERIAL.find(([re]) => re.test(t))?.[1] ?? t;
};

/** Deterministic classification of one candidate pair. Returns null when the pair is not worth recording. */
export function classifyPair(c: Candidate): PairResult | null {
  const agree: Record<string, string> = {}; const conflict: Record<string, string[]> = {};
  const da = inches(pick(c.a_attributes, /diam|^size|width/i)), db = inches(pick(c.b_attributes, /diam|^size|width/i));
  if (da && db) { if (Math.abs(da - db) <= 0.5) agree.size = `${da} in`; else conflict.size = [`${da} in`, `${db} in`]; }
  const ma = material(pick(c.a_attributes, /material|matl/i)), mb = material(pick(c.b_attributes, /material|matl/i));
  if (ma && mb) { if (ma === mb) agree.material = ma; else conflict.material = [ma, mb]; }
  const oa = pick(c.a_attributes, /^(owner|operator)/i), ob = pick(c.b_attributes, /^(owner|operator)/i);
  if (oa && ob) { if (oa.trim().toLowerCase() === ob.trim().toLowerCase()) agree.owner = oa; else conflict.owner = [oa, ob]; }

  let relation: Relation; let score: number;
  if (c.hausdorff_m === null || c.overlap_ratio === null) { // points
    if (c.distance_m <= 3) { relation = 'same_asset_probable'; score = 1 - c.distance_m / 6; }
    else if (c.distance_m <= 6) { relation = 'parallel_nearby'; score = 0.3; }
    else return null;
  } else {
    const h = c.hausdorff_m, o = c.overlap_ratio;
    const la = c.a_length_m ?? null, lb = c.b_length_m ?? null;
    const shorter = la !== null && lb !== null ? Math.min(la, lb) : null;
    const lengthRatio = la && lb ? Math.max(la, lb) / Math.min(la, lb) : 1;
    // Length the two lines actually share. Segments that only meet at a junction share a few meters at most.
    const sharedM = shorter !== null ? o * shorter : null;
    // A short segment next to its collinear neighbor lies wholly inside the buffer, so shape must also agree closely
    // relative to the segment's own length.
    const shapeTol = shorter !== null ? Math.min(12, Math.max(3, shorter * 0.4)) : 12;
    if (h <= shapeTol && o >= 0.8 && lengthRatio <= 2) { relation = 'same_asset_probable'; score = o * (1 - Math.min(h / 12, 1) * 0.5); }
    else if (o >= 0.3 && (sharedM === null || sharedM >= 20)) { relation = 'partial_overlap'; score = o * 0.6; }
    else if (c.distance_m <= 5 && (sharedM === null || sharedM >= 20)) { relation = 'parallel_nearby'; score = 0.2; }
    else return null;
  }
  if (relation !== 'parallel_nearby' && (conflict.size || conflict.material)) relation = 'attribute_conflict';
  const ta = c.a_updated ? Date.parse(c.a_updated) : NaN, tb = c.b_updated ? Date.parse(c.b_updated) : NaN;
  const newer = Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb ? (ta > tb ? 'a' : 'b') : null;
  return { relation, score: Math.round(score * 1000) / 1000, agree, conflict, newer };
}

/** conflate_area: payload { bbox } matches one area; payload { layerId } splits that layer's extent into areas. */
export async function conflateJob(job: Job, { db }: JobContext): Promise<JobOutcome> {
  if (job.payload.layerId) {
    const { data: s } = await db.from('public_gis_sources').select('extent').eq('layer_id', String(job.payload.layerId)).maybeSingle();
    const e = s?.extent as number[] | null;
    if (!e || e.length !== 4) return { status: 'done', result: { skipped: 'no extent' } };
    const step = 0.05; let n = 0;
    for (let x = Math.floor(e[0] / step) * step; x < e[2] && n < 2000; x += step)
      for (let y = Math.floor(e[1] / step) * step; y < e[3] && n < 2000; y += step) {
        const b = [x, y, x + step, y + step].map((v) => Math.round(v * 1000) / 1000);
        await enqueue(db, 'conflate_area', `conflate:${b.join(',')}`, { bbox: b }, { priority: 8 }); n++;
      }
    return { status: 'done', result: { areas: n } };
  }
  const b = job.payload.bbox as number[];
  if (!Array.isArray(b) || b.length !== 4 || b[2] - b[0] > 0.2 || b[3] - b[1] > 0.2) return { status: 'done', result: { skipped: 'bad or too large area' } };
  const MAX = 5000;
  const { data, error } = await db.rpc!('gis_match_candidates', { west: b[0], south: b[1], east: b[2], north: b[3], buffer_m: 12, max_pairs: MAX });
  if (error) throw new Error(`Matching failed: ${error.message}`);
  // Too dense to finish in one pass: split into quarters (down to about 300 m) so no pair is missed.
  if ((data ?? []).length >= MAX && b[2] - b[0] > 0.003) {
    const mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2;
    for (const q of [[b[0], b[1], mx, my], [mx, b[1], b[2], my], [b[0], my, mx, b[3]], [mx, my, b[2], b[3]]]) {
      const r = q.map((v) => Math.round(v * 1e6) / 1e6);
      await enqueue(db, 'conflate_area', `conflate:${r.join(',')}`, { bbox: r }, { priority: 8 });
    }
    return { status: 'done', result: { split: true, candidates: MAX } };
  }
  const rows = ((data ?? []) as Candidate[]).flatMap((c) => {
    const r = classifyPair(c);
    return r ? [{ a_layer: c.a_layer, a_id: c.a_id, b_layer: c.b_layer, b_id: c.b_id, category: c.category, relation: r.relation, distance_m: c.distance_m, hausdorff_m: c.hausdorff_m,
      overlap_ratio: c.overlap_ratio, attr_agree: r.agree, attr_conflict: r.conflict, newer_side: r.newer, score: r.score, updated_at: new Date().toISOString() }] : [];
  });
  for (let i = 0; i < rows.length; i += 500) {
    // Measurements are refreshed; status, reviewer and AI notes are left as they were.
    const { error: e2 } = await db.from('gis_feature_matches').upsert(rows.slice(i, i + 500), { onConflict: 'a_layer,a_id,b_layer,b_id' });
    if (e2) throw new Error(`Could not store matches: ${e2.message}`);
  }
  return { status: 'done', result: { candidates: (data ?? []).length, stored: rows.length } };
}

/** Unified view of one record: the groups it belongs to through confirmed or probable matches (rejected ones excluded). */
export async function matchesFor(db: Db, layer: string, id: string) {
  const [a, b] = await Promise.all([
    db.from('gis_feature_matches').select('*').eq('a_layer', layer).eq('a_id', id).neq('status', 'rejected').limit(50),
    db.from('gis_feature_matches').select('*').eq('b_layer', layer).eq('b_id', id).neq('status', 'rejected').limit(50),
  ]);
  return [...(a.data ?? []), ...(b.data ?? [])];
}
