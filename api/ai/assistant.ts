import { db, handler, rateLimit, requireActiveSubscription, requireMember } from '../_lib/db.js';
import { HttpError } from '../_lib/stripe.js';
import { geomPoints, nearbyFacts, validGeom, type MapRecord } from '../_lib/spatial.js';
import { cloudNear, publicNear, publicNote } from '../_lib/gisNearby.js';
import { VERIFICATION, VERIFICATION_ORDER, statusFrom, type VerificationStatus } from '../_lib/verificationRules.js';
import { aiReady, askAi, requireAi, type AskPart } from '../_lib/aiAsk.js';
import { connectionTest, research, selfTest, usageSummary } from '../_lib/research/serve.js';
import { describe as describeProject } from '../_lib/research/describe.js';
import { addressIn, geocode, spotIn, type Choice } from '../_lib/research/places.js';
import { addressReport, reportText } from '../_lib/addressReport.js';
import type { AddressReport } from '../../src/core/gis/addressReport.js';
import { isRemovedCollection } from '../_lib/removedCollections.js';

/** Verification status of a stored map record (geometry problems are reported separately by the map). */
function recordStatus(d: Record<string, unknown>): VerificationStatus {
  const q = d.quality as { level?: string } | undefined;
  return statusFrom({ confidence: d.confidence as string, constructionStatus: d.constructionStatus as string, evidence: d.evidence as never, collectionMethod: d.collectionMethod as string, details: d.details as never, source: d.source as string, qualityLevel: q?.level }).status;
}

/**
 * Company AI assistant (read-only Q&A over the company's own records).
 *  GET   ?companyId=   -> { configured, enabled, canManage }
 *  PATCH { companyId, enabled } -> owner/admin turns the assistant on or off for the company
 *  GET   ?companyId=&check=openai -> Ractify administrators: OpenAI connection test (key, model, a tiny request)
 *  GET   ?companyId=&usage=1 -> owner/admin: research usage over 30 days
 *  POST  { companyId, mode: 'research', question, history?, view?, focus? } -> NDJSON stream from the research agent (see _lib/research/serve.ts)
 *  POST  { companyId, mode: 'describe', text } -> { text, check }: a project description rewritten for the user to review
 *  POST  { companyId, question, history?, map?: { selectedId?, at?: [lat, lng], radiusM? }, image?: { mediaType, data } } -> { answer, sources, report?, choices? }
 *        `report` is the full report of the address in the question, or of a spot with nothing on record close by;
 *        `choices` are the places an unclear address may be, each with the question to ask about it.
 *        `map` adds distances the server computes from stored geometry; `image` (a field photo) is analyzed for
 *        possible asset types, labeled as suggestions that need human confirmation.
 * Safety: membership, subscription and the company opt-in are checked on every call; only collections the
 * caller's role may read are sent; the model is told to answer only from those records and to cite them.
 * It cannot change data. The API key lives only in the server environment (OPENAI_API_KEY).
 */
const ADMINS = ['owner', 'admin'];
const MANAGERS = ['owner', 'admin', 'project_manager'];
const MAX_CONTEXT_CHARS = 300_000;

const configured = aiReady;

/** The question is about the spot on the screen, not about the company's work or one of its routes. */
const aboutHere = (q: string) => /\b(?:here|near(?:by|est)?|closest|around|under(?:ground|neath)?|beneath|below|this (?:area|spot|place|location|address|site|street|corner|lot|house|building|property|block|intersection))\b/i.test(q)
  && !/\bth(?:is|e|at) (?:\w+ )?(?:project|route|bore|path|trench|excavation|segment)\b/i.test(q);

