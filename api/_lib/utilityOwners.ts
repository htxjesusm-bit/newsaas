/**
 * Who serves a place: the water system, sewer system, electric company and gas company whose published service area contains a point.
 * Covers the United States, including cities that do not publish their pipes. Names and contacts only: a service area is
 * not a pipe, so nothing here is ever drawn on the map as one.
 */
import { fetchJson } from './publicGis.js';

export interface Owner { name: string; id?: string; phone?: string; website?: string; report?: string; note?: string;
  /** Water systems: main records found inside the service area, the layers holding them, and the day of that search. */
  search?: { on: string; mains: number; layers: number } }
export interface OwnerGroup { kind: 'water' | 'sewer' | 'electric' | 'gas'; owners: Owner[]; source: string; asOf: string; error?: string }

const WATER = 'https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/Water_System_Boundaries/FeatureServer/0';
// Public EPA item c7a7430d778449479fc3556b2052ad82, the dataset behind epa.gov/cwns/sewersheds.
const SEWER = 'https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/National_Sewershed_Web_Map_Internal_WFL1/FeatureServer/0';
const ELECTRIC = 'https://services3.arcgis.com/OYP7N6mAJJCyH6hd/arcgis/rest/services/Electric_Retail_Service_Territories_HIFLD/FeatureServer/0';
const GAS = 'https://services5.arcgis.com/HDRa0B57OVrv2E1q/arcgis/rest/services/Natural_Gas_Local_Distribution_Company_Service_Territories/FeatureServer/0';

type Attrs = Record<string, unknown>;
const known = (v: unknown) => { const t = String(v ?? '').trim(); return t && !/^(not available|unknown|none|null|n\/?a|-?999.*)$/i.test(t) ? t : undefined; };
/** Only plain web addresses are passed on as links. */
export const webLink = (v: unknown): string | undefined => {
  const t = known(v); if (!t) return undefined;
  try { const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.toString() : undefined; } catch { return undefined; }
};

