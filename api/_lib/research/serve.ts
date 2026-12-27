/**
 * POST /api/ai/assistant { mode: 'research', companyId, question, history?, view? } — streams NDJSON:
 *   {type:'status'|'tool'|'web', ...} while researching, then {type:'done', answer, results, cited, web, tools}
 *   or {type:'error', error}.
 * Access: company member, company AI opt-in, active subscription (or billing exempt), per-user and per-company limits.
 * Data: only the caller's company records the role may read (service role, filtered explicitly); public sources;
 * OpenAI with store:false. Every run is logged (table ai_research_log when present; always to the function log).
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import OpenAI from 'openai';
import { db, rateLimit, requireActiveSubscription, type Member } from '../db.js';
import { HttpError } from '../stripe.js';
import { canRead, FOCUS, openaiConfigured, researchModel, runResearch, type CompanyRow, type Focus, type MapView, type ResponsesClient, type SearchArea } from './agent.js';

const DAILY_COMPANY_LIMIT = Number(process.env.RESEARCH_DAILY_LIMIT) || 200;
const MAX_RESULTS = 150;

let client: ResponsesClient | null = null;
/** Tests replace the OpenAI client. */
export function setResearchClient(c: ResponsesClient | null) { client = c; }
/** The server's OpenAI client: key from the environment only, 90 s per request, 2 retries on rate limits and server errors. */
const openai = () => new OpenAI({ timeout: 90_000, maxRetries: 2 });

/** The client every OpenAI feature on the server uses (or the one a test put in its place). */
export const researchClient = (): ResponsesClient => client ?? (openai() as unknown as ResponsesClient);
export const hasTestClient = () => client !== null;

/** What a customer reads when the AI cannot answer. The owner's reason is in the server log and the connection test. */
export const AI_DOWN = 'Ractify AI is temporarily unavailable. Please try again soon.';
export function customerProblem(e: unknown): string {
  if (!(e instanceof OpenAI.APIError) || e instanceof OpenAI.APIConnectionError) return e instanceof Error && /timed? ?out|abort/i.test(e.message) ? 'Ractify AI did not answer in time. Please try again.' : AI_DOWN;
  return e.status === 429 && !/credit/.test(openaiProblem(e)) ? 'Ractify AI is busy. Please try again in a minute.' : AI_DOWN;
}

/** A plain explanation of an OpenAI failure for the site owner (the key is never included). */
export function openaiProblem(e: unknown): string {
  if (!(e instanceof OpenAI.APIError)) return e instanceof Error && /timed? ?out|abort/i.test(e.message) ? 'The AI service did not answer in time. Try again.' : 'The AI service could not be reached. Try again.';
  const x = e as { code?: string; type?: string; error?: { code?: string; type?: string } };
  const code = x.code ?? x.error?.code, type = x.type ?? x.error?.type;
  if (e.status === 401) return 'The OpenAI API key on the server was refused (wrong or revoked key).';
  if (code === 'insufficient_quota' || code === 'credit_balance_exhausted' || type === 'insufficient_quota') return 'The OpenAI account has no remaining credit or billing is not set up (platform.openai.com → Billing).';
  if (e.status === 404 || code === 'model_not_found') return `The OpenAI account cannot use the model "${researchModel()}". Set OPENAI_RESEARCH_MODEL to a model the account has.`;
  if (e.status === 403) return 'The OpenAI account or project does not allow this request (check the project\'s model and region permissions).';
  if (e.status === 429) return 'The AI service is busy or over its usage limit. Try again in a minute.';
  if (e.status === 400) return 'The AI service refused the request.';
  return 'The AI service had a problem. Try again.';
}

/** OpenAI's own status and error code/type (never the message, which can name the organization), for admins. */
function openaiCode(e: unknown): string {
  if (!(e instanceof OpenAI.APIError)) return '';
  const x = e as { code?: unknown; type?: unknown; error?: { code?: unknown; type?: unknown } };
  const parts = [e.status, x.code ?? x.error?.code, x.type ?? x.error?.type].filter((v) => typeof v === 'string' || typeof v === 'number').map(String).filter((v) => /^[\w.-]{1,60}$/.test(v));
  return parts.length ? ` (OpenAI: ${[...new Set(parts)].join(', ')})` : '';
}

/**
 * Connection test for Ractify's own administrators: is the key accepted, can the account use the configured model, and does a tiny
 * generation succeed (billing). Also lists the GPT models the account can use.
 */
