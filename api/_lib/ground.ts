/**
 * What the ground is like at a point, from federal records read live: soil layers, rock and ground water (USDA soil
 * survey), flood risk (FEMA) and buried fuel tanks (EPA). In plain words for a crew. These describe the ground, never pipes.
 */
import { titled, upper1 } from '../../src/core/gis/words.js';
import { fetchJson } from './publicGis.js';

export interface Fact { label: string; value: string }
export type SoilTable = (string | null)[][];
type Attrs = Record<string, unknown>;

/** Survey depths are rough: whole inches in the first two feet, half feet below. */
const depth = (cm: number) => { const i = cm / 2.54; return i < 23.5 ? `${Math.round(i)} in` : `${Math.round(i / 6) / 2} ft`; };
/** The layers that stop a shovel, an auger or a bore head. */
const HARD: Record<string, string> = {
  'lithic bedrock': 'hard bedrock', 'paralithic bedrock': 'soft bedrock', 'densic bedrock': 'soft bedrock', duripan: 'cemented hardpan', 'cemented horizon': 'cemented layer', petrocalcic: 'cemented lime layer (caliche)',
  petrogypsic: 'cemented gypsum layer', petroferric: 'ironstone layer', ortstein: 'cemented iron layer', fragipan: 'dense, brittle hardpan', 'densic material': 'very dense, compact layer', permafrost: 'permanently frozen ground',
};
const ROCK = /\b(bedrock|cemented|indurated)\b/i;

interface Soil { unit: string; name: string; steel?: string; concrete?: string; water?: number; hard?: { kind: string; cm: number }; bottom: number; layers: { to: number; tex: string }[] }
function soils(t: SoilTable): Soil[] {
  const [head, ...rows] = t, col = (r: SoilTable[number], k: string) => r[head.indexOf(k)] ?? undefined, by = new Map<string, Soil>();
  for (const r of rows) {
    const name = col(r, 'compname');
    if (!name || col(r, 'compkind') === 'Miscellaneous area') continue;
    let s = by.get(name);
    if (!s) {
      const kind = HARD[(col(r, 'reskind') ?? '').toLowerCase()], w = col(r, 'wtdepannmin');
      by.set(name, s = { unit: col(r, 'muname') ?? '', name, steel: col(r, 'corsteel'), concrete: col(r, 'corcon'), water: w === undefined ? undefined : Number(w), hard: kind ? { kind, cm: Number(col(r, 'resdept')) } : undefined, bottom: 0, layers: [] });
    }
    const to = Number(col(r, 'hzdepb_r')), tex = (col(r, 'tex') ?? '').toLowerCase();
    if (!(to > 0) || !tex || tex === 'variable') continue;
    s.bottom = Math.max(s.bottom, to);
    const last = s.layers[s.layers.length - 1];
    if (last?.tex === tex) last.to = Math.max(last.to, to); else if (!last || to > last.to) s.layers.push({ to, tex });
  }
  return [...by.values()].filter((s) => s.layers.length);
}
function layersText(s: Soil): string {
  const soft = s.layers.filter((l) => !ROCK.test(l.tex)), then = s.layers.find((l) => ROCK.test(l.tex));
  return `${soft.map((l) => `${l.tex} to ${depth(l.to)}`).join(', ')}${then ? `, then ${/bedrock/.test(then.tex) ? 'bedrock' : then.tex}` : ''} (${s.name} soil)`;
}

