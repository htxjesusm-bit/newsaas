/**
 * The Ractify research agent: OpenAI Responses API with function tools that run here, on the server, against the
 * caller's company data (already filtered by company and role) and public sources, plus OpenAI's hosted web search.
 *
 * Why the Responses API directly (not the Agents SDK): one serverless request runs one bounded research turn; we need
 * per-call tenant context, hard limits on tool calls, and a typed result registry. The Responses API gives tool calling
 * and hosted web search with no extra runtime; the Agents SDK would add a dependency without adding what we need here.
 *
 * The model never supplies facts for results: tools return records with ids ([r1], [r2] …) and the model cites them.
 * Geometry work (distances, crossings, containment) happens in ./geo.ts.
 */
import { HttpError } from '../stripe.js';
import { fmtLatLng, geomPts, validGeom } from './geo.js';
import { geocode, queryOpenData, samConfigured, searchOpenData, searchPublicProjects, searchSam, type Get } from './projects.js';
import { searchUtilities, sourcesForArea, UTILITY_TYPES, type CompanyFeature } from './utilities.js';
import { brief, Registry, type Geom, type LatLng, type ResearchResult, type ResultInput, type ToolLogEntry } from './types.js';
import type { Db } from '../gisStore.js';

export const DEFAULT_MODEL = 'gpt-6.2-sol';
export const researchModel = () => process.env.OPENAI_RESEARCH_MODEL || DEFAULT_MODEL;
export const openaiConfigured = () => Boolean(process.env.OPENAI_API_KEY);

const MAX_ROUNDS = 10;
const MAX_TOOL_CALLS = 16;

export interface MapView { center?: LatLng; bounds?: [number, number, number, number]; zoom?: number; selectedId?: string; projectId?: string }
export interface CompanyRow { collection: string; id: string; data: Record<string, unknown> }

export interface ResearchContext {
  companyId: string; companyName: string; role: string;
  /** Company records the caller may read (loaded on first use). */
  rows: () => Promise<CompanyRow[]>;
  cache: Db | null;
  view?: MapView;
  get?: Get;
  now?: Date;
}

export type ResearchEvent =
  | { type: 'status'; text: string }
  | { type: 'tool'; tool: string; label: string; state: 'start' | 'done' | 'error'; summary?: string }
  | { type: 'web'; query: string };

/** The few parts of the OpenAI client used here (tests pass a fake). */
export interface ResponsesClient { responses: { create: (body: Record<string, unknown>) => Promise<{ output: OutputItem[]; usage?: { input_tokens?: number; output_tokens?: number } }> } }
type OutputItem =
  | { type: 'function_call'; call_id: string; name: string; arguments: string }
  | { type: 'message'; content: { type: string; text?: string; annotations?: { type: string; url?: string; title?: string }[] }[] }
  | { type: 'web_search_call'; action?: { type?: string; query?: string; sources?: { url?: string; title?: string }[] } }
  | { type: string; [k: string]: unknown };

export interface ResearchOutput {
  answer: string;
  results: ResearchResult[];
  cited: string[];
  web: { url: string; title: string }[];
  tools: ToolLogEntry[];
  model: string;
  usage: { input: number; output: number };
  stopped?: string;
}

// ---------------------------------------------------------------- tools

const num = (description: string) => ({ type: ['number', 'null'], description });
const strOrNull = (description: string) => ({ type: ['string', 'null'], description });
const fn = (name: string, description: string, properties: Record<string, unknown>) => ({
  type: 'function', name, description, strict: true,
  parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
});
const TYPES = Object.keys(UTILITY_TYPES);

