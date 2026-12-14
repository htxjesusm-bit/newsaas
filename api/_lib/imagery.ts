/**
 * Pole and junction-box detections from a licensed street-level imagery provider.
 *
 * Configured by environment variables (server only):
 *   IMAGERY_API_KEY   provider access token. Without it, detection is skipped and the app says a license is needed.
 *   IMAGERY_PROVIDER  'mapillary' (the default and the only provider implemented).
 *
 * Mapillary: GET https://graph.mapillary.com/map_features, token in the Authorization header ("OAuth <token>"),
 * bbox smaller than 0.01 square degrees per request. Map features are objects Mapillary located from several
 * images. Terms (mapillary.com/terms §11): visibly attribute Mapillary (logo and link) wherever the data is shown.
 *
 * Detections are AI-inferred: they suggest something may be there. They are never stored or shown as an asset's
 * location of record, and they carry no owner, network or material.
 */
import type { RefRecord } from './gisFetch.js';

export type BBox = [number, number, number, number];
export const MAPILLARY_URL = 'https://graph.mapillary.com/map_features';
/** Mapillary point classes requested, and how each is described. No transformer or cabinet class exists there. */
export const DETECT_CLASSES: Record<string, { layer: 'pole' | 'cabinet'; noun: string; symbol: string }> = {
  'object--support--utility-pole': { layer: 'pole', noun: 'Utility pole (detected in street imagery)', symbol: 'P' },
  'object--junction-box': { layer: 'cabinet', noun: 'Junction box (detected in street imagery)', symbol: 'J' },
};
const MAX_AREA = 0.0099; // square degrees per request (provider limit is < 0.01)
const MAX_REQUESTS = 9;

export interface ImageryStatus { configured: boolean; provider: string; message?: string }
export interface DetectResult extends ImageryStatus {
  status: 'ok' | 'needs_license' | 'too_large' | 'error' | 'unsupported_provider';
  records: RefRecord[]; requests: number; attribution?: { text: string; url: string };
}

export const NEEDS_LICENSE = 'Needs imagery license: pole and junction-box detection uses a licensed street-imagery provider. An administrator sets IMAGERY_API_KEY on the server to turn it on.';

export function imageryStatus(env: Record<string, string | undefined> = process.env): ImageryStatus {
  const provider = (env.IMAGERY_PROVIDER || 'mapillary').toLowerCase();
  if (!env.IMAGERY_API_KEY) return { configured: false, provider, message: NEEDS_LICENSE };
  if (provider !== 'mapillary') return { configured: false, provider, message: `Imagery provider "${provider}" is not supported. Set IMAGERY_PROVIDER=mapillary.` };
  return { configured: true, provider };
}

/** Splits a box into the fewest equal pieces under the provider's area limit, or null if that needs too many requests. */
export function splitBox([w, s, e, n]: BBox, maxArea = MAX_AREA, maxPieces = MAX_REQUESTS): BBox[] | null {
  const area = (e - w) * (n - s);
  if (area <= maxArea) return [[w, s, e, n]];
  const k = Math.ceil(Math.sqrt(area / maxArea));
  if (k * k > maxPieces) return null;
  const dx = (e - w) / k, dy = (n - s) / k;
  const out: BBox[] = [];
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) out.push([w + i * dx, s + j * dy, w + (i + 1) * dx, s + (j + 1) * dy]);
  return out;
}

interface MlyFeature { id: string; object_value: string; geometry?: { type: string; coordinates: [number, number] }; first_seen_at?: string; last_seen_at?: string }

export function toRecords(features: MlyFeature[]): RefRecord[] {
  const out: RefRecord[] = [];
  const seen = new Set<string>();
  for (const f of features) {
    const cls = DETECT_CLASSES[f.object_value];
    const c = f.geometry?.coordinates;
    if (!cls || !c || seen.has(f.id) || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) continue;
    seen.add(f.id);
    const a: Record<string, string> = { 'Detected class': f.object_value, 'Detection source': 'Mapillary street-level imagery (AI object detection)' };
    if (f.first_seen_at) a['First seen in imagery'] = f.first_seen_at.slice(0, 10);
    if (f.last_seen_at) a['Last seen in imagery'] = f.last_seen_at.slice(0, 10);
    out.push({
      id: `mly:${f.id}`, layer: cls.layer, noun: cls.noun, name: `${cls.noun.split(' (')[0]} ${f.id.slice(-6)}`, label: 'AI-detected, not verified', symbol: cls.symbol, a,
      g: { t: 'p', c: [c[0], c[1]] },
      e: { cls: 'ai_inferred', v: 1, ret: new Date().toISOString(), vm: 'Computer vision on crowd-sourced street imagery', acc: 'Not stated; position triangulated from photos', url: `https://www.mapillary.com/app/?focus=map&mapFeatureId=${f.id}` },
    });
  }
  return out;
}

export async function detectInBox(bbox: BBox, opts: { env?: Record<string, string | undefined>; fetch?: typeof fetch } = {}): Promise<DetectResult> {
  const st = imageryStatus(opts.env);
  if (!st.configured) return { ...st, status: st.message === NEEDS_LICENSE ? 'needs_license' : 'unsupported_provider', records: [], requests: 0 };
  const pieces = splitBox(bbox);
  if (!pieces) return { ...st, status: 'too_large', message: 'Zoom in further to detect poles and junction boxes (about 10 × 10 km at most).', records: [], requests: 0 };
  const f = opts.fetch ?? fetch;
  const key = (opts.env ?? process.env).IMAGERY_API_KEY!;
  const all: MlyFeature[] = [];
  for (const b of pieces) {
    const q = new URLSearchParams({ fields: 'id,object_value,geometry,first_seen_at,last_seen_at', bbox: b.map((v) => v.toFixed(6)).join(','), object_values: Object.keys(DETECT_CLASSES).join(','), limit: '2000' });
    let r: Response;
    try { r = await f(`${MAPILLARY_URL}?${q}`, { headers: { Authorization: `OAuth ${key}` }, signal: AbortSignal.timeout(20000) }); }
    catch (e) { return { ...st, status: 'error', message: `The imagery provider did not answer (${e instanceof Error ? e.message : String(e)}).`, records: [], requests: all.length }; }
    if (r.status === 401 || r.status === 403) return { ...st, status: 'error', message: 'The imagery provider rejected IMAGERY_API_KEY (check the token).', records: [], requests: pieces.length };
    if (!r.ok) return { ...st, status: 'error', message: `The imagery provider returned HTTP ${r.status}.`, records: [], requests: pieces.length };
    const j = await r.json() as { data?: MlyFeature[] };
    all.push(...(j.data ?? []));
  }
  return { ...st, status: 'ok', records: toRecords(all), requests: pieces.length, attribution: { text: 'Detections © Mapillary', url: 'https://www.mapillary.com/' } };
}
