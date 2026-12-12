import Anthropic from '@anthropic-ai/sdk';
import { db, handler, rateLimit, requireActiveSubscription, requireMember } from '../_lib/db.js';
import { HttpError } from '../_lib/stripe.js';

/**
 * Company AI assistant (read-only Q&A over the company's own records).
 *  GET   ?companyId=   -> { configured, enabled, canManage }
 *  PATCH { companyId, enabled } -> owner/admin turns the assistant on or off for the company
 *  POST  { companyId, question, history? } -> { answer, sources }
 * Safety: membership, subscription and the company opt-in are checked on every call; only collections the
 * caller's role may read are sent; the model is told to answer only from those records and to cite them.
 * It cannot change data. The API key lives only in the server environment (ANTHROPIC_API_KEY).
 */
const MODEL = 'claude-opus-5-5';
const ADMINS = ['owner', 'admin'];
const MANAGERS = ['owner', 'admin', 'project_manager'];
const MAX_CONTEXT_CHARS = 300_000;

let client: Anthropic | null = null;
const configured = () => Boolean(process.env.ANTHROPIC_API_KEY);

/** Mirrors core/data/permissions.ts read rules: finance and staff/approval records are manager-only. */
function canRead(collection: string, role: string) {
  if (collection.startsWith('finance.') || collection === 'approvals' || collection === 'staff' || collection === 'ai.rules') return MANAGERS.includes(role);
  return true;
}

async function companySettings(companyId: string) {
  const { data, error } = await db().from('companies').select('name, settings, billing_exempt').eq('id', companyId).maybeSingle();
  if (error || !data) throw new HttpError(404, 'Company not found.');
  return data as { name: string; settings: Record<string, unknown> | null; billing_exempt: boolean | null };
}

/** Short, human label for a record so the UI can show sources. */
function labelFor(collection: string, d: Record<string, unknown>) {
  const v = d.name ?? d.title ?? d.code ?? d.number ?? d.description ?? d.item ?? d.text;
  return typeof v === 'string' ? v.slice(0, 80) : collection;
}

const SYSTEM = `You are the assistant inside a construction-management application used by a fiber-optic / telecommunications contractor.
Answer the user's question using ONLY the company records provided in the <records> block. Each record starts with an id in square brackets, like [projects:abc123].
Rules:
- Cite every record you rely on by writing its id in square brackets exactly as given. Do not invent ids.
- If the records do not contain the answer, say so plainly and suggest where in the app the user could record or find it. Never guess figures, dates, locations or names.
- Never state or imply that an area is clear of underground utilities, that excavation is safe, that test results are certified, or that a permit or approval exists unless a record says so. Remind the user that 811 locates and field verification are required when digging is discussed.
- Estimates and projections must be labeled as such. Financial records are internal job-costing data, not the software subscription.
- You cannot change any data. If the user asks you to make a change, explain where in the app they can do it.
- Be concise and practical. Use short paragraphs or bullet lists. US units and dates.`;

export default handler(['GET', 'PATCH', 'POST'], async (req) => {
  const q = req.method === 'GET' ? req.query : (req.body ?? {});
  const m = await requireMember(req, q.companyId);
  const company = await companySettings(m.companyId);
  const enabled = company.settings?.aiAssistant === true;

  if (req.method === 'GET') return { configured: configured(), enabled, canManage: ADMINS.includes(m.role) };

  if (req.method === 'PATCH') {
    if (!ADMINS.includes(m.role)) throw new HttpError(403, 'Only owners and admins can change this setting.');
    const next = { ...(company.settings ?? {}), aiAssistant: Boolean((req.body as { enabled?: unknown }).enabled) };
    const { error } = await db().from('companies').update({ settings: next }).eq('id', m.companyId);
    if (error) throw new HttpError(500, 'Could not save the setting.');
    return { configured: configured(), enabled: next.aiAssistant, canManage: true };
  }

  // POST: ask a question
  if (!configured()) throw new HttpError(503, 'The AI assistant is not configured on this server.');
  if (!enabled) throw new HttpError(403, 'The AI assistant is turned off for this company. An owner or admin can turn it on in AI & Automation → Setup.');
  if (!company.billing_exempt) await requireActiveSubscription(m.companyId, m.userId);
  rateLimit(`ai:${m.userId}`, 40, 3600_000);

  const body = req.body as { question?: unknown; history?: unknown };
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > 2000) throw new HttpError(400, 'Ask a question of up to 2,000 characters.');
  const history = (Array.isArray(body.history) ? body.history : [])
    .filter((h): h is { role: 'user' | 'assistant'; content: string } => !!h && typeof h === 'object' && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
    .slice(-6).map((h) => ({ role: h.role, content: h.content.slice(0, 4000) }));

  // Load this company's records (service role, explicitly filtered by company and by the caller's role).
  const rows: { collection: string; id: string; data: Record<string, unknown> }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from('company_records').select('collection, id, data').eq('company_id', m.companyId).range(from, from + 999);
    if (error) throw new HttpError(500, 'Could not read company records.');
    rows.push(...((data ?? []) as typeof rows));
    if (!data || data.length < 1000) break;
  }
  const visible = rows.filter((r) => canRead(r.collection, m.role) && !r.collection.startsWith('ai.'));
  const index = new Map<string, string>();
  let context = '', truncated = false;
  for (const r of visible) {
    const key = `${r.collection}:${r.id}`;
    const { companyId: _c, history: _h, ...rest } = r.data as Record<string, unknown>;
    const line = `[${key}] ${JSON.stringify(rest)}\n`;
    if (context.length + line.length > MAX_CONTEXT_CHARS) { truncated = true; break; }
    context += line;
    index.set(key, labelFor(r.collection, r.data));
  }

  client ??= new Anthropic();
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium' },
    system: [{ type: 'text', text: SYSTEM }, { type: 'text', text: `Company: ${company.name}. Today: ${new Date().toISOString().slice(0, 10)}. Your role in this company: ${m.role}.${truncated ? ' Note: only part of the company records fit; say so if the answer may be incomplete.' : ''}\n<records>\n${context || '(no records yet)'}</records>`, cache_control: { type: 'ephemeral' } }],
    messages: [...history, { role: 'user', content: question }],
  });

  if (response.stop_reason === 'refusal') return { answer: 'The assistant could not answer this question. Try rephrasing it.', sources: [] };
  const answer = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim();
  const cited = [...new Set([...answer.matchAll(/\[([a-zA-Z.]+:[^\]\s]+)\]/g)].map((x) => x[1]))].filter((k) => index.has(k));
  return { answer, sources: cited.map((k) => { const [collection, ...id] = k.split(':'); return { collection, id: id.join(':'), label: index.get(k)! }; }) };
});
