/**
 * Construction project and bid discovery for the research agent. Every result comes from a published source and keeps
 * its link, status, dates and update time; nothing is generated. Sources:
 *  - Curated state DOT project layers (checked 2026-12-14): TxDOT "TxDOT_Projects_Info" (statewide, polylines).
 *  - Public project layers found through ArcGIS Online search for the area (labelled discovered, not reviewed).
 *  - SAM.gov Contract Opportunities API (federal notices; needs SAM_GOV_API_KEY, free from a SAM.gov account).
 *  - Socrata open-data catalogs (city and county capital improvement datasets; no key).
 * Only official APIs and open-data endpoints are used: no page scraping.
 */
import { assertPublicHost, fetchJson } from '../publicGis.js';
import { HttpError } from '../stripe.js';
import { bboxAround, distanceBetween, fmtLatLng, fromEsri, thin, type BBox } from './geo.js';
import type { Geom, LatLng, ResultInput } from './types.js';

export type Get = (url: string) => Promise<unknown>;
const defaultGet: Get = (u) => fetchJson(u, {}, 8_000_000, 15_000, 1);

const day = (ms: unknown) => (typeof ms === 'number' && Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : undefined);
const str = (v: unknown) => (v === null || v === undefined || v === '' ? undefined : String(v).trim() || undefined);
const money = (v: unknown) => (typeof v === 'number' && v > 0 ? `$${Math.round(v).toLocaleString('en-US')}` : undefined);

// ---------------------------------------------------------------- state DOT and public project layers

interface ProjectLayer {
  id: string; title: string; organization: string; url: string; coverage: BBox; class: 'official' | 'discovered';
  describe?: (a: Record<string, unknown>) => Pick<ResultInput, 'title' | 'subtitle' | 'location' | 'dates' | 'attributes' | 'missing'>;
}

/** Curated layers, checked against the live service. */
export const PROJECT_LAYERS: ProjectLayer[] = [{
  id: 'txdot-projects', title: 'TxDOT Projects Info', organization: 'Texas Department of Transportation', class: 'official',
  url: 'https://services.arcgis.com/KTcxiTD9dsQw4r7Z/arcgis/rest/services/TxDOT_Projects_Info/FeatureServer/0', coverage: [-106.7, 25.8, -93.5, 36.6],
  describe: (a) => {
    const dates = ([['Estimated letting', a.PROJ_ESTMTD_LET_D], ['Actual letting', a.ACTUAL_LET_DATE], ['District letting', a.DIST_LET_DATE], ['Construction began', a.CNSTR_WKBG_DT], ['Estimated completion', a.CNST_EST_CMPLT_DT]] as [string, unknown][])
      .flatMap(([label, v]) => (day(v) ? [{ label, value: day(v)! }] : []));
    if (a.ESTMTD_FISCAL_YR) dates.push({ label: 'Estimated fiscal year', value: String(a.ESTMTD_FISCAL_YR) });
    const attributes: Record<string, string> = {};
    const put = (k: string, v: string | undefined) => { if (v) attributes[k] = v; };
    put('Control-section-job (CSJ)', str(a.CONTROL_SECT_JOB)); put('Status', str(a.PROJ_STAT)); put('Stage', str(a.PROJ_STG)); put('Phase', str(a.PT_PHASE));
    put('Type of work', str(a.TYPE_OF_WORK)); put('Project class', str(a.PROJ_CLASS)); put('Letting type', str(a.LET_TYPE_DSCR)); put('Estimated construction cost', money(a.EST_CONSTRUCTION_COST));
    put('Contractor', str(a.CNSTR_CMPNY_NM)); put('Percent complete', typeof a.CNSTR_PCT_COMPLETE === 'number' ? `${a.CNSTR_PCT_COMPLETE}%` : undefined);
    put('TxDOT contact', str(a.TXDOT_CNTCT_NM)); put('Project length (mi)', typeof a.PROJ_LENGTH === 'number' && a.PROJ_LENGTH > 0 ? String(a.PROJ_LENGTH) : undefined); put('Note', str(a.PROJ_NOTE)?.slice(0, 300));
    put('Last project update', day(a.LAST_PROJ_UPDATE_DT));
    const missing = [!a.PROJ_ESTMTD_LET_D && !a.ACTUAL_LET_DATE && 'letting date', !a.EST_CONSTRUCTION_COST && 'cost estimate', !a.TYPE_OF_WORK && 'type of work'].filter(Boolean) as string[];
    return {
      title: `${str(a.HWY_NBR) ?? 'Highway project'}${a.TYPE_OF_WORK ? `: ${str(a.TYPE_OF_WORK)}` : ''}`,
      subtitle: [str(a.PROJ_STAT), str(a.PROJ_STG), str(a.PT_PHASE)].filter(Boolean).join(' · ') || undefined,
      location: [a.COUNTY_NAME && `${str(a.COUNTY_NAME)} County`, a.DISTRICT_NAME && `${str(a.DISTRICT_NAME)} District`, a.LIMITS_FROM && `from ${str(a.LIMITS_FROM)} to ${str(a.LIMITS_TO) ?? '?'}`].filter(Boolean).join(', ') || undefined,
      dates, attributes, missing,
    };
  },
}];