export const TOOLS = [
  fn('geocode_place', 'Find the position of an address, intersection, ZIP code, city or county in the United States. Positions are approximate. Use before location searches when the user names a place.', {
    query: { type: 'string', description: 'Address or place, e.g. "901 Bagby St, Houston, TX" or "Harris County, TX".' },
  }),
  fn('search_utilities', 'Search utility records (water, sewer, storm, gas and pipelines, electric, telecom and fiber) around a point: the company\'s own map records, its GIS Cloud account, built-in official and regional public sources, and local public GIS layers found for the area. Returns physical records with source, verification status and server-computed distance.', {
    latitude: { type: 'number' }, longitude: { type: 'number' },
    radius_m: num('Search radius in meters, 10 to 500. Default 150.'),
    utility_types: { type: ['array', 'null'], items: { type: 'string', enum: TYPES }, description: 'Limit to these types; null for all.' },
  }),
  fn('check_route_conflicts', 'Find utility records that cross or run within a buffer of a proposed bore, trench or construction route. Give a company map record id (a route, bore path or trench) or a path of [latitude, longitude] points. Results are potential conflicts in plan view only.', {
    feature_id: strOrNull('Id of a company map record (a line).'),
    path: { type: ['array', 'null'], items: { type: 'array', items: { type: 'number' } }, description: 'Route as [[lat, lng], ...], up to 200 points.' },
    buffer_m: num('Buffer in meters, 1 to 150. Default 10.'),
    utility_types: { type: ['array', 'null'], items: { type: 'string', enum: TYPES } },
  }),
  fn('list_utility_sources', 'List who publishes utility records for an area (official, regional, community and discovered sources, with contents, accuracy and limits) and researched sources that are not connected, with the reason.', {
    latitude: { type: 'number' }, longitude: { type: 'number' },
  }),
  fn('search_company_records', 'Search this company\'s own Ractify records: projects, map records (routes, bores, assets, utilities), work orders and equipment. Only records the user may read.', {
    query: { type: 'string', description: 'Words to match, e.g. a project name, asset id, street or customer.' },
    kinds: { type: ['array', 'null'], items: { type: 'string', enum: ['projects', 'map_records', 'work_orders', 'equipment'] } },
  }),
  fn('search_public_projects', 'Search published public construction projects (state DOT projects, city and county capital improvement layers) around a point or along a company route, with status, letting and construction dates, and geometry.', {
    latitude: { type: 'number' }, longitude: { type: 'number' },
    radius_m: num('Radius in meters, 100 to 30000. Default 3000.'),
    keywords: strOrNull('Optional words, e.g. "fiber", "drainage", "widening".'),
    along_feature_id: strOrNull('Optional company route id: find projects within the radius of that route instead of the point.'),
  }),
  fn('search_federal_opportunities', 'Search federal contract opportunities (bids, solicitations, sources sought) on SAM.gov. Telecommunications and utility construction NAICS: 237130 (power and communication line construction), 237110 (water and sewer lines), 237310 (highway, street, bridge), 238210 (electrical contractors).', {
    keywords: strOrNull('Words in the notice title.'), state: strOrNull('Two-letter place-of-performance state.'), zip: strOrNull('Five-digit ZIP.'),
    naics: strOrNull('NAICS code.'), posted_within_days: num('Posted within the last N days (1 to 364). Default 90.'),
    deadline_after: strOrNull('Only notices with a response deadline on or after this date, YYYY-MM-DD.'),
  }),
  fn('search_open_data', 'Search city, county and state open-data portals (Socrata) for datasets such as capital improvement projects, street projects, permits or bids.', {
    keywords: { type: 'string' }, domain: strOrNull('Limit to one portal domain, e.g. "data.austintexas.gov".'),
  }),
  fn('read_open_data_rows', 'Read rows of a dataset returned by search_open_data, optionally matching words.', {
    domain: { type: 'string' }, dataset: { type: 'string', description: 'Dataset id like abcd-1234.' }, words: strOrNull('Words to match.'),
  }),
];

const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
function latLng(a: Record<string, unknown>): LatLng {
  const lat = Number(a.latitude), lng = Number(a.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 85 || Math.abs(lng) > 180) throw new HttpError(400, 'latitude and longitude are required.');
  return [lat, lng];
}
const MANAGERS = ['owner', 'admin', 'project_manager'];
export const canRead = (collection: string, role: string) =>
  !(collection.startsWith('finance.') || ['approvals', 'staff', 'ai.rules'].includes(collection)) || MANAGERS.includes(role);