export async function connectionTest(): Promise<{ ok: boolean; model: string; steps: { step: string; ok: boolean; detail: string }[]; models: string[] }> {
  const model = researchModel();
  const steps: { step: string; ok: boolean; detail: string }[] = [];
  if (!openaiConfigured()) return { ok: false, model, steps: [{ step: 'API key', ok: false, detail: 'OPENAI_API_KEY is not set on the server.' }], models: [] };
  const c = new OpenAI({ timeout: 30_000, maxRetries: 1 });
  let models: string[] = [];
  try {
    for await (const m of c.models.list()) if (/^(gpt|o\d)/.test(m.id)) models.push(m.id);
    models = models.sort();
    steps.push({ step: 'API key', ok: true, detail: `Accepted. ${models.length} GPT models available to this account.` });
  } catch (e) { steps.push({ step: 'API key', ok: false, detail: openaiProblem(e) }); return { ok: false, model, steps, models }; }
  steps.push(models.includes(model) ? { step: 'Model', ok: true, detail: `${model} is available.` } : { step: 'Model', ok: false, detail: `${model} is not in this account's model list. Set OPENAI_RESEARCH_MODEL to one of the listed models.` });
  try {
    const t0 = Date.now();
    await c.responses.create({ model, input: 'Reply with the word OK.', max_output_tokens: 64, store: false });
    steps.push({ step: 'Test request', ok: true, detail: `Answered in ${Date.now() - t0} ms.` });
  } catch (e) { steps.push({ step: 'Test request', ok: false, detail: `${openaiProblem(e)}${openaiCode(e)}` }); }
  return { ok: steps.every((x) => x.ok), model, steps, models };
}

/** Research usage for a company over the last 30 days (from ai_research_log; null when the table is not set up). */
export async function usageSummary(companyId: string) {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await db().from('ai_research_log').select('created_at, input_tokens, output_tokens, error').eq('company_id', companyId).gte('created_at', since).limit(5000);
  if (error) return null;
  const rows = (data ?? []) as { created_at: string; input_tokens: number; output_tokens: number; error: string | null }[];
  const today = new Date(Date.now() - 86_400_000).toISOString();
  return {
    questions30d: rows.length, questions24h: rows.filter((r) => r.created_at >= today).length, failed30d: rows.filter((r) => r.error).length,
    inputTokens30d: rows.reduce((n, r) => n + (r.input_tokens ?? 0), 0), outputTokens30d: rows.reduce((n, r) => n + (r.output_tokens ?? 0), 0), dailyLimit: DAILY_COMPANY_LIMIT,
  };
}

const finite = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
export function parseView(v: unknown): MapView | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const x = v as Record<string, unknown>;
  const c = x.center as unknown[];
  if (!Array.isArray(c) || c.length !== 2 || !c.every(finite) || Math.abs(c[0] as number) > 85 || Math.abs(c[1] as number) > 180) return undefined;
  const b = x.bounds as unknown[];
  return {
    center: [c[0] as number, c[1] as number], zoom: finite(x.zoom) ? (x.zoom as number) : undefined,
    bounds: Array.isArray(b) && b.length === 4 && b.every(finite) ? (b as [number, number, number, number]) : undefined,
    selectedId: typeof x.selectedId === 'string' ? x.selectedId.slice(0, 200) : undefined, projectId: typeof x.projectId === 'string' ? x.projectId.slice(0, 100) : undefined,
  };
}
/** The previous question's search area, sent back by the browser for follow-ups. */
export function parseArea(v: unknown): SearchArea | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const x = v as Record<string, unknown>;
  const c = x.center as unknown[];
  if (!Array.isArray(c) || c.length !== 2 || !c.every(finite) || Math.abs(c[0] as number) > 85 || Math.abs(c[1] as number) > 180) return undefined;
  const r = finite(x.radiusM) ? Math.min(500, Math.max(10, x.radiusM as number)) : 150;
  return { center: [c[0] as number, c[1] as number], radiusM: r, label: typeof x.label === 'string' ? x.label.slice(0, 160).replace(/[\r\n]/g, ' ') : 'previous search area' };
}

async function companyRows(m: Member): Promise<CompanyRow[]> {
  const rows: CompanyRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from('company_records').select('collection, id, data').eq('company_id', m.companyId).range(from, from + 999);
    if (error) throw new HttpError(500, 'Could not read company records.');
    rows.push(...((data ?? []) as CompanyRow[]));
    if (!data || data.length < 1000) break;
  }
  return rows.filter((r) => canRead(r.collection, m.role) && !r.collection.startsWith('ai.'));
}

async function checkDailyLimit(companyId: string) {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count, error } = await db().from('ai_research_log').select('id', { count: 'exact', head: true }).eq('company_id', companyId).gte('created_at', since);
  if (!error && (count ?? 0) >= DAILY_COMPANY_LIMIT) throw new HttpError(429, `Your company has used its ${DAILY_COMPANY_LIMIT} research questions for today. Try again tomorrow.`);
}