/** Guesses the useful fields of an unknown project layer from names and aliases. */
function describeGeneric(a: Record<string, unknown>, fields: { name: string; alias?: string; type: string }[]): ReturnType<NonNullable<ProjectLayer['describe']>> {
  const label = (f: { name: string; alias?: string }) => (f.alias && f.alias !== f.name ? f.alias : f.name.replace(/_/g, ' ').toLowerCase());
  const pick = (re: RegExp) => fields.find((f) => re.test(f.name) || re.test(f.alias ?? '')) ;
  const titleF = pick(/^(proj(ect)?_?(name|title)|name|title|project|projectname)$/i) ?? pick(/name|title/i) ?? pick(/desc/i);
  const statusF = pick(/status|phase|stage/i);
  const attributes: Record<string, string> = {};
  const dates: { label: string; value: string }[] = [];
  for (const f of fields) {
    const v = a[f.name];
    if (v === null || v === undefined || v === '' || /^(objectid|fid|globalid|shape|st_)/i.test(f.name)) continue;
    if (f.type === 'esriFieldTypeDate') { const d = day(v); if (d) dates.push({ label: label(f), value: d }); continue; }
    if (Object.keys(attributes).length < 14) attributes[label(f)] = String(v).slice(0, 200);
  }
  const missing = [!statusF && 'status', !dates.length && 'dates'].filter(Boolean) as string[];
  return { title: (titleF && str(a[titleF.name])?.slice(0, 140)) ?? 'Project', subtitle: statusF ? str(a[statusF.name]) : undefined, dates, attributes, missing };
}

