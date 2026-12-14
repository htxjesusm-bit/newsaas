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
import { canRead, openaiConfigured, researchModel, runResearch, type CompanyRow, type MapView, type ResponsesClient } from './agent.js';

const DAILY_COMPANY_LIMIT = Number(process.env.RESEARCH_DAILY_LIMIT) || 200;
const MAX_RESULTS = 150;

let client: ResponsesClient | null = null;
/** Tests replace the OpenAI client. */
export function setResearchClient(c: ResponsesClient | null) { client = c; }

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
  if (!openaiConfigured() && !client) throw new HttpError(503, 'The research agent is not configured on this server (OPENAI_API_KEY is missing).');
  if (!company.billing_exempt) await requireActiveSubscription(m.companyId, m.userId);
  rateLimit(`research:${m.userId}`, 20, 3600_000);
  rateLimit(`research-co:${m.companyId}`, 60, 3600_000);
  await checkDailyLimit(m.companyId);

  const body = (req.body ?? {}) as { question?: unknown; history?: unknown; view?: unknown };
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > 2000) throw new HttpError(400, 'Ask a question of up to 2,000 characters.');
  const history = (Array.isArray(body.history) ? body.history : [])
    .filter((h): h is { role: 'user' | 'assistant'; content: string } => !!h && typeof h === 'object' && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
    .slice(-8).map((h) => ({ role: h.role, content: h.content.slice(0, 6000) }));
  const view = parseView(body.view);

  res.status(200);
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Accel-Buffering', 'no');
  const send = (o: unknown) => { if (!res.writableEnded) res.write(`${JSON.stringify(o)}\n`); };
  const t0 = Date.now();
  let out: Awaited<ReturnType<typeof runResearch>> | null = null, error: string | null = null;
  try {
    client ??= new OpenAI() as unknown as ResponsesClient;
    out = await runResearch({ client, question, history, ctx: { companyId: m.companyId, companyName: company.name, role: m.role, rows: () => companyRows(m), cache: db(), view }, onEvent: send });
    send({ type: 'done', ...out, results: out.results.slice(0, MAX_RESULTS) });
  } catch (e) {
    const status = e instanceof OpenAI.APIError ? e.status : e instanceof HttpError ? e.status : 500;
    error = e instanceof HttpError ? e.message : status === 401 ? 'The OpenAI key on the server was refused.' : status === 429 ? 'The AI service is busy or over its usage limit. Try again in a minute.' : 'The research could not be completed. Try again.';
    if (!(e instanceof HttpError)) console.error('research', e);
    send({ type: 'error', error });
  } finally {
    const entry = {
      company_id: m.companyId, user_id: m.userId, question: question.slice(0, 2000), model: out?.model ?? researchModel(), ms: Date.now() - t0, error,
      tools: out?.tools.map((t) => ({ tool: t.tool, args: t.args, ok: t.ok, ms: t.ms, summary: t.summary })) ?? [],
      sources: [...new Set([...(out?.results.map((r) => r.sourceUrl).filter(Boolean) ?? []), ...(out?.web.map((w) => w.url) ?? [])])].slice(0, 100),
      result_count: out?.results.length ?? 0, input_tokens: out?.usage.input ?? 0, output_tokens: out?.usage.output ?? 0,
    };
    console.log(JSON.stringify({ event: 'research', ...entry, question: undefined, user_id: undefined }));
    await db().from('ai_research_log').insert(entry).then(() => {}, () => {});
    res.end();
  }
}