/** Runs one tool call. Returns the text for the model; adds results to the registry. */
export async function runTool(name: string, args: Record<string, unknown>, ctx: ResearchContext, reg: Registry, state: { openDomains: Set<string> }): Promise<{ text: string; summary: string; ids: string[] }> {
  const add = (key: string, r: ResultInput) => reg.add(key, r);
  const list = (rs: ResearchResult[], max = 40) => rs.slice(0, max).map(brief).join('\n') + (rs.length > max ? `\n(${rs.length - max} more not listed)` : '');
  const features = async () => (await ctx.rows()).filter((r) => r.collection === 'gis.features').map((r) => ({ ...(r.data as object), id: r.id }) as CompanyFeature);
  const notes = (checked: string[], unavailable: string[]) =>
    `${checked.length ? `\nSources checked: ${checked.join('; ')}.` : ''}${unavailable.length ? `\nCould not be checked: ${unavailable.join('; ')}.` : ''}`;

  switch (name) {
    case 'geocode_place': {
      const q = String(args.query ?? '').trim();
      if (!q) throw new HttpError(400, 'query is required.');
      const rs = (await geocode(q, ctx.get)).map((r) => add(`place:${r.title}`, r));
      return { text: rs.length ? list(rs) : 'No match. Ask the user for a fuller address.', summary: rs.length ? `Found ${rs[0].title}` : 'No match', ids: rs.map((r) => r.id) };
    }
    case 'search_utilities': {
      const at = latLng(args), radiusM = clamp(args.radius_m, 10, 500, 150);
      const types = Array.isArray(args.utility_types) ? (args.utility_types as string[]).filter((t) => t in UTILITY_TYPES) : undefined;
      const s = await searchUtilities({ from: { kind: 'point', at }, radiusM, types }, { cache: ctx.cache, companyId: ctx.companyId, companyFeatures: await features() });
      const rs = s.results.map((r) => add(`u:${r.sourceName}:${r.title}:${geomKey(r.geometry)}`, r));
      return {
        text: `Utility records within ${radiusM} m of ${fmtLatLng(at)} (${rs.length}${s.truncated ? ', more exist: some sources returned their maximum' : ''}), nearest first. Distances are plan view, computed by the server:\n${list(rs, 50) || '(none found: this does not mean the area is clear)'}${notes(s.checked, s.unavailable)}`,
        summary: `${rs.length} utility record${rs.length === 1 ? '' : 's'} within ${radiusM} m`, ids: rs.map((r) => r.id),
      };
    }
    case 'check_route_conflicts': {
      const route = await routeOf(args, ctx);
      const bufferM = clamp(args.buffer_m, 1, 150, 10);
      const types = Array.isArray(args.utility_types) ? (args.utility_types as string[]).filter((t) => t in UTILITY_TYPES) : undefined;
      const feats = (await features()).filter((f) => f.id !== route.id);
      const s = await searchUtilities({ from: route.geom, radiusM: bufferM, types }, { cache: ctx.cache, companyId: ctx.companyId, companyFeatures: feats });
      const rs = s.results.map((r) => add(`u:${r.sourceName}:${r.title}:${geomKey(r.geometry)}`, r));
      const routeRes = add(`route:${route.id ?? JSON.stringify(route.geom).slice(0, 80)}`, {
        kind: route.id ? 'company_record' : 'place', title: route.name, geometry: route.geom, dates: [], sourceName: route.id ? 'Your company map records' : 'Route given in the question',
        verification: 'Route being checked', trust: 'unverified', confidence: 'The route as recorded or given.', missing: [], attributes: { Points: String(geomPts(route.geom).length) }, open: route.id ? { kind: 'feature', id: route.id } : undefined,
      });
      const crossing = rs.filter((r) => r.crosses).length;
      return {
        text: `Route ${routeRes.id} (${route.name}). Utility records crossing it or within ${bufferM} m in plan view (${rs.length}; ${crossing} cross). These are POTENTIAL conflicts only; depth is not compared unless stated:\n${list(rs, 60) || '(none found: this does not mean the route is clear)'}${notes(s.checked, s.unavailable)}`,
        summary: `${rs.length} potential conflict${rs.length === 1 ? '' : 's'} (${crossing} crossing)`, ids: [routeRes.id, ...rs.map((r) => r.id)],
      };
    }
    case 'list_utility_sources': {
      const at = latLng(args);
      const rs = (await sourcesForArea(at, ctx.cache)).map((r) => add(`src:${r.title}`, r));
      return { text: `Utility data sources for ${fmtLatLng(at)}:\n${list(rs, 40)}`, summary: `${rs.filter((r) => !r.verification.startsWith('Not connected')).length} sources cover the area`, ids: rs.map((r) => r.id) };
    }
    case 'search_company_records': {
      const words = String(args.query ?? '').toLowerCase().split(/\s+/).filter((w) => w.length > 1).slice(0, 8);
      const kinds = Array.isArray(args.kinds) && args.kinds.length ? (args.kinds as string[]) : ['projects', 'map_records', 'work_orders', 'equipment'];
      const cols: Record<string, string> = { projects: 'projects', map_records: 'gis.features', work_orders: 'ops.workOrders', equipment: 'resources.equipment' };
      const want = new Set(kinds.map((k) => cols[k]).filter(Boolean));
      const hits = (await ctx.rows()).filter((r) => want.has(r.collection) && canRead(r.collection, ctx.role) && words.every((w) => JSON.stringify(r.data).toLowerCase().includes(w))).slice(0, 25);
      const rs = hits.map((r) => add(`rec:${r.collection}:${r.id}`, companyResult(r)));
      return { text: rs.length ? `Company records matching "${args.query}":\n${list(rs)}` : `No company records match "${args.query}".`, summary: `${rs.length} company record${rs.length === 1 ? '' : 's'}`, ids: rs.map((r) => r.id) };
    }
    case 'search_public_projects': {
      const at = latLng(args), radiusM = clamp(args.radius_m, 100, 30_000, 3000);
      const route = typeof args.along_feature_id === 'string' && args.along_feature_id ? (await routeOf({ feature_id: args.along_feature_id }, ctx)).geom : undefined;
      const s = await searchPublicProjects({ at, radiusM, keywords: typeof args.keywords === 'string' ? args.keywords : undefined, route }, ctx.get);
      const rs = s.results.map((r) => add(`p:${r.sourceUrl}:${r.title}:${geomKey(r.geometry)}`, r));
      return {
        text: `Public construction projects within ${radiusM} m of ${route ? 'the route' : fmtLatLng(at)} (${rs.length}):\n${list(rs) || '(none found in the sources checked)'}${notes(s.checked, s.unavailable)}`,
        summary: `${rs.length} public project${rs.length === 1 ? '' : 's'}`, ids: rs.map((r) => r.id),
      };
    }
    case 'search_federal_opportunities': {
      if (!samConfigured()) return { text: 'SAM.gov is not connected on this server (no SAM_GOV_API_KEY). Say so, and use web search for federal notices if useful.', summary: 'SAM.gov not connected', ids: [] };
      const s = await searchSam({ keywords: args.keywords as string | undefined ?? undefined, state: args.state as string | undefined ?? undefined, zip: args.zip as string | undefined ?? undefined, naics: args.naics as string | undefined ?? undefined, postedWithinDays: args.posted_within_days as number | undefined ?? undefined, deadlineAfter: args.deadline_after as string | undefined ?? undefined }, ctx.get, ctx.now);
      const rs = s.results.map((r) => add(`sam:${r.sourceUrl}`, r));
      return { text: `SAM.gov notices (${s.total} total, ${rs.length} listed):\n${list(rs) || '(none)'}`, summary: `${s.total} SAM.gov notice${s.total === 1 ? '' : 's'}`, ids: rs.map((r) => r.id) };
    }
    case 'search_open_data': {
      const rs = (await searchOpenData({ keywords: String(args.keywords ?? ''), domain: typeof args.domain === 'string' ? args.domain : undefined }, ctx.get)).map((r) => add(`ds:${r.sourceUrl}`, r));
      for (const r of rs) state.openDomains.add(`${r.attributes.domain}/${r.attributes.dataset}`);
      return { text: rs.length ? `Open datasets:\n${list(rs)}` : 'No open datasets found.', summary: `${rs.length} open dataset${rs.length === 1 ? '' : 's'}`, ids: rs.map((r) => r.id) };
    }
    case 'read_open_data_rows': {
      const domain = String(args.domain ?? '').toLowerCase(), dataset = String(args.dataset ?? '');
      if (!state.openDomains.has(`${domain}/${dataset}`)) throw new HttpError(400, 'Search for the dataset with search_open_data first.');
      const rs = (await queryOpenData(domain, dataset, typeof args.words === 'string' ? args.words : '', ctx.get)).map((r, i) => add(`row:${domain}/${dataset}:${r.title}:${i}`, r));
      return { text: rs.length ? `Rows of ${domain} ${dataset}:\n${list(rs, 25)}` : 'No matching rows.', summary: `${rs.length} row${rs.length === 1 ? '' : 's'}`, ids: rs.map((r) => r.id) };
    }
    default:
      throw new HttpError(400, `Unknown tool ${name}.`);
  }
}