/** Public project layers published for an area, found through ArcGIS Online search (not reviewed by Ractify). */
export async function discoverProjectLayers(at: LatLng, get: Get = defaultGet, keywords = ''): Promise<ProjectLayer[]> {
  const [lat, lng] = at;
  const q = `(${keywords ? `"${keywords.replace(/"/g, '')}" OR ` : ''}"capital improvement" OR "capital projects" OR "construction projects" OR "road projects" OR "street projects") type:"Feature Service" -type:"Feature Collection"`;
  const d = await get(`https://www.arcgis.com/sharing/rest/search?${new URLSearchParams({ f: 'json', num: '40', q, bbox: `${lng - 0.3},${lat - 0.3},${lng + 0.3},${lat + 0.3}`, sortField: 'modified', sortOrder: 'desc' })}`) as
    { results?: { id: string; owner: string; title: string; url?: string; extent?: number[][]; modified?: number; accessInformation?: string; licenseInfo?: string }[] };
  const out: ProjectLayer[] = [];
  for (const r of d.results ?? []) {
    const e = r.extent;
    if (!r.url || !/^https:\/\/[^/]+\/.+\/FeatureServer$/i.test(r.url) || !Array.isArray(e) || e.length !== 2) continue;
    // Keep items whose extent covers the place and is local or regional (worldwide extents are usually wrong).
    if (!(e[0][0] <= lng && e[1][0] >= lng && e[0][1] <= lat && e[1][1] >= lat) || e[1][0] - e[0][0] > 8 || e[1][1] - e[0][1] > 8) continue;
    if (/\b(do not (use|distribute)|internal use only|not for public)/i.test(`${r.accessInformation ?? ''} ${r.licenseInfo ?? ''}`)) continue;
    if (PROJECT_LAYERS.some((p) => p.url.startsWith(r.url!))) continue;
    out.push({ id: `agol-${r.id}`, title: r.title, organization: r.accessInformation?.replace(/<[^>]+>/g, '').trim().slice(0, 100) || r.owner, url: r.url, coverage: [e[0][0], e[0][1], e[1][0], e[1][1]], class: 'discovered' });
    if (out.length >= 4) break;
  }
  return out;
}

/** Project records of one layer around a place (or a route), each with its distance. */
async function queryProjectLayer(layer: ProjectLayer, from: Geom, radiusM: number, get: Get): Promise<ResultInput[]> {
  let url = layer.url;
  await assertPublicHost(new URL(url).hostname);
  if (/\/FeatureServer$/i.test(url)) {
    const svc = await get(`${url}?f=json`) as { layers?: { id: number; geometryType?: string }[] };
    const l = (svc.layers ?? []).find((x) => x.geometryType && x.geometryType !== 'esriGeometryMultiPatch');
    if (!l) return [];
    url = `${url}/${l.id}`;
  }
  const info = await get(`${url}?f=json`) as { fields?: { name: string; alias?: string; type: string }[]; editingInfo?: { dataLastEditDate?: number; lastEditDate?: number }; copyrightText?: string };
  const pts = from.kind === 'point' ? [from.at] : from.kind === 'line' ? from.path : from.ring;
  const b = bboxAround(pts, radiusM);
  const d = await get(`${url}/query?${new URLSearchParams({ where: '1=1', geometry: b.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: '*', returnGeometry: 'true', geometryPrecision: '6', resultRecordCount: '60', f: 'json' })}`) as
    { features?: { attributes: Record<string, unknown>; geometry?: Parameters<typeof fromEsri>[0] }[]; error?: { message?: string } };
  if (d.error) throw new HttpError(502, d.error.message ?? 'The project layer returned an error.');
  const updated = day(info.editingInfo?.dataLastEditDate ?? info.editingInfo?.lastEditDate);
  const out: ResultInput[] = [];
  for (const f of d.features ?? []) {
    const g = fromEsri(f.geometry);
    if (!g) continue;
    const s = distanceBetween(from, g);
    if (s.m > radiusM) continue;
    const desc = layer.describe ? layer.describe(f.attributes) : describeGeneric(f.attributes, info.fields ?? []);
    out.push({
      kind: 'project', ...desc, geometry: thin(g), distanceM: s.m, crosses: s.crosses, organization: layer.organization,
      sourceName: `${layer.organization}: ${layer.title}`, sourceUrl: url, lastUpdated: updated,
      verification: layer.class === 'official' ? 'Published by the agency' : 'Discovered public layer, not reviewed',
      trust: layer.class === 'official' ? 'source_reported' : 'approximate',
      confidence: layer.class === 'official' ? 'As published by the agency; schedules change, confirm with the agency before bidding.' : 'Publisher not reviewed by Ractify; the layer may be out of date.',
      missing: [...desc.missing, ...(updated ? [] : ['source update date'])],
    });
  }
  return out;
}

