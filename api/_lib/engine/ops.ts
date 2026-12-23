/**
 * Data operations center actions on /api/gis/public (platform administrators only; company owners are not).
 *   ops_me                                   { admin }
 *   ops_summary                              totals, by state and category, jobs, matches, coverage gaps, recent jobs
 *   ops_land { state? }                      squares of land with a public record, by state or drawn for one state
 *   ops_connections                          connected publishers, layers that did not answer, sources not connected
 *   ops_gaps                                 this month's background search of land without records
 *   ops_systems                              water systems: mains found per EPA service area, and the utility-by-utility search
 *   ops_coverage { state? }                  public records found by state, or by county and city of one state
 *   ops_sources { filter, page }             catalog with review / license / health
 *   ops_source { layerId }                   one source: inspection, records stored, versions, its jobs
 *   ops_source_update { layerId, ... }       approve / reject / disable, license status, evidence class, refresh
 *   ops_enqueue { what, states?, layerId? }  discovery, data.gov, harvest, health, conflation, or a short worker run
 *   ops_jobs { status?, kind?, page }        processing history
 *   ops_job_retry { id }
 *   ops_matches { status?, relation?, page } record matches between sources
 *   ops_match_review { id, status }          confirm / reject / reopen a match (human decision)
 *   ops_match_ai { id }                      AI written assessment of a match (advice only; status unchanged)
 */
import { gapProgress } from './gaps.js';
import { homesProgress } from './homes.js';
import { neighborhoodReport } from '../neighborhoods.js';
import { systemsProgress } from './systems.js';
import Anthropic from '@anthropic-ai/sdk';
import type { VercelRequest } from '@vercel/node';
import { authUser, db, rateLimit } from '../db.js';
import { HttpError } from '../stripe.js';
import { ENGINE_TERMS } from './discovery.js';
import { queueDiscovery } from './discovery.js';
import { harvestable, type SourceRow } from './harvest.js';
import { enqueue, logAdminAction, type JobKind } from './jobs.js';
import { STATE_INDEX, US_STATES } from './states.js';
import { workerTick } from './worker.js';
import { coverageReport } from '../usCoverage.js';
import { connections, gridReport } from '../usGrid.js';

const CATEGORIES = ['water', 'sewer', 'storm', 'gas', 'pipeline', 'electric', 'telecom', 'pole', 'handhole', 'vault', 'cabinet', 'splice_closure', 'utility'];
const PRIORITY_CATEGORIES = ['water', 'sewer', 'storm', 'gas', 'electric', 'telecom'];
const PAGE = 50;
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

async function requireAdmin(req: VercelRequest) {
  const user = await authUser(req);
  const { data, error } = await db().from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (error) throw new HttpError(503, /does not exist|schema cache/i.test(error.message) ? 'Run migration 20261214000002_data_engine.sql to enable data operations.' : 'Could not check administrator access.');
  if (!data) throw new HttpError(403, 'Only Ractify platform administrators can use data operations.');
  return user;
}

/** Every evidence class the store allows (gis migration 20261214000002). */
const EVIDENCE = ['official_record', 'digitized_drawing', 'customer_record', 'field_collected', 'independently_verified', 'ai_inferred', 'unverified_observation'] as const;

/** Every source, each page starting after the last id of the one before: row numbers would read the list again from the top every time. */
async function allSources<T extends { layer_id: string }>(d: ReturnType<typeof db>, columns: string): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const { data, error } = await d.from('public_gis_sources').select(columns).gt('layer_id', out.length ? out[out.length - 1].layer_id : '').order('layer_id').limit(1000);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as unknown as T[]));
    if ((data ?? []).length < 1000) return out;
  }
}

/**
 * The totals of the overview. The database function gis_ops_summary counted every stored record five times over and ran
 * into the time limit as the tables grew. Sources are counted here. Jobs are counted by their indexes, exactly up to 1,000
 * and estimated above. Stored records run to millions and use the database's own running estimate.
 */
