/**
 * Engineering document digitization (company records; tenant isolated). A drawing is uploaded by the company to its
 * private file bucket and described in the company record collection gis.documents. This action reads it and
 * extracts, with Claude, what the drawing states: title block, dates, scale, coordinate systems and datums, grid
 * coordinates, stations and benchmarks, utilities with sizes, materials and labels, and the legend.
 *
 * Extraction never produces map coordinates for utilities. Georeferencing is done by a person with control points
 * (src/core/gis/georef.ts), and lines are digitized by a person over the georeferenced drawing; each step is
 * recorded on the document and every digitized record links back to it.
 *
 *   doc_extract { companyId, documentId }   map editors; the company's AI assistant must be turned on
 */
import Anthropic from '@anthropic-ai/sdk';
import type { VercelRequest } from '@vercel/node';
import { db, rateLimit, requireActiveSubscription, requireMember } from '../db.js';
import { HttpError } from '../stripe.js';

const EDITORS = ['owner', 'admin', 'project_manager', 'foreman', 'engineer'];
const MAX_BYTES = 25 * 1024 * 1024;
const TYPES: Record<string, 'document' | 'image'> = { 'application/pdf': 'document', 'image/png': 'image', 'image/jpeg': 'image', 'image/webp': 'image' };

const str = { type: 'string' } as const;
const strs = { type: 'array', items: str } as const;
const nul = (t: object) => ({ anyOf: [t, { type: 'null' }] });
const obj = (props: Record<string, object>) => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props });
export const EXTRACTION_SCHEMA = obj({
  document_type: { type: 'string', enum: ['as_built', 'construction_plan', 'utility_map', 'permit', 'blueprint', 'survey', 'other'] },
  title: nul(str), project: nul(str), owner_or_agency: nul(str), engineer_or_surveyor: nul(str), sheet_numbers: strs,
  drawing_date: nul(str), as_built_date: nul(str), revision_dates: strs,
  scale: obj({ stated: nul(str), graphic_scale_bar: { type: 'boolean' }, not_to_scale: { type: 'boolean' } }),
  coordinate_references: obj({
    coordinate_systems: strs, datums: strs,
    grid_coordinates: { type: 'array', items: obj({ label: nul(str), northing: nul(str), easting: nul(str), latitude: nul(str), longitude: nul(str), page: nul({ type: 'integer' }), quoted_text: str }) },
    stations: { type: 'array', items: obj({ station: str, page: nul({ type: 'integer' }), quoted_text: str }) },
    benchmarks: { type: 'array', items: obj({ description: str, elevation: nul(str), page: nul({ type: 'integer' }) }) },
    streets_and_landmarks: strs,
  }),
  utilities: { type: 'array', items: obj({
    utility_type: { type: 'string', enum: ['water', 'sewer', 'storm', 'gas', 'electric', 'telecom', 'fiber', 'other'] },
    status: { type: 'string', enum: ['existing', 'proposed', 'abandoned', 'unknown'] },
    description: str, size: nul(str), material: nul(str), owner: nul(str), depth_or_cover_as_written: nul(str), labels: strs, pages: { type: 'array', items: { type: 'integer' } },
  }) },
  legend: { type: 'array', items: obj({ symbol: str, meaning: str }) },
  georeferencing: obj({
    feasible: { type: 'string', enum: ['likely', 'partial', 'unlikely'] },
    reasons: str,
    candidate_control_points: { type: 'array', items: obj({ description: str, page: nul({ type: 'integer' }), coordinate_text: nul(str) }) },
  }),
  uncertainties: strs,
});

const SYSTEM = `You read engineering drawings, utility plans, as-builts and permits for a utility-infrastructure mapping system.
Extract only what the document states or shows. Quote coordinates, stations, sizes, depths and dates exactly as written; never compute, convert or estimate coordinates, and never guess a value that is not legible. If something is unreadable or ambiguous, leave it null and list it under uncertainties.
Say whether utilities are existing, proposed or abandoned only when the drawing marks it (legend, line style note, labels); otherwise unknown.
For georeferencing, list features a person could match on a map (surveyed grid ticks or coordinates, benchmarks, monuments, street intersections, property corners), with the page they are on. Feasible is "likely" only when the drawing states coordinates in a named coordinate system.`;

/** Byte markers of PDF georegistration (ISO 32000 / Adobe GeoPDF / OGC GeoPDF). Present = worth reading; not read yet. */
export function geoPdfMarkers(buf: Uint8Array): string[] {
  const text = Buffer.from(buf.buffer, buf.byteOffset, Math.min(buf.byteLength, 30 * 1024 * 1024)).toString('latin1');
  return [['/GPTS', 'geographic points (ISO 32000 Measure)'], ['/LGIDict', 'TerraGo/OGC GeoPDF dictionary'], ['/Measure', 'measure dictionary'], ['GEOGCS[', 'geographic CRS (WKT)'], ['PROJCS[', 'projected CRS (WKT)'], ['/EPSG', 'EPSG code']]
    .filter(([m]) => text.includes(m)).map(([, d]) => d);
}