export interface ProjectSearch { at: LatLng; radiusM: number; keywords?: string; route?: Geom }
/** Public construction projects around a place (or along a route): curated agency layers first, then discovered ones. */
export async function searchPublicProjects(s: ProjectSearch, get: Get = defaultGet): Promise<{ results: ResultInput[]; checked: string[]; unavailable: string[] }> {
  const from: Geom = s.route ?? { kind: 'point', at: s.at };
  const [lat, lng] = s.at;
  const curated = PROJECT_LAYERS.filter((l) => lng >= l.coverage[0] && lng <= l.coverage[2] && lat >= l.coverage[1] && lat <= l.coverage[3]);
  const unavailable: string[] = [];
  const discovered = await discoverProjectLayers(s.at, get, s.keywords).catch(() => { unavailable.push('ArcGIS Online search (did not answer)'); return []; });
  const layers = [...curated, ...discovered];
  const results: ResultInput[] = [];
  await Promise.all(layers.map(async (l) => {
    try { results.push(...await queryProjectLayer(l, from, s.radiusM, get)); }
    catch (e) { unavailable.push(`${l.organization}: ${l.title} (${e instanceof Error ? e.message : 'error'})`); }
  }));
  const kw = (s.keywords ?? '').toLowerCase().split(/\W+/).filter((w) => w.length > 2);
  const score = (r: ResultInput) => (kw.length ? kw.filter((w) => JSON.stringify(r).toLowerCase().includes(w)).length : 0);
  results.sort((a, b) => score(b) - score(a) || (a.distanceM ?? 0) - (b.distanceM ?? 0));
  return { results: results.slice(0, 40), checked: layers.map((l) => `${l.organization}: ${l.title}`), unavailable };
}

// ---------------------------------------------------------------- SAM.gov

export const samConfigured = () => Boolean(process.env.SAM_GOV_API_KEY);
const mdY = (d: Date) => `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}/${d.getUTCFullYear()}`;

export interface SamSearch { keywords?: string; state?: string; zip?: string; naics?: string; postedWithinDays?: number; deadlineAfter?: string; limit?: number }
/** Federal contract opportunities from the SAM.gov Opportunities API v2 (public notices). */
export async function searchSam(s: SamSearch, get: Get = defaultGet, now = new Date()): Promise<{ results: ResultInput[]; total: number }> {
  const key = process.env.SAM_GOV_API_KEY;
  if (!key) throw new HttpError(503, 'SAM.gov is not connected: add a SAM_GOV_API_KEY (free from a SAM.gov account) to the server.');
  const days = Math.min(364, Math.max(1, Math.round(s.postedWithinDays ?? 90)));
  const p = new URLSearchParams({ api_key: key, postedFrom: mdY(new Date(now.getTime() - days * 86_400_000)), postedTo: mdY(now), limit: String(Math.min(50, s.limit ?? 25)), offset: '0' });
  if (s.keywords) p.set('title', s.keywords.slice(0, 100));
  if (s.state && /^[A-Za-z]{2}$/.test(s.state)) p.set('state', s.state.toUpperCase());
  if (s.zip && /^\d{5}$/.test(s.zip)) p.set('zip', s.zip);
  if (s.naics && /^\d{2,6}$/.test(s.naics)) p.set('ncode', s.naics);
  if (s.deadlineAfter && /^\d{4}-\d{2}-\d{2}$/.test(s.deadlineAfter)) { p.set('rdlfrom', mdY(new Date(`${s.deadlineAfter}T00:00:00Z`))); p.set('rdlto', mdY(new Date(now.getTime() + 365 * 86_400_000))); }
  let d: { totalRecords?: number; opportunitiesData?: Record<string, unknown>[] };
  try { d = await get(`https://api.sam.gov/opportunities/v2/search?${p}`) as typeof d; }
  catch (e) { throw new HttpError(502, `SAM.gov did not answer (${e instanceof Error ? e.message.replace(key, '***') : 'error'}).`); }
  const results = (d.opportunitiesData ?? []).map((o): ResultInput => {
    const pop = (o.placeOfPerformance ?? {}) as { city?: { name?: string }; state?: { code?: string }; zip?: string };
    const deadline = str(o.responseDeadLine);
    const dates = [{ label: 'Posted', value: str(o.postedDate) ?? '' }, ...(deadline ? [{ label: 'Response deadline', value: deadline }] : []), ...(o.archiveDate ? [{ label: 'Archive date', value: String(o.archiveDate) }] : [])].filter((x) => x.value);
    const attributes: Record<string, string> = {};
    for (const [k, v] of [['Notice type', o.type], ['Solicitation number', o.solicitationNumber], ['NAICS', o.naicsCode], ['Product/service code', o.classificationCode], ['Set-aside', o.typeOfSetAsideDescription], ['Active', o.active]] as [string, unknown][]) if (str(v)) attributes[k] = str(v)!;
    return {
      kind: 'opportunity', title: str(o.title) ?? 'Contract opportunity', subtitle: str(o.type),
      location: [pop.city?.name, pop.state?.code, pop.zip].filter(Boolean).join(', ') || undefined,
      dates, organization: str(o.fullParentPathName)?.split('.').slice(0, 3).join(' · '), sourceName: 'SAM.gov Contract Opportunities', sourceUrl: str(o.uiLink) ?? `https://sam.gov/opp/${str(o.noticeId)}/view`,
      lastUpdated: str(o.postedDate), verification: 'Published federal notice', trust: 'source_reported', confidence: 'As posted on SAM.gov; amendments may change dates. Read the notice before bidding.',
      missing: [!deadline && 'response deadline', !pop.state?.code && 'place of performance'].filter(Boolean) as string[], attributes,
    };
  });
  return { results, total: d.totalRecords ?? results.length };
}