async function opsSummary(d: ReturnType<typeof db>) {
  type S = { layer_id: string; review_status: string; status: string | null; last_harvest_at: string | null; license_status: string | null; states: string[] | null; category: string | null };
  const day = new Date(Date.now() - 864e5).toISOString(), week = new Date(Date.now() - 7 * 864e5).toISOString();
  const jobs = () => d.from('gis_jobs').select('id', { count: 'estimated', head: true }), stored = () => d.from('public_gis_features').select('layer_id', { count: 'planned', head: true });
  // No rows are asked for, only the count. A count that does not finish is shown as unknown and never takes the page with it.
  type Counted = PromiseLike<{ count: number | null; error: unknown }>;
  const num = async (q: { limit: (n: number) => Counted }) => { const r = await q.limit(0); return r.error ? null : r.count; };
  const [src, queued, running, failed24h, done24h, last, total, removed, changedLast7d] = await Promise.all([
    allSources<S>(d, 'layer_id, review_status, status, last_harvest_at, license_status, states, category'),
    num(jobs().eq('status', 'queued')), num(jobs().eq('status', 'running')), num(jobs().eq('status', 'failed').gt('finished_at', day)), num(jobs().eq('status', 'done').gt('finished_at', day)),
    d.from('gis_jobs').select('finished_at').not('finished_at', 'is', null).order('finished_at', { ascending: false }).limit(1),
    num(stored()), num(stored().not('removed_at', 'is', null)), num(stored().gt('processed_at', week).gt('version', 1)),
  ]);
  const by = async (column: string, values: readonly string[]) => Object.fromEntries((await Promise.all(values.map(async (v) => [v, await num(stored().is('removed_at', null).eq(column, v))] as const))).filter(([, k]) => (k ?? 0) > 1));
  const n = (f: (s: S) => unknown) => src.reduce((k, s) => k + (f(s) ? 1 : 0), 0), byState: Record<string, number> = {}, byCategory: Record<string, number> = {};
  for (const s of src) if (s.review_status !== 'rejected') { for (const x of s.states ?? []) byState[x] = (byState[x] ?? 0) + 1; const c = s.category ?? 'unclassified'; byCategory[c] = (byCategory[c] ?? 0) + 1; }
  return {
    src, sources: { total: src.length, approved: n((s) => s.review_status === 'approved'), pending: n((s) => s.review_status === 'pending'), rejected: n((s) => s.review_status === 'rejected'), disabled: n((s) => s.review_status === 'disabled'),
      active: n((s) => s.review_status === 'approved' && (s.status === 'ok' || s.status === 'degraded')), down: n((s) => s.status === 'down'), harvested: n((s) => s.last_harvest_at), licenseUnreviewed: n((s) => s.license_status === 'unreviewed'), licenseRestricted: n((s) => s.license_status === 'restricted') },
    byState, byCategory, features: { total, removed, changedLast7d }, featuresByCategory: await by('category', Object.keys(byCategory)), featuresByEvidence: await by('evidence_class', EVIDENCE),
    jobs: { queued, running, failed24h, done24h, lastFinished: (last.data as { finished_at: string }[] | null)?.[0]?.finished_at ?? null },
  };
}