async function at(url: string, lat: number, lng: number, outFields: string): Promise<Attrs[]> {
  const q = new URLSearchParams({ where: '1=1', geometry: `${lng},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields, returnGeometry: 'false', f: 'json' });
  const d = await fetchJson(`${url}/query?${q}`, {}, 500_000, 9000, 1) as { features?: { attributes?: Attrs }[]; error?: { message?: string } };
  if (d.error) throw new Error(d.error.message ?? 'service error');
  return (d.features ?? []).flatMap((f) => (f.attributes ? [f.attributes] : []));
}

/** Contact records as owners: named ones only, each once, the largest supplier first. */
export function territories(rows: Attrs[]): Owner[] {
  const out = new Map<string, Owner>();
  for (const a of [...rows].sort((x, y) => (Number(y.RETAIL_MWH) || 0) - (Number(x.RETAIL_MWH) || 0))) {
    const name = known(a.NAME);
    if (name && !out.has(name)) out.set(name, { name, phone: known(a.TELEPHONE), website: webLink(a.WEBSITE) });
  }
  return [...out.values()].slice(0, 6);
}
export function waterSystems(rows: Attrs[]): Owner[] {
  return rows.flatMap((a) => { const name = known(a.PWS_Name); return name ? [{ name, id: known(a.PWSID), report: webLink(a.Detailed_Facility_Report) }] : []; }).slice(0, 6);
}
/** Treatment plants whose service area holds the point. EPA modeled many of the areas: those are marked as estimates. */
export function sewerSystems(rows: Attrs[]): Owner[] {
  const out = new Map<string, Owner>();
  for (const a of rows) { const name = known(a.FACILITY_NAME); if (name && !out.has(name)) out.set(name, { name, id: known(a.NPDES_ID), report: webLink(a.ECHO_URL), note: /^sourced$/i.test(String(a.Method ?? '')) ? undefined : 'area estimated by EPA' }); }
  return [...out.values()].slice(0, 6);
}

export interface WaterFacts { phone?: string; people?: number; connections?: number; from?: string }
const FROM: Record<string, string> = { GW: 'wells', SW: 'rivers or lakes', GU: 'wells close to a river or lake', GWP: 'wells, bought from another system', SWP: 'rivers or lakes, bought from another system', GUP: 'wells close to a river or lake, bought from another system' };
/** A water system's size, source and office phone from its EPA record. Names and emails in it belong to people and are never
 * passed on; nor is the phone of a system serving under 1,000 people, which is often someone's home. */
export function waterFacts(rows: Attrs[]): WaterFacts | null {
  const a = rows[0]; if (!a) return null;
  const people = Number(a.population_served_count) || undefined, connections = Number(a.service_connections_count) || undefined, phone = known(a.phone_number), from = FROM[String(a.primary_source_code ?? '')];
  return { ...(phone && people && people >= 1000 ? { phone } : {}), ...(people ? { people } : {}), ...(connections ? { connections } : {}), ...(from ? { from } : {}) };
}
export const waterFactsOf = async (id: string) => waterFacts(/^[A-Z0-9]{9}$/.test(id) ? await fetchJson(`https://data.epa.gov/efservice/WATER_SYSTEM/PWSID/${id}/JSON`, {}, 200_000, 7000, 1) as Attrs[] : []);

let audited: Promise<(id: string) => Owner['search']> | null = null;
/** What the nationwide water system audit found for a system (all 44,615 were counted; a system in neither list has no main on record). */
const auditOf = () => (audited ??= import('./waterSystems.data.js').then(({ WS_ROWS, WS_SMALL, WS_AS_OF }) => {
  const by = new Map<string, [number, number]>([...WS_ROWS.map((r) => [r[0], [r[5], r[6]]] as [string, [number, number]]), ...WS_SMALL.map(([id, n, l]) => [id, [n, l]] as [string, [number, number]])]);
  return (id: string) => { const [mains, layers] = by.get(id) ?? [0, 0]; return { on: WS_AS_OF, mains, layers }; };
}));

const memory = new Map<string, { at: number; groups: OwnerGroup[] }>();
export async function ownersAt(lat: number, lng: number): Promise<OwnerGroup[]> {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < 7 * 24 * 3600_000) return hit.groups;
  const group = async (g: Omit<OwnerGroup, 'owners'>, get: () => Promise<Owner[]>): Promise<OwnerGroup> => {
    try { return { ...g, owners: await get() }; } catch { return { ...g, owners: [], error: 'This source did not answer. Try again later.' }; }
  };
  const groups = await Promise.all([
    group({ kind: 'water', source: 'US EPA community water system service areas', asOf: '2025' }, async () => { const [rows, audit] = await Promise.all([at(WATER, lat, lng, 'PWS_Name,PWSID,Detailed_Facility_Report'), auditOf()]); return waterSystems(rows).map((o) => (o.id ? { ...o, search: audit(o.id) } : o)); }),
    group({ kind: 'sewer', source: 'US EPA sewersheds of public treatment works', asOf: '2025' }, async () => sewerSystems(await at(SEWER, lat, lng, 'FACILITY_NAME,NPDES_ID,ECHO_URL,Method'))),
    group({ kind: 'electric', source: 'Electric retail service territories (HIFLD, U.S. Department of Energy)', asOf: '2023' }, async () => territories(await at(ELECTRIC, lat, lng, 'NAME,TELEPHONE,WEBSITE,RETAIL_MWH'))),
    group({ kind: 'gas', source: 'Natural gas distribution company territories (HIFLD, archived copy)', asOf: '2017' }, async () => territories(await at(GAS, lat, lng, 'NAME,TELEPHONE,WEBSITE'))),
  ]);
  if (memory.size > 2000) memory.clear();
  if (groups.every((g) => !g.error)) memory.set(key, { at: Date.now(), groups });
  return groups;
}