// ---------------------------------------------------------------- Socrata open data

/** City and county open-data datasets (capital projects, permits, bids) from the Socrata catalog. */
export async function searchOpenData(q: { keywords: string; domain?: string }, get: Get = defaultGet): Promise<ResultInput[]> {
  const p = new URLSearchParams({ q: q.keywords.slice(0, 120), only: 'dataset', limit: '8' });
  if (q.domain && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(q.domain)) p.set('domains', q.domain.toLowerCase());
  const d = await get(`https://api.us.socrata.com/api/catalog/v1?${p}`) as { results?: { resource: { id: string; name: string; description?: string; data_updated_at?: string; updatedAt?: string; attribution?: string }; metadata: { domain: string }; permalink?: string; link?: string }[] };
  return (d.results ?? []).map((r) => ({
    kind: 'dataset' as const, title: r.resource.name, subtitle: r.resource.description?.replace(/\s+/g, ' ').slice(0, 220),
    dates: [], organization: r.resource.attribution || r.metadata.domain, sourceName: `Open data portal ${r.metadata.domain} (dataset ${r.resource.id})`,
    sourceUrl: r.permalink ?? r.link ?? `https://${r.metadata.domain}/d/${r.resource.id}`, lastUpdated: (r.resource.data_updated_at ?? r.resource.updatedAt)?.slice(0, 10),
    verification: 'Published open dataset', trust: 'source_reported' as const, confidence: 'Dataset as published; check its update date.', missing: [], attributes: { domain: r.metadata.domain, dataset: r.resource.id },
  }));
}