const geomKey = (g?: Geom) => (g ? JSON.stringify(geomPts(g).slice(0, 2)) : '');

async function routeOf(args: Record<string, unknown>, ctx: ResearchContext): Promise<{ id?: string; name: string; geom: Geom }> {
  if (typeof args.feature_id === 'string' && args.feature_id) {
    const row = (await ctx.rows()).find((r) => r.collection === 'gis.features' && r.id === args.feature_id);
    if (!row) throw new HttpError(404, 'No company map record has that id.');
    const g = row.data.geometry;
    if (!validGeom(g) || g.kind === 'point') throw new HttpError(400, 'That record is not a line or area.');
    return { id: row.id, name: String(row.data.name ?? row.id), geom: g };
  }
  const path = Array.isArray(args.path) ? (args.path as unknown[]).slice(0, 200) : [];
  const g: Geom = { kind: 'line', path: path.map((p) => (Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [NaN, NaN]) as LatLng) };
  if (path.length < 2 || !validGeom(g)) throw new HttpError(400, 'Give feature_id or a path of at least two [lat, lng] points.');
  return { name: 'Route from the question', geom: g };
}

function companyResult(r: CompanyRow): ResultInput {
  const d = r.data;
  const s = (k: string) => (d[k] === undefined || d[k] === null || d[k] === '' ? undefined : String(d[k]));
  if (r.collection === 'projects') {
    const gps = d.gps as { lat?: number; lng?: number } | undefined;
    const geometry: Geom | undefined = gps && Number.isFinite(gps.lat) && Number.isFinite(gps.lng) ? { kind: 'point', at: [gps.lat!, gps.lng!] } : undefined;
    return {
      kind: 'company_record', title: s('name') ?? 'Project', subtitle: [s('status'), s('stage'), s('workType')].filter(Boolean).join(' · '), location: s('address') ?? s('location'), geometry,
      dates: [['Start', s('startDate')], ['Due', s('dueDate')]].flatMap(([l, v]) => (v ? [{ label: l!, value: v.slice(0, 10) }] : [])), organization: s('client'), sourceName: 'Your company projects',
      verification: 'Company record', trust: 'unverified', confidence: 'As entered in Ractify.', missing: [!geometry && 'map location'].filter(Boolean) as string[],
      attributes: Object.fromEntries([['Client', s('client')], ['Progress', d.progress !== undefined ? `${d.progress}%` : undefined], ['Scope', s('scope')?.slice(0, 200)]].filter(([, v]) => v) as [string, string][]), open: { kind: 'project', id: r.id },
    };
  }
  if (r.collection === 'gis.features') {
    const g = validGeom(d.geometry) ? d.geometry : undefined;
    return {
      kind: 'company_record', title: `${s('label') ?? s('layer') ?? 'Map record'}: ${s('name') ?? r.id}`, subtitle: [s('layer'), s('status') ?? s('constructionStatus')].filter(Boolean).join(' · '), geometry: g,
      location: g ? fmtLatLng(geomPts(g)[0]) : undefined, dates: s('updatedAt') ? [{ label: 'Updated', value: s('updatedAt')!.slice(0, 10) }] : [], organization: s('owner'), sourceName: 'Your company map records',
      verification: s('confidence') ?? 'Company record', trust: 'unverified', confidence: `Confidence: ${s('confidence') ?? 'not set'}; source: ${s('source') ?? 'not set'}.`, missing: [!g && 'geometry'].filter(Boolean) as string[],
      attributes: Object.fromEntries([['Layer', s('layer')], ['Project', s('projectId')], ['Source', s('source')]].filter(([, v]) => v) as [string, string][]), open: { kind: 'feature', id: r.id },
    };
  }
  return {
    kind: 'company_record', title: s('name') ?? s('title') ?? s('number') ?? r.id, subtitle: r.collection, dates: [], sourceName: 'Your company records', verification: 'Company record', trust: 'unverified',
    confidence: 'As entered in Ractify.', missing: [], attributes: Object.fromEntries(Object.entries(d).filter(([k, v]) => typeof v !== 'object' && !/companyId|history/.test(k)).slice(0, 10).map(([k, v]) => [k, String(v).slice(0, 160)])),
  };
}