/** Soil at the point; `nearby` is the survey of the land around it, used only where the point itself is paved or filled. */
export function soilFacts(table: SoilTable, nearby?: SoilTable): Fact[] {
  if (table.length < 2) return [];
  const here = soils(table), [main] = here;
  if (!main) {
    const near = nearby && nearby.length > 1 ? soils(nearby)[0] : undefined;
    return [{ label: 'Soil', value: near ? `Paved or filled city land. The natural soil nearby is ${layersText(near)}.` : 'Paved or filled city land, which the national soil survey does not describe. Dig a test hole to see what is there.' }];
  }
  const hard = new Map<string, number>();
  for (const s of here) if (s.hard && s.hard.cm >= 0) hard.set(s.hard.kind, Math.min(hard.get(s.hard.kind) ?? Infinity, s.hard.cm));
  const rock = [...hard].sort((a, b) => a[1] - b[1]).map(([k, cm], i) => `${k} ${i === 0 && hard.size > 1 ? 'as shallow as' : 'at about'} ${depth(cm)}`).join('; ');
  const risk = (v?: string) => v && `${v.toLowerCase()} risk`;
  const rust = [risk(main.steel) && `Buried steel: ${risk(main.steel)}.`, risk(main.concrete) && `Concrete: ${risk(main.concrete)}.`].filter(Boolean).join(' ');
  return [
    { label: 'Soil', value: upper1(layersText(main)) },
    { label: 'Rock', value: rock ? upper1(rock) : `None on record in the top ${depth(main.bottom)}` },
    { label: 'Water in the ground', value: main.water === undefined ? `No water table on record in the top ${depth(main.bottom)}` : `As shallow as ${depth(main.water)} in the wet season` },
    ...(rust ? [{ label: 'Rust and corrosion', value: rust }] : []),
  ];
}

export function floodFacts(features: { attributes?: Attrs }[]): Fact[] {
  const a = features[0]?.attributes, label = 'Flood risk';
  if (!a) return [{ label, value: 'FEMA has no digital flood map for this spot' }];
  const z = String(a.FLD_ZONE ?? '').trim(), sub = String(a.ZONE_SUBTY ?? ''), level = Number(a.STATIC_BFE);
  const chance = 'at least a 1 in 100 chance of flooding every year', at = level > -999 && a.STATIC_BFE !== null ? `. Flood level: ${level} ft.` : '';
  if (/^V/.test(z)) return [{ label, value: `High risk with waves (FEMA zone ${z}): ${chance}${at}` }];
  if (/^A(?!REA)/.test(z)) return [{ label, value: `High risk (FEMA zone ${z}): ${chance}${at}` }];
  if (z === 'D') return [{ label, value: 'Not studied by FEMA (zone D)' }];
  if (/levee/i.test(sub)) return [{ label, value: `Protected by a levee (FEMA zone ${z})` }];
  if (/0\.2 PCT/i.test(sub)) return [{ label, value: `Moderate risk (FEMA zone ${z}, the 500-year flood area)` }];
  if (/water/i.test(z)) return [{ label, value: 'Open water' }];
  return z === 'X' ? [{ label, value: 'Low risk (FEMA zone X)' }] : [{ label, value: 'FEMA has no digital flood map for this spot' }];
}

export const TANK_RADIUS_FT = 1000;
const feetBetween = ([a, o]: [number, number], [b, p]: [number, number]) => Math.hypot((b - a) * 110_574, (p - o) * 111_320 * Math.cos((a * Math.PI) / 180)) * 3.28084;

/** The site's name is left out: small sites are often listed under a person's name. */
export function tankFacts(features: { attributes?: Attrs }[], at: [number, number]): Fact[] {
  const label = 'Buried fuel tanks', n = (v: unknown) => Number(v) || 0, tanks = (k: number, what: string) => (k ? `${k} tank${k === 1 ? '' : 's'} ${what}` : '');
  const sites = features.flatMap(({ attributes: a }) => {
    if (!a || !Number(a.Latitude)) return [];
    const ft = feetBetween(at, [Number(a.Latitude), Number(a.Longitude)]), state = [tanks(n(a.Open_USTs) + n(a.TOS_USTs), 'in use'), tanks(n(a.Closed_USTs), 'closed')].filter(Boolean).join(', ');
    return ft <= TANK_RADIUS_FT ? [{ ft, where: String(a.Address ?? '').trim().toUpperCase(), text: `${[titled(String(a.Address ?? '').trim()), `${Math.round(ft)} ft away`].filter(Boolean).join(', ')}${state ? ` (${state})` : ''}` }] : [];
  }).sort((a, b) => a.ft - b.ft);
  if (!sites.length) return [{ label, value: `No tank sites on record within ${TANK_RADIUS_FT.toLocaleString('en-US')} ft` }];
  const next = sites.find((s) => s.where && s.where !== sites[0].where);
  return [{ label, value: `${sites.length} site${sites.length === 1 ? '' : 's'} within ${TANK_RADIUS_FT.toLocaleString('en-US')} ft. Closest: ${sites[0].text}.${next ? ` Then ${next.text}.` : ''}` }];
}

