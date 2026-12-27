/**
 * One question to OpenAI, for every Ractify AI feature that is not the research agent: the map assistant, reading
 * drawings and the match review. Same client, key and model as the agent; nothing is stored by OpenAI (store: false).
 * Customers read only a plain sentence when it fails. The reason (credit, key, model) goes to the server log.
 */
import { HttpError } from './stripe.js';
import { openaiConfigured, researchModel } from './research/agent.js';
import { AI_DOWN, customerProblem, hasTestClient, openaiProblem, researchClient } from './research/serve.js';

export type AskPart = { type: 'input_text'; text: string } | { type: 'input_image'; image_url: string; detail: 'high' } | { type: 'input_file'; filename: string; file_data: string };
export interface Ask {
  /** Names the feature in the server log. */
  what: string;
  instructions: string;
  history?: { role: 'user' | 'assistant'; content: string }[];
  content: string | AskPart[];
  /** The answer must be JSON of this shape (every property required, no others). */
  schema?: { name: string; schema: Record<string, unknown> };
  maxTokens: number;
  timeoutMs?: number;
}
export interface Answer { text: string; stopped: 'refused' | 'too_long' | null }

export const aiReady = () => openaiConfigured() || hasTestClient();
export function requireAi() {
  if (aiReady()) return;
  console.error('ai: OPENAI_API_KEY is not set');
  throw new HttpError(503, AI_DOWN);
}

export async function askAi({ what, instructions, history = [], content, schema, maxTokens, timeoutMs = 90_000 }: Ask): Promise<Answer> {
  requireAi();
  let out: Awaited<ReturnType<ReturnType<typeof researchClient>['responses']['create']>>;
  try {
    out = await researchClient().responses.create({
      model: researchModel(), instructions, input: [...history, { role: 'user', content }], store: false, max_output_tokens: maxTokens,
      ...(schema ? { text: { format: { type: 'json_schema', name: schema.name, strict: true, schema: schema.schema } } } : {}),
    }, { timeout: timeoutMs, maxRetries: 1 });
  } catch (e) {
    console.error(`ai ${what}: ${openaiProblem(e)}`);
    throw new HttpError(503, customerProblem(e));
  }
  const parts = out.output.flatMap((o) => (o.type === 'message' ? (o as { content: { type: string; text?: string }[] }).content : []));
  const text = parts.filter((c) => c.type === 'output_text').map((c) => c.text ?? '').join('\n').trim();
  const cut = out.status === 'incomplete' ? out.incomplete_details?.reason : undefined;
  return { text, stopped: cut === 'max_output_tokens' ? 'too_long' : cut === 'content_filter' || parts.some((c) => c.type === 'refusal') ? 'refused' : null };
}