/** Rows of a Socrata dataset matching words (full-text $q). Only domains/datasets returned by searchOpenData in the same run. */
export async function queryOpenData(domain: string, dataset: string, words: string, get: Get = defaultGet): Promise<ResultInput[]> {
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain) || !/^[a-z0-9]{4}-[a-z0-9]{4}$/.test(dataset)) throw new HttpError(400, 'Bad dataset.');
  await assertPublicHost(domain);
  const rows = await get(`https://${domain}/resource/${dataset}.json?${new URLSearchParams({ ...(words ? { $q: words.slice(0, 100) } : {}), $limit: '25' })}`) as Record<string, unknown>[];
  return (Array.isArray(rows) ? rows : []).map((row) => {
    const entries = Object.entries(row).filter(([k, v]) => !k.startsWith(':') && v !== null && typeof v !== 'object');
    const titleK = entries.find(([k]) => /project.?name|^name$|title|description/i.test(k));
    const statusK = entries.find(([k]) => /status|phase|stage/i.test(k));
    const dates = entries.filter(([k, v]) => /date|deadline|start|end|due/i.test(k) && /^\d{4}-\d{2}-\d{2}/.test(String(v))).map(([k, v]) => ({ label: k.replace(/_/g, ' '), value: String(v).slice(0, 10) }));
    const loc = row.location as { latitude?: string; longitude?: string } | undefined;
    const geometry: Geom | undefined = loc?.latitude && loc?.longitude && Number.isFinite(+loc.latitude) ? { kind: 'point', at: [+loc.latitude, +loc.longitude!] } : undefined;
    return {
      kind: 'project' as const, title: titleK ? String(titleK[1]).slice(0, 140) : 'Dataset row', subtitle: statusK ? String(statusK[1]) : undefined, geometry, location: geometry ? fmtLatLng((geometry as { at: LatLng }).at) : undefined,
      dates, organization: domain, sourceName: `Open data portal ${domain} (dataset ${dataset})`, sourceUrl: `https://${domain}/d/${dataset}`,
      verification: 'Published open dataset', trust: 'source_reported' as const, confidence: 'Row as published; check the dataset update date.',
      missing: [!statusK && 'status', !dates.length && 'dates', !geometry && 'map location'].filter(Boolean) as string[],
      attributes: Object.fromEntries(entries.slice(0, 14).map(([k, v]) => [k.replace(/_/g, ' '), String(v).slice(0, 200)])),
    };
  });
}

// ---------------------------------------------------------------- geocoding

/** Address, place, ZIP, city or county to a position (Esri World Geocoder, not stored). Positions are approximate. */
export async function geocode(query: string, get: Get = defaultGet): Promise<ResultInput[]> {
  const d = await get(`https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?${new URLSearchParams({ f: 'json', singleLine: query.slice(0, 200), maxLocations: '3', countryCode: 'USA', outFields: 'Match_addr,Addr_type,Subregion,Region,Postal' })}`) as
    { candidates?: { address: string; score: number; location: { x: number; y: number }; attributes: Record<string, string>; extent?: { xmin: number; ymin: number; xmax: number; ymax: number } }[] };
  return (d.candidates ?? []).filter((c) => c.score >= 80).map((c) => ({
    kind: 'place' as const, title: c.address, subtitle: `Match: ${c.attributes.Addr_type ?? 'place'} (score ${Math.round(c.score)})`,
    geometry: { kind: 'point' as const, at: [Math.round(c.location.y * 1e6) / 1e6, Math.round(c.location.x * 1e6) / 1e6] as LatLng },
    location: [c.attributes.Subregion, c.attributes.Region, c.attributes.Postal].filter(Boolean).join(', ') || undefined,
    dates: [], sourceName: 'Esri World Geocoder', verification: 'Geocoded position', trust: 'approximate' as const,
    confidence: c.attributes.Addr_type === 'PointAddress' ? 'Address point; typically within a parcel.' : 'Approximate: the center of a street range, ZIP, city or county.', missing: [],
    attributes: { 'Match type': c.attributes.Addr_type ?? '', ...(c.extent ? { 'Area (W,S,E,N)': [c.extent.xmin, c.extent.ymin, c.extent.xmax, c.extent.ymax].map((v) => v.toFixed(4)).join(', ') } : {}) },
  }));
}