// ---------------------------------------------------------------- the sources, read live

const COLUMNS = `mu.muname, c.compname, c.comppct_r, c.compkind, c.drainagecl, c.corcon, c.corsteel, ma.wtdepannmin, h.hzdept_r, h.hzdepb_r, (SELECT TOP 1 t.texdesc FROM chtexturegrp t WHERE t.chkey = h.chkey AND t.rvindicator = 'Yes') AS tex, (SELECT TOP 1 r.reskind FROM corestrictions r WHERE r.cokey = c.cokey ORDER BY r.resdept_r) AS reskind, (SELECT TOP 1 r.resdept_r FROM corestrictions r WHERE r.cokey = c.cokey ORDER BY r.resdept_r) AS resdept`;
async function soilQuery(shape: string, natural = false): Promise<SoilTable> {
  const query = `SELECT ${COLUMNS} FROM mapunit mu JOIN muaggatt ma ON ma.mukey = mu.mukey JOIN component c ON c.mukey = mu.mukey LEFT JOIN chorizon h ON h.cokey = c.cokey WHERE mu.mukey IN (SELECT * FROM SDA_Get_Mukey_from_intersection_with_WktWgs84('${shape}')) AND c.majcompflag = 'Yes'${natural ? " AND c.compkind <> 'Miscellaneous area'" : ''} ORDER BY c.comppct_r DESC, c.cokey, h.hzdept_r`;
  const d = await fetchJson('https://sdmdataaccess.sc.egov.usda.gov/Tabular/post.rest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, format: 'JSON+COLUMNNAME' }) }, 3_000_000, 8000, 1) as { Table?: SoilTable };
  return d.Table ?? [];
}
export async function soilAt(lat: number, lng: number): Promise<Fact[]> {
  const table = await soilQuery(`point(${lng} ${lat})`);
  if (table.length < 2 || soils(table).length) return soilFacts(table);
  const dy = 800 / 110_574, dx = dy / Math.cos((lat * Math.PI) / 180), c = ([x, y]: number[]) => `${(lng + x * dx).toFixed(6)} ${(lat + y * dy).toFixed(6)}`;
  return soilFacts(table, await soilQuery(`polygon((${[[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(c).join(',')}))`, true).catch(() => []));
}

const box = (lat: number, lng: number, m: number) => { const dy = m / 110_574, dx = dy / Math.cos((lat * Math.PI) / 180); return [lng - dx, lat - dy, lng + dx, lat + dy].map((v) => v.toFixed(6)).join(','); };
async function esri(url: string, q: Record<string, string>): Promise<{ attributes?: Attrs }[]> {
  const d = await fetchJson(`${url}/query?${new URLSearchParams({ inSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnGeometry: 'false', f: 'json', ...q })}`, {}, 1_000_000, 8000, 1) as { features?: { attributes?: Attrs }[]; error?: { message?: string } };
  if (d.error) throw new Error(d.error.message ?? 'service error');
  return d.features ?? [];
}
export const floodAt = async (lat: number, lng: number): Promise<Fact[]> =>
  floodFacts(await esri('https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28', { geometry: `${lng},${lat}`, geometryType: 'esriGeometryPoint', outFields: 'FLD_ZONE,ZONE_SUBTY,STATIC_BFE' }));
/** Sites placed only by town, ZIP code or street name are left out: their point is not where the tank is. */
const PLACED = "(Coordinate_Source <> 'Geocode' OR Address_Match_Type IN ('PointAddress','StreetAddress','StreetAddressExt','Subaddress','POI'))";
export const tanksAt = async (lat: number, lng: number): Promise<Fact[]> =>
  tankFacts(await esri('https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/UST_Finder_Feature_Layer_2/FeatureServer/0', { where: PLACED, geometry: box(lat, lng, TANK_RADIUS_FT / 3.28084), geometryType: 'esriGeometryEnvelope', outFields: 'Address,Open_USTs,Closed_USTs,TOS_USTs,Latitude,Longitude' }), [lat, lng]);