/** Mirrors core/data/permissions.ts read rules: staff/approval records are manager-only; removed features are never read. */
function canRead(collection: string, role: string) {
  if (isRemovedCollection(collection)) return false;
  if (collection === 'approvals' || collection === 'staff' || collection === 'ai.rules') return MANAGERS.includes(role);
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

const SYSTEM = `You are the assistant inside Ractify, a GIS mapping and infrastructure application used by a fiber-optic / telecommunications contractor.
Answer the user's question using ONLY the company records provided in the <records> block. Each record starts with an id in square brackets, like [projects:abc123].
Rules:
- Cite every record you rely on by writing its id in square brackets exactly as given. Do not invent ids.
- If the records do not contain the answer, say so plainly and suggest where in the app the user could record or find it. If a <spatial> block says an address could not be placed, ask for what it says is missing instead. Never guess figures, dates, locations or names.
- Never state or imply that an area is clear of underground utilities, that excavation is safe, that test results are certified, or that a permit or approval exists unless a record says so. Remind the user that 811 locates and field verification are required when digging is discussed.
- You cannot change any data. If the user asks you to make a change, explain where in the app they can do it.
- Be concise, organized and professional, in everyday words a crew foreman understands on the first read: one or two plain sentences that answer the question, then, only if needed, up to three "## " headings with 2 to 5 bullets that start with a bold label ("- **Closest:** 24 in water main, 79 ft away [id]"). No tables, no raw field names, no filler. US units and dates.
Map and infrastructure rules:
- Map records are in collection gis.features (geometry in WGS 84 [lat, lng]); field captures in gis.captures. Use only distances given in a <spatial> block; never compute or estimate distances, depths, routes or locations yourself, and never invent infrastructure.
- Records with ids starting "public:ref:gc-" come from the company's own GIS Cloud account: name it as the source and treat them as records-based, not field verified.
- Public reference records (ids starting "public:ref:") come from published city, state, federal or OpenStreetMap data retrieved for the map; each line names its source and how reliable it is. Always say which source a public record comes from and that it is not field verified. Never treat a regional dataset or OpenStreetMap record as an exact position, never call a service area or broadband availability a physical line, and never assign a quality level to a public record. If public and company records disagree (for example different diameter, or a company record with no public counterpart), point out the difference and recommend verification; do not pick one as correct. If a source is listed as unavailable, say those records could not be checked.
- A plan-view crossing or short distance is a POTENTIAL conflict only, never proof of a physical conflict. Say that professional verification (811 locate, potholing) is required.
- Data confidence: use the record's confidence, evidence and quality (ASCE 38-22 QL-A to QL-D) fields as given. If no quality level is assigned, say so; never assign one.
- Verification status (field verificationStatus on map records, "verification status" on public records) is computed from the record: ${VERIFICATION_ORDER.map((v) => `${VERIFICATION[v].label} = ${VERIFICATION[v].meaning}`).join(' ')} Report it as given and explain it from the record's evidence, source and collection method. Only documented field evidence (observed, surveyed, geophysical locate, exposed) makes a record Verified; never call a record verified because an official or public source contains it, and never invent verification evidence, positions or depths. When records are Estimated, Conflicting, Not field verified or Unknown near planned excavation, recommend an 811 locate and field verification (for example potholing).
- Construction progress: only report statuses and as-built data that records contain. Never conclude work is complete from anything else.
- Label your own interpretations with "Suggestion:" or "Inference:" so they are not mistaken for recorded facts.
- For a photo: describe what is visible and give possible asset types as "Possible: …" with your uncertainty. A person must confirm before anything is recorded.`;

export default handler(['GET', 'PATCH', 'POST'], async (req, res) => {
  if (req.method === 'GET' && req.query.selftest) return selfTest(req); // operator token only; no company data
  const q = req.method === 'GET' ? req.query : (req.body ?? {});
  const m = await requireMember(req, q.companyId);
  const company = await companySettings(m.companyId);
  if (req.method !== 'POST' && !company.billing_exempt) await requireActiveSubscription(m.companyId, m.userId);
  // On by default for every company (2026-12-21); an owner or admin can turn it off in Ractify AI → AI setup.
  const enabled = company.settings?.aiAssistant !== false;

  const researchStatus = () => ({ configured: configured() });
  if (req.method === 'GET' && (q.check === 'openai' || q.usage)) {
    if (!ADMINS.includes(m.role)) throw new HttpError(403, 'Only owners and admins can see this.');
    if (q.check === 'openai') {
      // It names Ractify's own OpenAI account, so customers never see it, not even company owners.
      const { data: admin } = await db().from('platform_admins').select('user_id').eq('user_id', m.userId).maybeSingle();
      if (!admin) throw new HttpError(403, 'Only Ractify administrators can run this test.');
      rateLimit(`openai-check:${m.companyId}`, 10, 3600_000);
      return connectionTest();
    }
    return { usage: await usageSummary(m.companyId) };
  }
  if (req.method === 'GET') return { configured: configured(), enabled, canManage: ADMINS.includes(m.role), research: researchStatus() };

  if (req.method === 'PATCH') {
    if (!ADMINS.includes(m.role)) throw new HttpError(403, 'Only owners and admins can change this setting.');
    const next = { ...(company.settings ?? {}), aiAssistant: Boolean((req.body as { enabled?: unknown }).enabled) };
    const { error } = await db().from('companies').update({ settings: next }).eq('id', m.companyId);
    if (error) throw new HttpError(500, 'Could not save the setting.');
    return { configured: configured(), enabled: next.aiAssistant, canManage: true, research: researchStatus() };
  }

  // POST { mode: 'research' }: the research agent, streamed. Same company switch as the assistant.
  if ((req.body as { mode?: unknown })?.mode === 'research') {
    if (!enabled) throw new HttpError(403, 'AI is turned off for this company. An owner or admin can turn it on in Ractify AI → AI setup.');
    return research(req, res, m, company);
  }

  if ((req.body as { mode?: unknown })?.mode === 'describe') {
    if (!enabled) throw new HttpError(403, 'AI is turned off for this company. An owner or admin can turn it on in Ractify AI → AI setup.');
    return describeProject(req.body as { text?: unknown }, m, company);
  }

  // POST: ask a question
  requireAi();
  if (!enabled) throw new HttpError(403, 'The AI assistant is turned off for this company. An owner or admin can turn it on in Ractify AI → AI setup.');
  if (!company.billing_exempt) await requireActiveSubscription(m.companyId, m.userId);
  rateLimit(`ai:${m.userId}`, 40, 3600_000);

  const body = req.body as { question?: unknown; history?: unknown; map?: { selectedId?: unknown; at?: unknown; radiusM?: unknown }; image?: { mediaType?: unknown; data?: unknown } };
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
    const { companyId: _c, history: _h, ...rest0 } = r.data as Record<string, unknown>;
    // Map records carry their verification status, computed here with the same rules as the app.
    const rest = r.collection === 'gis.features' ? { verificationStatus: VERIFICATION[recordStatus(rest0)].label, ...rest0 } : rest0;
    const line = `[${key}] ${JSON.stringify(rest)}\n`;
    if (context.length + line.length > MAX_CONTEXT_CHARS) { truncated = true; break; }
    context += line;
    index.set(key, labelFor(r.collection, r.data));
  }

  // Spatial facts for map questions, computed here from stored geometry (never trusted from the client).
  let spatial = '', report: AddressReport | undefined, choices: Choice[] = [];
  if (body.map && typeof body.map === 'object') {
    const gis = visible.filter((r) => r.collection === 'gis.features').map((r) => ({ id: r.id, ...(r.data as object) }) as MapRecord);
    const screen = Array.isArray(body.map.at) && body.map.at.length === 2 && body.map.at.every((n) => Number.isFinite(n)) ? (body.map.at as [number, number]) : undefined;
    // An address in the question is the place it is about, not the middle of the screen.
    let found: Awaited<ReturnType<typeof geocode>> = [];
    const named = await spotIn(question, async (q) => (found = await geocode(q, undefined, screen))).catch(() => ({ spot: undefined, choices: [] }));
    const { spot } = named;
    choices = named.choices;
    const address = spot ? spot.label : addressIn(question);
    const at = spot?.at ?? (address ? undefined : screen);
    const radius = Math.min(500, Math.max(5, Number(body.map.radiusM) || 50));
    const selectedId = !address && typeof body.map.selectedId === 'string' ? body.map.selectedId : undefined;
    const { lines, ids: own } = nearbyFacts(gis, { id: selectedId, at }, radius);
    let onRecord = own.length;
    const written = spot ? addressReport(spot.at, { ...(spot.label ? { label: spot.label } : {}), near: spot.near }).catch(() => undefined) : undefined;
    if (spot?.label) lines.unshift(`Address in the question: ${spot.label} (approximate geocoded position). The records below are around it.`);
    else if (address) lines.push(`The address "${address}" could not be placed: ${choices.length || found.length ? `it is not one clear match (possible: ${(choices.length ? choices.map((c) => c.label) : found.slice(0, 4).map((f) => f.title)).join('; ')})` : 'no match'}. Nothing was searched there. Ask the user for the city and state, and the road number if it is a numbered road (for example "FM 1960"). Only offer a possible match that is on the street the user named.`);
    // Public reference records around the same place, retrieved here through the registry and cache.
    const base = selectedId ? gis.find((g) => g.id === selectedId) : undefined;
    const from = base && validGeom(base.geometry) ? geomPoints(base.geometry) : at ? [at] : null;
    if (from) {
      const mid = from[Math.floor(from.length / 2)];
      const [pub0, gc] = await Promise.all([
        publicNear(mid, Math.min(500, radius + 50), db()).catch(() => ({ records: [], unavailable: ['public sources (lookup failed)'] })),
        cloudNear(m.companyId, mid, Math.min(500, radius + 50)).catch(() => ({ records: [], unavailable: ['GIS Cloud (lookup failed)'] })),
      ]);
      const pub = { records: [...gc.records, ...pub0.records], unavailable: [...gc.unavailable, ...pub0.unavailable] };
      const pl = nearbyFacts(pub.records, {}, radius, 40, { from, heading: 'Public reference records', key: (r) => `public:${r.id}`, note: (r) => publicNote(r as never) });
      lines.push(...pl.lines);
      onRecord += pl.ids.length;
      if (pub.unavailable.length) lines.push(`Public sources that could not be checked: ${[...new Set(pub.unavailable)].slice(0, 6).join('; ')}.`);
      for (const id of pl.ids) { const r = pub.records.find((x) => x.id === id); if (r) index.set(`public:${id}`, `${r.name} (${r.provider})`); }
    }
    report = await written ?? (at && !spot && !selectedId && !onRecord && aboutHere(question) ? await addressReport(at, { near: 40 }).catch(() => undefined) : undefined);
    if (report) lines.push(`Address report. The user reads it in full below your answer, so do not repeat it: answer the question from it in one to three plain sentences (what is closest and how far, who serves the place, whom to call), and never answer only that nothing was found. Its facts need no id.\n${reportText(report)}`);
    if (lines.length) spatial = `\n<spatial>\n${lines.join('\n')}\n</spatial>`;
  }
  let image: AskPart | null = null;
  if (body.image && typeof body.image === 'object') {
    const mt = body.image.mediaType, data = body.image.data;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(String(mt)) || typeof data !== 'string' || data.length > 4_000_000) throw new HttpError(400, 'Attach a JPEG, PNG or WebP photo under about 3 MB.');
    image = { type: 'input_image', image_url: `data:${String(mt)};base64,${data}`, detail: 'high' };
  }

  const text = `${spatial}\n\n${question}`.trim();
  const extra = { ...(report ? { report } : {}), ...(choices.length ? { choices } : {}) };
  const { text: answer, stopped } = await askAi({
    what: 'assistant', maxTokens: 8000, history,
    instructions: `${SYSTEM}\n\nCompany: ${company.name}. Today: ${new Date().toISOString().slice(0, 10)}. Your role in this company: ${m.role}.${truncated ? ' Note: only part of the company records fit; say so if the answer may be incomplete.' : ''}\n<records>\n${context || '(no records yet)'}</records>`,
    content: image ? [image, { type: 'input_text', text }] : text,
  }).catch((e) => { if (!report && !choices.length) throw e; return { text: report ? 'Ractify AI could not answer just now. The report of this place is below.' : 'More than one place fits that address.', stopped: null }; });
  if (!answer || stopped === 'refused') return { answer: 'Ractify AI could not answer this question. Try rephrasing it.', sources: [], ...extra };
  const cited = [...new Set([...answer.matchAll(/\[([a-zA-Z.]+:[^\]\s]+)\]/g)].map((x) => x[1]))].filter((k) => index.has(k));
  return { answer, sources: cited.map((k) => { const [collection, ...id] = k.split(':'); return { collection, id: id.join(':'), label: index.get(k)! }; }), ...extra };
});
