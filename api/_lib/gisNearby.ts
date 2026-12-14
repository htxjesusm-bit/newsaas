/**
 * Public reference records near a point, for the AI assistant. Retrieved on the server through the same registry,
 * adapters and cache as the map (the browser's copy is never trusted).
 */
import { ALL_LAYERS } from './gisRegistry.js';
import { layerTile, tileBBox, type RefRecord } from './gisFetch.js';
import { cloudTile, type CloudLayer } from './giscloud.js';
import type { MapRecord } from './spatial.js';
import { VERIFICATION, statusFrom } from './verificationRules.js';

type LatLng = [number, number];
export interface PublicNear extends MapRecord { provider: string; cls: string; noun: string; attrs: Record<string, string> }

const CLASS_TEXT: Record<string, string> = {
  official_record: 'official published record, not field verified', regional_dataset: 'regional dataset, positions may be off by hundreds of feet',
  community: 'OpenStreetMap community data, unverified', company_gis: 'company GIS Cloud record, not field verified', discovered: 'discovered public layer, publisher not reviewed',
};
export const publicNote = (r: PublicNear) => `${r.noun}; verification status: ${VERIFICATION[statusFrom({ publicClass: r.cls, publicProvider: r.provider, details: r.attrs }).status].label}; source: ${r.provider} (${CLASS_TEXT[r.cls] ?? r.cls})${Object.keys(r.attrs).length ? `; ${Object.entries(r.attrs).slice(0, 4).map(([k, v]) => `${k}: ${v}`).join(', ')}` : ''}`;

const tileOf = (lat: number, lng: number, z: number) => {
  const n = 2 ** z; const r = (lat * Math.PI) / 180;
  return { x: Math.floor(((lng + 180) / 360) * n), y: Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n) };
};
const toGeom = (g: RefRecord['g']): MapRecord['geometry'] => (g.t === 'p' ? { kind: 'point', at: [g.c[1], g.c[0]] } : { kind: 'line', path: g.c.map((c) => [c[1], c[0]] as LatLng) });

/** Records of every covering registry layer in the tiles around a point (radius up to 500 m), each layer limited to `waitMs`. */
export async function publicNear(at: LatLng, radiusM: number, db: Parameters<typeof layerTile>[5], waitMs = 8000): Promise<{ records: PublicNear[]; unavailable: string[] }> {
  const [lat, lng] = at;
  const dLat = radiusM / 111_320, dLng = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180));
  const records: PublicNear[] = []; const unavailable: string[] = [];
  await Promise.all(ALL_LAYERS.filter((l) => lng >= l.coverage[0] && lng <= l.coverage[2] && lat >= l.coverage[1] && lat <= l.coverage[3]).map(async (l) => {
    const a = tileOf(lat + dLat, lng - dLng, l.tileZoom), b = tileOf(lat - dLat, lng + dLng, l.tileZoom);
    const tiles: { x: number; y: number }[] = [];
    for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) tiles.push({ x, y });
    if (tiles.length > 9) return;
    const timeout = new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), waitMs));
    const got = await Promise.race([Promise.all(tiles.map((t) => layerTile(l, l.source.class, l.tileZoom, t.x, t.y, db))), timeout]);
    if (got === 'timeout') { unavailable.push(`${l.source.name}: ${l.title} (did not answer in time)`); return; }
    for (const t of got) {
      if (t.error && !t.records.length) unavailable.push(`${l.source.name}: ${l.title} (${t.error})`);
      for (const r of t.records) records.push({ id: `ref:${r.id}`, name: r.label ? `${r.name}, ${r.label}` : r.name, layer: r.layer, geometry: toGeom(r.g), provider: l.source.provider, cls: l.source.class, noun: r.noun, attrs: r.a });
    }
  }));
  return { records: [...new Map(records.map((r) => [r.id, r])).values()], unavailable };
}

/**
 * The company's own GIS Cloud records around a point, for the AI (same layers and cache as the map). Empty when
 * GIS Cloud is not connected; failures are listed as unavailable, never thrown.
 */
export async function cloudNear(companyId: string, at: LatLng, radiusM: number, waitMs = 8000): Promise<{ records: PublicNear[]; unavailable: string[] }> {
  const { db } = await import('./db.js');
  const { data } = await db().from('gis_cloud_connections').select('api_key, layers').eq('company_id', companyId).maybeSingle().then((r) => r, () => ({ data: null }));
  const row = data as { api_key: string; layers: CloudLayer[] } | null;
  const layers = (row?.layers ?? []).filter((l) => l.enabled);
  if (!row || !layers.length) return { records: [], unavailable: [] };
  const [lat, lng] = at; const z = 16;
  const dLat = radiusM / 111_320, dLng = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180));
  const a = tileOf(lat + dLat, lng - dLng, z), b = tileOf(lat - dLat, lng + dLng, z);
  const tiles: { x: number; y: number }[] = [];
  for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) tiles.push({ x, y });
  if (tiles.length > 9) return { records: [], unavailable: [] };
  const records: PublicNear[] = []; const unavailable: string[] = [];
  await Promise.all(layers.map(async (l) => {
    const timeout = new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), waitMs));
    const got = await Promise.race([Promise.all(tiles.map((t) => cloudTile(companyId, row.api_key, l, tileBBox(z, t.x, t.y), `${z}/${t.x}/${t.y}`))), timeout]);
    if (got === 'timeout') { unavailable.push(`GIS Cloud: ${l.title} (did not answer in time)`); return; }
    for (const t of got) {
      if (t.error && !t.records.length) unavailable.push(`GIS Cloud: ${l.title} (${t.error})`);
      for (const r of t.records) records.push({ id: `ref:${r.id}`, name: r.name, layer: r.layer, geometry: toGeom(r.g), provider: `your GIS Cloud account (${l.mapName}: ${l.title})`, cls: 'company_gis', noun: r.noun, attrs: r.a });
    }
  }));
  return { records: [...new Map(records.map((r) => [r.id, r])).values()], unavailable };
}