export async function opsAction(req: VercelRequest, body: Record<string, unknown>) {
  const action = String(body.action);
  if (action === 'ops_me') {
    const user = await authUser(req);
    const { data, error } = await db().from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle();
    return { admin: !error && !!data, setupNeeded: error && /does not exist|schema cache/i.test(error.message) ? 'Run migration 20261214000002_data_engine.sql.' : undefined };
  }
  const user = await requireAdmin(req);
  rateLimit(`ops:${user.id}`, 1200, 3600_000);
  const d = db();

  if (action === 'ops_summary') {
    const [{ src, ...summary }, { data: recent }, { data: failed }] = await Promise.all([
      opsSummary(d).catch((e: Error) => { throw new HttpError(500, `Summary failed: ${e.message}`); }),
      d.from('gis_jobs').select('id, kind, status, dedupe_key, payload, attempts, error, result, created_by, created_at, started_at, finished_at').order('id', { ascending: false }).limit(25),
      d.from('gis_jobs').select('id, kind, dedupe_key, attempts, error, finished_at, payload').eq('status', 'failed').order('finished_at', { ascending: false }).limit(25),
    ]);
    const approved = src.filter((s) => s.review_status === 'approved');
    // Coverage gaps: priority utility types with no approved source in a state. National registry sources (EIA,
    // HIFLD) cover transmission only and do not fill these gaps.
    const have = new Set<string>();
    for (const s of approved) for (const st of s.states ?? []) have.add(`${st}:${s.category}`);
    const gaps = US_STATES.map((s) => ({ state: s.abbr, name: s.name, missing: PRIORITY_CATEGORIES.filter((c) => !have.has(`${s.abbr}:${c}`)) })).filter((g) => g.missing.length);
    const { data: swept } = await d.from('public_gis_discovery_cells').select('cell, searched_at').like('cell', 'state:%');
    return { summary, gaps, recent, failed, statesSearched: (swept ?? []).length, statesTotal: US_STATES.length, worker: await workerStatus() };
  }

  if (action === 'ops_land') return gridReport(str(body.state, 2) || undefined);
  if (action === 'ops_connections') return connections();
  if (action === 'ops_gaps') return gapProgress(d);
  if (action === 'ops_homes') return homesProgress(d);
  if (action === 'ops_neighborhoods') return neighborhoodReport({ state: str(body.state, 2) || undefined, county: str(body.county, 5) || undefined, status: str(body.status, 12) || undefined, kind: str(body.kind, 10) || undefined, page: Number(body.page) || 0 }, d);
  if (action === 'ops_systems') return systemsProgress(d);
  if (action === 'ops_coverage') return coverageReport(str(body.state, 2) || undefined);

  if (action === 'ops_sources') {
    const f = (body.filter ?? {}) as Record<string, unknown>;
    const page = Math.max(0, Math.min(1000, Number(body.page) || 0));
    let q = d.from('public_gis_sources').select('layer_id, kind, title, provider, url, category, geometry_type, data_format, review_status, license_status, status, states, record_count, harvested_records, last_harvest_at, last_edit, last_checked, completeness, discovered_via, crs, updated_at', { count: 'exact' });
    if (['pending', 'approved', 'rejected', 'disabled'].includes(str(f.review))) q = q.eq('review_status', str(f.review));
    if (['registry', 'discovered'].includes(str(f.kind))) q = q.eq('kind', str(f.kind));
    if (STATE_INDEX.has(str(f.state))) q = q.contains('states', [str(f.state)]);
    if (CATEGORIES.includes(str(f.category))) q = q.eq('category', str(f.category));
    if (['ok', 'degraded', 'down', 'unknown'].includes(str(f.health))) q = q.eq('status', str(f.health));
    if (['unreviewed', 'restricted', 'public_domain', 'open_license', 'terms_of_use'].includes(str(f.license))) q = q.eq('license_status', str(f.license));
    // PostgREST filter syntax: keep letters, digits, spaces and hyphens only.
    const text = str(f.q, 80).replace(/[^\p{L}\p{N}\s-]/gu, ' ').trim();
    if (text) q = q.or(`title.ilike.%${text}%,provider.ilike.%${text}%,url.ilike.%${text}%`);
    const { data, count, error } = await q.order('updated_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new HttpError(500, `Catalog query failed: ${error.message}`);
    return { sources: data, total: count ?? 0, page, pageSize: PAGE };
  }

  if (action === 'ops_source') {
    const id = str(body.layerId, 80);
    const { data: s } = await d.from('public_gis_sources').select('*').eq('layer_id', id).maybeSingle();
    if (!s) throw new HttpError(404, 'Source not found.');
    const [{ count: stored }, { count: removed }, { count: versions }, { data: jobs }] = await Promise.all([
      d.from('public_gis_features').select('layer_id', { count: 'exact', head: true }).eq('layer_id', id).is('removed_at', null),
      d.from('public_gis_features').select('layer_id', { count: 'exact', head: true }).eq('layer_id', id).not('removed_at', 'is', null),
      d.from('public_gis_feature_versions').select('layer_id', { count: 'exact', head: true }).eq('layer_id', id),
      d.from('gis_jobs').select('id, kind, status, attempts, error, result, created_at, finished_at').or(`dedupe_key.eq.harvest:${id},dedupe_key.eq.conflate-layer:${id},dedupe_key.eq.inspect:${id}`).order('id', { ascending: false }).limit(20),
    ]);
    return { source: s, stored: stored ?? 0, removed: removed ?? 0, versions: versions ?? 0, jobs, harvestBlockedBy: harvestable(s as SourceRow) };
  }

  if (action === 'ops_source_update') {
    const id = str(body.layerId, 80);
    const { data: s } = await d.from('public_gis_sources').select('*').eq('layer_id', id).maybeSingle();
    if (!s) throw new HttpError(404, 'Source not found.');
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString(), reviewed_by: user.id, reviewed_at: new Date().toISOString() };
    const changes: string[] = [];
    const review = str(body.review_status);
    if (review) {
      if (!['pending', 'approved', 'rejected', 'disabled'].includes(review)) throw new HttpError(400, 'Unknown review status.');
      if (review === 'approved' && (s.license_status === 'restricted' || (str(body.license_status) || s.license_status) === 'restricted')) throw new HttpError(400, 'A restricted source cannot be approved.');
      if (review === 'approved' && s.kind === 'discovered' && !s.inspection?.inspected && s.data_format?.startsWith('arcgis')) throw new HttpError(400, 'Inspect the layer before approving it.');
      patch.review_status = review; changes.push(`review → ${review}`);
    }
    const lic = str(body.license_status);
    if (lic) {
      if (!['public_domain', 'open_license', 'terms_of_use', 'unreviewed', 'restricted'].includes(lic)) throw new HttpError(400, 'Unknown license status.');
      patch.license_status = lic; changes.push(`license → ${lic}`);
      if (lic === 'restricted' && s.review_status === 'approved') { patch.review_status = 'disabled'; changes.push('disabled (restricted)'); }
    }
    const ev = str(body.evidence_class);
    if (ev) {
      // A source can only be a documented record or an unverified observation; verification needs field evidence.
      if (!['official_record', 'unverified_observation'].includes(ev)) throw new HttpError(400, 'A public source can be an official documented record or an unverified observation only.');
      patch.evidence_class = ev; changes.push(`evidence → ${ev}`);
    }
    if (body.refresh_hours !== undefined) {
      const h = Number(body.refresh_hours);
      if (!Number.isInteger(h) || h < 24 || h > 24 * 365) throw new HttpError(400, 'Refresh must be between 24 hours and a year.');
      patch.refresh_hours = h; changes.push(`refresh every ${h} h`);
    }
    const cat = str(body.category);
    if (cat) { if (!CATEGORIES.includes(cat)) throw new HttpError(400, 'Unknown category.'); patch.category = cat; patch.utility_types = [cat]; changes.push(`category → ${cat}`); }
    const note = str(body.note, 1000);
    if (note) patch.review_note = note;
    if (!changes.length && !note) throw new HttpError(400, 'Nothing to change.');
    const { error } = await d.from('public_gis_sources').update(patch).eq('layer_id', id);
    if (error) throw new HttpError(500, `Update failed: ${error.message}`);
    // Records already stored keep their history; a disabled or rejected source simply stops being served and collected.
    // Approving shows the layer live from its publisher. Copying its records into the store is a separate choice (Collect now).
    await logAdminAction(d, user.id, `${s.title ?? id}: ${changes.join(', ') || 'note'}${note ? ` (${note.slice(0, 200)})` : ''}`, { layerId: id });
    return { ok: true, changes };
  }

  if (action === 'ops_enqueue') {
    const what = str(body.what);
    const by = user.id;
    let queued = 0;
    if (what === 'discover_states') {
      const states = (Array.isArray(body.states) ? body.states : []).map((x) => str(x, 2).toUpperCase()).filter((x) => STATE_INDEX.has(x));
      if (!states.length) throw new HttpError(400, 'Choose at least one state.');
      queued = await queueDiscovery(d, states, by, false);
    } else if (what === 'discover_all') queued = await queueDiscovery(d, US_STATES.map((s) => s.abbr), by, true);
    else if (what === 'datagov') queued = await queueDiscovery(d, [], by, true);
    else if (what === 'probe') queued = (await enqueue(d, 'probe_sources', `probe:manual:${Date.now()}`, {}, { priority: 2, by })) ? 1 : 0;
    else if (what === 'harvest' || what === 'conflate_layer' || what === 'inspect') {
      const id = str(body.layerId, 80);
      const { data: s } = await d.from('public_gis_sources').select('*').eq('layer_id', id).maybeSingle();
      if (!s) throw new HttpError(404, 'Source not found.');
      if (what === 'harvest') { const why = harvestable(s as SourceRow); if (why) throw new HttpError(400, why); }
      const kind: JobKind = what === 'harvest' ? 'harvest_layer' : what === 'inspect' ? 'inspect_layer' : 'conflate_area';
      const key = what === 'harvest' ? `harvest:${id}` : what === 'inspect' ? `inspect:${id}` : `conflate-layer:${id}`;
      queued = (await enqueue(d, kind, key, what === 'inspect' ? { url: s.url, title: s.title, owner: s.provider, via: s.discovered_via ?? 'admin' } : { layerId: id }, { priority: 2, by })) ? 1 : 0;
    } else if (what === 'run_worker') {
      rateLimit(`ops-run:${user.id}`, 20, 3600_000);
      return { ran: await workerTick(d, 50_000) };
    } else throw new HttpError(400, 'Unknown action.');
    await logAdminAction(d, by, `Queued ${what}${body.layerId ? ` for ${str(body.layerId, 80)}` : ''}: ${queued} job(s)`);
    return { queued };
  }

  if (action === 'ops_jobs') {
    const page = Math.max(0, Math.min(1000, Number(body.page) || 0));
    let q = d.from('gis_jobs').select('id, kind, status, dedupe_key, payload, attempts, max_attempts, run_after, started_at, finished_at, error, result, created_by, created_at', { count: 'exact' });
    if (['queued', 'running', 'done', 'failed', 'cancelled'].includes(str(body.status))) q = q.eq('status', str(body.status));
    if (str(body.kind)) q = q.eq('kind', str(body.kind));
    const { data, count, error } = await q.order('id', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new HttpError(500, error.message);
    return { jobs: data, total: count ?? 0, page, pageSize: PAGE };
  }
  if (action === 'ops_job_retry') {
    const { error } = await d.from('gis_jobs').update({ status: 'queued', attempts: 0, run_after: new Date().toISOString(), error: null, finished_at: null }).eq('id', Number(body.id)).in('status', ['failed', 'cancelled']);
    if (error) throw new HttpError(409, 'That job cannot be retried (another one with the same key may be waiting).');
    return { ok: true };
  }

  if (action === 'ops_matches') {
    const page = Math.max(0, Math.min(1000, Number(body.page) || 0));
    let q = d.from('gis_feature_matches').select('*', { count: 'exact' });
    if (['proposed', 'confirmed', 'rejected'].includes(str(body.status))) q = q.eq('status', str(body.status));
    if (['same_asset_probable', 'partial_overlap', 'parallel_nearby', 'attribute_conflict'].includes(str(body.relation))) q = q.eq('relation', str(body.relation));
    const { data, count, error } = await q.order('score', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new HttpError(500, error.message);
    return { matches: data, total: count ?? 0, page, pageSize: PAGE };
  }
  if (action === 'ops_match_review') {
    const status = str(body.status);
    if (!['proposed', 'confirmed', 'rejected'].includes(status)) throw new HttpError(400, 'Unknown status.');
    const { error } = await d.from('gis_feature_matches').update({ status, method: status === 'proposed' ? 'rules' : 'human', reviewed_by: user.id, reviewed_at: new Date().toISOString() }).eq('id', Number(body.id));
    if (error) throw new HttpError(500, error.message);
    await logAdminAction(d, user.id, `Match ${Number(body.id)} → ${status}`);
    return { ok: true };
  }
  if (action === 'ops_match_ai') return { note: await aiAssess(Number(body.id), user.id) };

  throw new HttpError(400, 'Unknown data operations action.');
}

async function workerStatus() {
  const { data } = await db().from('gis_worker_config').select('updated_at').eq('id', true).maybeSingle();
  const { data: last } = await db().from('gis_jobs').select('finished_at').eq('kind', 'schedule_refresh').eq('status', 'done').order('finished_at', { ascending: false }).limit(1);
  return { scheduled: !!data, lastScheduleRun: last?.[0]?.finished_at ?? null, termsPerState: ENGINE_TERMS.length };
}

let client: Anthropic | null = null;
const AI_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['assessment', 'reasons', 'checks'],
  properties: {
    assessment: { type: 'string', enum: ['likely_same_asset', 'likely_different_assets', 'insufficient_evidence'] },
    reasons: { type: 'string' },
    checks: { type: 'array', items: { type: 'string' } },
  },
};

/** Written AI assessment of one match. Advice only: it is stored as a note and never changes the match status. */
async function aiAssess(id: number, by: string) {
  if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(503, 'AI is not configured on the server (ANTHROPIC_API_KEY).');
  rateLimit(`ops-ai:${by}`, 60, 3600_000);
  const d = db();
  const { data: m } = await d.from('gis_feature_matches').select('*').eq('id', id).maybeSingle();
  if (!m) throw new HttpError(404, 'Match not found.');
  const rec = async (layer: string, rid: string) => (await d.from('public_gis_features').select('layer_id, source_record_id, category, noun, name, owner, agency, source_class, evidence_class, attributes, installed, source_updated, retrieved_at').eq('layer_id', layer).eq('source_record_id', rid).maybeSingle()).data;
  const [a, b] = await Promise.all([rec(m.a_layer, m.a_id), rec(m.b_layer, m.b_id)]);
  client ??= new Anthropic();
  const response = await client.beta.messages.create({
    model: 'claude-opus-5-5', max_tokens: 4000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: AI_SCHEMA } },
    system: 'You review possible duplicate utility records from different published GIS sources for a utility-infrastructure database. Decide only from the measurements and attributes given. Records from different publishers often digitize the same pipe a few meters apart; different pipes can also run parallel in the same street. Never claim a location is verified: published records are not field verification. If the evidence does not settle it, answer insufficient_evidence and list what a reviewer should check.',
    messages: [{ role: 'user', content: JSON.stringify({ measurements: { relation: m.relation, distance_m: m.distance_m, hausdorff_m: m.hausdorff_m, overlap_ratio: m.overlap_ratio, attributes_agree: m.attr_agree, attributes_conflict: m.attr_conflict, newer_side: m.newer_side }, record_a: a, record_b: b }) }],
  });
  if (response.stop_reason === 'refusal') throw new HttpError(422, 'The AI could not assess this match.');
  const text = response.content.flatMap((c) => (c.type === 'text' ? [c.text] : [])).join('');
  let parsed: { assessment: string; reasons: string; checks: string[] };
  try { parsed = JSON.parse(text); } catch { throw new HttpError(502, 'The AI answer could not be read.'); }
  const note = `AI (advice, not a decision): ${parsed.assessment.replace(/_/g, ' ')}. ${parsed.reasons}${parsed.checks?.length ? ` Check: ${parsed.checks.join('; ')}.` : ''}`.slice(0, 2000);
  await d.from('gis_feature_matches').update({ ai_note: note, updated_at: new Date().toISOString() }).eq('id', id);
  return note;
}