// ---------------------------------------------------------------- the run

function instructions(ctx: ResearchContext, viewLine: string) {
  return `You are the Ractify research agent, working for ${ctx.companyName}, a contractor in telecommunications, fiber and underground utility construction. Today is ${(ctx.now ?? new Date()).toISOString().slice(0, 10)}. The user's role: ${ctx.role}.
Research the question with your tools, then answer briefly and concretely for a non-technical contractor.
${viewLine}
How to research:
- Use the tools for facts. Geocode a named place first. For "here", "this area" or "on the map", use the map view above.
- Utility questions: search_utilities (radius 50–300 m), list_utility_sources for who publishes records. Proposed routes: check_route_conflicts.
- Bid and project questions: search_public_projects (agency project layers), search_federal_opportunities (SAM.gov), search_open_data, and web search for state DOT lettings, state and local procurement portals and city capital programs. Prefer official agency pages.
- Use web search for current information the tools do not have. Never search the web for private information about people.
Rules for the answer:
- Every fact from a tool result must cite its id in square brackets, e.g. [r3]. Never invent ids, records, locations, depths, owners, dates, deadlines, verification or project opportunities. Facts from the web must cite the web page (citations are attached automatically when you use web search results).
- Say which source each finding comes from and how much it can be trusted: "verified" (field verified company record), "source-reported" (as published by the agency), "approximate" (geocoded position, regional or discovered data). Mark your own reasoning with "Analysis:".
- Distances, crossings and project overlaps come only from tool results (computed from geometry by the server). Never estimate them yourself.
- A plan-view crossing or short distance is a potential conflict, never proof. Absence of records never means an area is clear. When digging is involved, remind the user that an 811 locate and field verification (e.g. potholing) are required.
- Service areas and broadband availability are not physical lines. Never present them as such.
- List what could not be checked and what information is missing.
- Deadlines and bid dates: give them exactly as the source states, with the source, and advise confirming on the source before bidding.
- You cannot create, change or delete records. If the user wants a change, tell them where in Ractify to make it.
- Format: a 1–3 sentence summary, then short sections or bullets. US units (feet, miles) with meters in parentheses where measured. No tables.`;
}