let client: Anthropic | null = null;

export async function documentAction(req: VercelRequest, body: Record<string, unknown>) {
  if (body.action !== 'doc_extract') throw new HttpError(400, 'Unknown document action.');
  const m = await requireMember(req, body.companyId, EDITORS);
  const { data: co } = await db().from('companies').select('settings, billing_exempt').eq('id', m.companyId).maybeSingle();
  if (!co?.billing_exempt) await requireActiveSubscription(m.companyId, m.userId);
  if ((co?.settings as { aiAssistant?: boolean } | null)?.aiAssistant === false) throw new HttpError(403, 'Drawing extraction uses the AI assistant, which is turned off for this company. An owner or admin can turn it back on in Ractify AI → AI setup.');
  if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(503, 'AI is not configured on the server (ANTHROPIC_API_KEY).');
  rateLimit(`doc-extract:${m.companyId}`, 40, 3600_000);

  const id = typeof body.documentId === 'string' ? body.documentId.slice(0, 200) : '';
  const { data: rec } = await db().from('company_records').select('data').eq('company_id', m.companyId).eq('collection', 'gis.documents').eq('id', id).maybeSingle();
  if (!rec) throw new HttpError(404, 'Document not found.');
  const doc = rec.data as Record<string, unknown>;
  const path = String(doc.path ?? '');
  // Only the company's own folder, never another tenant's.
  if (!path.startsWith(`${m.companyId}/`) || path.includes('..')) throw new HttpError(400, 'The document file is not in this company\'s storage.');
  const { data: file, error } = await db().storage.from('company-files').download(path);
  if (error || !file) throw new HttpError(404, 'The document file could not be read.');
  const mediaType = String(doc.mediaType ?? file.type);
  const kind = TYPES[mediaType];
  if (!kind) throw new HttpError(400, 'Only PDF, PNG, JPEG and WebP drawings can be read.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_BYTES) throw new HttpError(413, 'The drawing is larger than 25 MB.');
  const data = Buffer.from(bytes).toString('base64');
  const markers = kind === 'document' ? geoPdfMarkers(bytes) : [];

  client ??= new Anthropic();
  const source = kind === 'document'
    ? { type: 'document' as const, source: { type: 'base64' as const, media_type: 'application/pdf' as const, data } }
    : { type: 'image' as const, source: { type: 'base64' as const, media_type: mediaType as 'image/png', data } };
  const stream = client.beta.messages.stream({
    model: 'claude-opus-5-5', max_tokens: 32000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    output_config: { effort: 'high', format: { type: 'json_schema', schema: EXTRACTION_SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content: [source, { type: 'text', text: `Document: ${String(doc.title ?? doc.fileName ?? 'drawing').slice(0, 200)}. Extract it.` }] }],
  });
  const response = await stream.finalMessage();
  const now = new Date().toISOString();
  let extraction: unknown = null; let problem: string | null = null;
  if (response.stop_reason === 'refusal') problem = 'The AI declined to read this document.';
  else if (response.stop_reason === 'max_tokens') problem = 'The document is too large to extract in one pass; extract fewer pages.';
  else {
    try { extraction = JSON.parse(response.content.flatMap((c) => (c.type === 'text' ? [c.text] : [])).join('')); } catch { problem = 'The AI answer could not be read.'; }
  }
  const next = {
    ...doc, status: problem ? 'extraction_failed' : 'needs_review', extraction, extractionError: problem,
    extractedAt: now, extractedBy: `claude-opus-5-5 (requested by ${m.email ?? m.userId})`, geoPdfMarkers: markers,
    history: [...((doc.history as unknown[]) ?? []), { at: now, by: m.email ?? m.userId, text: problem ? `Extraction failed: ${problem}` : 'Text, scale, coordinate references and utilities extracted by AI; needs review.' }].slice(-100),
  };
  const { error: e2 } = await db().from('company_records').update({ data: next, updated_at: now }).eq('company_id', m.companyId).eq('collection', 'gis.documents').eq('id', id);
  if (e2) throw new HttpError(500, 'Could not save the extraction.');
  await db().from('audit_log').insert({ company_id: m.companyId, actor: m.userId, action: 'update', collection: 'gis.documents', record_id: id, summary: `AI extraction of ${String(doc.title ?? 'drawing').slice(0, 120)}${problem ? ' failed' : ''}` });
  return { document: next };
}