export async function research(req: VercelRequest, res: VercelResponse, m: Member, company: { name: string; billing_exempt: boolean | null }) {
  if (!openaiConfigured() && !client) { console.error('research: OPENAI_API_KEY is not set'); throw new HttpError(503, AI_DOWN); }
  if (!company.billing_exempt) await requireActiveSubscription(m.companyId, m.userId);
  rateLimit(`research:${m.userId}`, 20, 3600_000);
  rateLimit(`research-co:${m.companyId}`, 60, 3600_000);
  await checkDailyLimit(m.companyId);

  const body = (req.body ?? {}) as { question?: unknown; history?: unknown; view?: unknown; focus?: unknown; area?: unknown };
  const focus = (typeof body.focus === 'string' && body.focus in FOCUS ? body.focus : 'auto') as Focus;
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > 2000) throw new HttpError(400, 'Ask a question of up to 2,000 characters.');
  const history = (Array.isArray(body.history) ? body.history : [])
    .filter((h): h is { role: 'user' | 'assistant'; content: string } => !!h && typeof h === 'object' && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
    .slice(-8).map((h) => ({ role: h.role, content: h.content.slice(0, 6000) }));
  const area = parseArea(body.area);
  const view = parseView(body.view) ?? (area ? {} : undefined);
  if (view && area) view.area = area;

  res.status(200);
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Accel-Buffering', 'no');
  const send = (o: unknown) => { if (!res.writableEnded) res.write(`${JSON.stringify(o)}\n`); };
  const t0 = Date.now();
  let out: Awaited<ReturnType<typeof runResearch>> | null = null, error: string | null = null;
  try {
    out = await runResearch({ client: researchClient(), question, history, focus, deadlineMs: 120_000, ctx: { companyId: m.companyId, companyName: company.name, role: m.role, rows: () => companyRows(m), cache: db(), view }, onEvent: send });
    send({ type: 'done', ...out, results: out.results.slice(0, MAX_RESULTS) });
  } catch (e) {
    error = e instanceof HttpError ? e.message : openaiProblem(e);
    if (!(e instanceof HttpError)) console.error('research', e instanceof OpenAI.APIError ? `OpenAI ${e.status} ${(e as { code?: string }).code ?? ''}` : e instanceof Error ? e.message : 'error');
    send({ type: 'error', error: e instanceof HttpError ? e.message : customerProblem(e) });
  } finally {
    const entry = {
      company_id: m.companyId, user_id: m.userId, question: question.slice(0, 2000), model: out?.model ?? researchModel(), ms: Date.now() - t0, error, focus,
      tools: out?.tools.map((t) => ({ tool: t.tool, args: t.args, ok: t.ok, ms: t.ms, summary: t.summary })) ?? [],
      sources: [...new Set([...(out?.results.map((r) => r.sourceUrl).filter(Boolean) ?? []), ...(out?.web.map((w) => w.url) ?? [])])].slice(0, 100),
      result_count: out?.results.length ?? 0, input_tokens: out?.usage.input ?? 0, output_tokens: out?.usage.output ?? 0,
    };
    console.log(JSON.stringify({ event: 'research', ...entry, question: undefined, user_id: undefined }));
    await db().from('ai_research_log').insert(entry).then(() => {}, () => {});
    res.end();
  }
}

/**
 * Operator self-test (no company data): only with the RESEARCH_SELFTEST_TOKEN header. Runs the connection test, then one
 * real research question on public sources (geocoding, utility records, web search) with an empty company.
 */
export async function selfTest(req: VercelRequest) {
  const want = process.env.RESEARCH_SELFTEST_TOKEN ?? '';
  const got = String(req.headers['x-selftest-token'] ?? '');
  const { timingSafeEqual } = await import('node:crypto');
  if (want.length < 32 || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) throw new HttpError(404, 'Not found.');
  rateLimit('research-selftest', 6, 3600_000);
  const conn = await connectionTest();
  if (!conn.ok) return { connection: conn };
  const q = typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.slice(0, 500) : 'Find fiber and telecom infrastructure near 600 4th Ave, Seattle, WA. Use web search to say who publishes Seattle utility GIS data.';
  const follow = typeof req.query.followup === 'string' ? req.query.followup.slice(0, 500) : '';
  const focus = (typeof req.query.focus === 'string' && req.query.focus in FOCUS ? req.query.focus : 'auto') as Focus;
  const ask = async (question: string, history: { role: 'user' | 'assistant'; content: string }[], area?: SearchArea) => {
    const t0 = Date.now();
    const out = await runResearch({ client: client ?? (openai() as unknown as ResponsesClient), question, history, focus,
      ctx: { companyId: 'selftest', companyName: 'Ractify self-test', role: 'owner', rows: async () => [], cache: db(), view: area ? { area } : undefined } });
    return { out, report: { question, ms: Date.now() - t0, model: out.model, answer: out.answer, cited: out.cited, results: out.results.length, kinds: [...new Set(out.results.map((r) => r.attributes['Utility type'] ?? r.kind))], web: out.web, tools: out.tools.map((t) => ({ tool: t.tool, ok: t.ok, ms: t.ms, summary: t.summary })), actions: out.actions, area: out.area, usage: out.usage, stopped: out.stopped } };
  };
  try {
    const first = await ask(q, []);
    const second = follow && first.out.answer ? await ask(follow, [{ role: 'user', content: q }, { role: 'assistant', content: first.out.answer }], first.out.area) : null;
    return { connection: conn, research: first.report, followup: second?.report };
  } catch (e) { return { connection: conn, research: { error: openaiProblem(e) } }; }
}