function describeView(v: MapView | undefined, rows: CompanyRow[] | null): string {
  if (!v?.center) return 'Map view: not shared (the user is not on the map). Ask for a place if the question needs one.';
  const sel = v.selectedId && rows ? rows.find((r) => r.collection === 'gis.features' && r.id === v.selectedId) : undefined;
  return `Map view the user is looking at: center ${fmtLatLng(v.center)}${v.zoom ? `, zoom ${v.zoom.toFixed(1)}` : ''}${v.bounds ? `, visible area W ${v.bounds[0].toFixed(5)} S ${v.bounds[1].toFixed(5)} E ${v.bounds[2].toFixed(5)} N ${v.bounds[3].toFixed(5)}` : ''}.${sel ? ` Selected company record: id ${sel.id}, ${String(sel.data.label ?? sel.data.layer ?? '')} ${String(sel.data.name ?? '')}.` : v.selectedId ? ` Selected public record id ${v.selectedId}.` : ''}`;
}

const TOOL_LABEL: Record<string, (a: Record<string, unknown>) => string> = {
  geocode_place: (a) => `Locating “${String(a.query ?? '').slice(0, 60)}”`,
  search_utilities: (a) => `Searching utility records within ${clamp(a.radius_m, 10, 500, 150)} m`,
  check_route_conflicts: (a) => `Checking the route for utility conflicts (${clamp(a.buffer_m, 1, 150, 10)} m buffer)`,
  list_utility_sources: () => 'Listing utility data sources for the area',
  search_company_records: (a) => `Searching your company records for “${String(a.query ?? '').slice(0, 40)}”`,
  search_public_projects: (a) => `Searching public construction projects within ${(clamp(a.radius_m, 100, 30_000, 3000) / 1609.34).toFixed(1)} mi`,
  search_federal_opportunities: () => 'Searching SAM.gov federal opportunities',
  search_open_data: (a) => `Searching open-data portals for “${String(a.keywords ?? '').slice(0, 40)}”`,
  read_open_data_rows: () => 'Reading open-data rows',
};

export async function runResearch(opts: {
  client: ResponsesClient; question: string; history: { role: 'user' | 'assistant'; content: string }[]; ctx: ResearchContext; onEvent?: (e: ResearchEvent) => void; model?: string;
}): Promise<ResearchOutput> {
  const { client, ctx } = opts;
  const emit = opts.onEvent ?? (() => {});
  const model = opts.model ?? researchModel();
  const reg = new Registry();
  const state = { openDomains: new Set<string>() };
  const log: ToolLogEntry[] = [];
  const web = new Map<string, string>();
  const usage = { input: 0, output: 0 };
  let rowsCache: CompanyRow[] | null = null;
  const rows = async () => (rowsCache ??= await ctx.rows());
  const c2: ResearchContext = { ...ctx, rows };
  const viewLine = describeView(ctx.view, ctx.view?.selectedId ? await rows() : null);

  const input: unknown[] = [...opts.history.map((h) => ({ role: h.role, content: h.content })), { role: 'user', content: opts.question }];
  let calls = 0, answer = '', stopped: string | undefined;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    emit({ type: 'status', text: round === 0 ? 'Planning the research' : 'Reviewing what was found' });
    const res = await client.responses.create({
      model, instructions: instructions(c2, viewLine), input, store: false, include: ['reasoning.encrypted_content', 'web_search_call.action.sources'],
      tools: [...TOOLS, { type: 'web_search', search_context_size: 'medium', user_location: { type: 'approximate', country: 'US' } }],
      parallel_tool_calls: true, max_output_tokens: 8000,
    });
    usage.input += res.usage?.input_tokens ?? 0; usage.output += res.usage?.output_tokens ?? 0;
    input.push(...res.output);
    const fnCalls = res.output.filter((o): o is Extract<OutputItem, { type: 'function_call' }> => o.type === 'function_call');
    for (const o of res.output) {
      if (o.type === 'web_search_call') {
        const a = (o as Extract<OutputItem, { type: 'web_search_call' }>).action;
        if (a?.query) emit({ type: 'web', query: a.query });
        for (const s of a?.sources ?? []) if (s.url) web.set(s.url, web.get(s.url) || s.title || s.url);
      }
      if (o.type === 'message') for (const c of (o as Extract<OutputItem, { type: 'message' }>).content) {
        if (c.type === 'output_text' && c.text) answer = c.text;
        for (const an of c.annotations ?? []) if (an.type === 'url_citation' && an.url) web.set(an.url, an.title || web.get(an.url) || an.url);
      }
    }
    if (!fnCalls.length) break;
    const outputs = await Promise.all(fnCalls.map(async (call) => {
      let args: Record<string, unknown> = {};
      try { args = JSON.parse(call.arguments || '{}'); } catch { /* reported below */ }
      if (++calls > MAX_TOOL_CALLS) return { type: 'function_call_output', call_id: call.call_id, output: 'Tool limit reached for this question. Answer with what you have and say what was not checked.' };
      const label = TOOL_LABEL[call.name]?.(args) ?? call.name;
      emit({ type: 'tool', tool: call.name, label, state: 'start' });
      const t0 = Date.now();
      try {
        const r = await runTool(call.name, args, c2, reg, state);
        log.push({ tool: call.name, args, ms: Date.now() - t0, ok: true, summary: r.summary, results: r.ids });
        emit({ type: 'tool', tool: call.name, label, state: 'done', summary: r.summary });
        return { type: 'function_call_output', call_id: call.call_id, output: r.text.slice(0, 60_000) };
      } catch (e) {
        const msg = e instanceof HttpError ? e.message : 'The tool failed.';
        if (!(e instanceof HttpError)) console.error('research tool', call.name, e);
        log.push({ tool: call.name, args, ms: Date.now() - t0, ok: false, summary: msg, results: [] });
        emit({ type: 'tool', tool: call.name, label, state: 'error', summary: msg });
        return { type: 'function_call_output', call_id: call.call_id, output: `Error: ${msg} Tell the user this source could not be checked.` };
      }
    }));
    input.push(...outputs);
    if (round === MAX_ROUNDS - 1) stopped = 'The research reached its step limit; the answer may be incomplete.';
  }
  if (!answer) answer = stopped ?? 'The research did not produce an answer. Try asking again, more specifically.';
  const cited = [...new Set([...answer.matchAll(/\[(r\d+)\]/g)].map((m) => m[1]))].filter((id) => reg.get(id));
  const all = reg.all();
  const order = (r: ResearchResult) => (cited.includes(r.id) ? cited.indexOf(r.id) : 1000 + Number(r.id.slice(1)));
  return { answer, results: all.sort((a, b) => order(a) - order(b)), cited, web: [...web].map(([url, title]) => ({ url, title })).slice(0, 30), tools: log, model, usage, stopped };
}
