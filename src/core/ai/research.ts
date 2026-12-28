import { useCallback, useEffect, useRef, useState } from 'react';
import { api, apiLines } from '@/features/billing/client';
import { useSession } from '@/core/company/SessionProvider';
import type { AddressReport } from '@/core/gis/addressReport';

/**
 * Client for the AI research agent (POST /api/ai/assistant { mode: 'research' }, NDJSON stream). Results are built by
 * the server from real records; the model only cites them by id. Mirrors api/_lib/research/types.ts.
 */
export type LatLng = [number, number];
export type ResearchGeom = { kind: 'point'; at: LatLng } | { kind: 'line'; path: LatLng[] } | { kind: 'polygon'; ring: LatLng[] };
export type Trust = 'verified' | 'source_reported' | 'approximate' | 'unverified';
export type ResultKind = 'utility' | 'project' | 'opportunity' | 'dataset' | 'company_record' | 'place' | 'source';

export interface ResearchResult {
  id: string; kind: ResultKind; title: string; subtitle?: string; location?: string; geometry?: ResearchGeom;
  distanceM?: number; crosses?: boolean; dates: { label: string; value: string }[]; organization?: string;
  sourceName?: string; sourceUrl?: string; lastUpdated?: string; retrievedAt: string; verification: string;
  trust: Trust; confidence: string; missing: string[]; attributes: Record<string, string>;
  open?: { kind: 'feature' | 'project'; id: string };
}
export type MapPanel = 'conflicts' | 'analyze' | 'tools' | 'capture' | 'review' | 'import' | 'sources' | 'layers' | 'filters';
/** Actions the server validated (mirrors AgentAction in api/_lib/research/types.ts). None change data. */
export type AgentAction =
  | { type: 'navigate'; to: string; label: string }
  | { type: 'map_view'; center: LatLng; zoom: number; label: string }
  | { type: 'map_layers'; types: string[]; label: string }
  | { type: 'map_select'; id: string; label: string }
  | { type: 'map_panel'; panel: MapPanel; label: string };
export interface SearchArea { center: LatLng; radiusM: number; label: string }
export type Focus = 'auto' | 'infrastructure' | 'gis' | 'bore' | 'assets';
export const FOCUS_OPTIONS: { id: Focus; label: string; hint: string }[] = [
  { id: 'auto', label: 'All infrastructure', hint: 'Any infrastructure question; picks the right tools' },
  { id: 'infrastructure', label: 'Infrastructure', hint: 'Fiber, underground and aerial utilities, GIS records' },
  { id: 'gis', label: 'GIS analysis', hint: 'What is recorded in an area, from whom, how complete' },
  { id: 'bore', label: 'Bore planning', hint: 'Potential conflicts along a bore or trench route' },
  { id: 'assets', label: 'Assets', hint: 'Your field captures and map records' },
];
/** Utility types the agent uses, and the map layers each one shows (mirrors UTILITY_TYPES on the server). */
export const UTILITY_LAYERS: Record<string, string[]> = {
  water: ['water'], sewer: ['sewer'], storm: ['storm'], gas: ['gas', 'pipeline'], electric: ['electric', 'pole'],
  telecom: ['telecom', 'fiber_route', 'handhole', 'vault', 'cabinet', 'conduit', 'duct_bank'], fiber: ['fiber_route', 'telecom', 'handhole', 'vault', 'conduit', 'duct_bank', 'aerial'],
  other: ['utility', 'bore_path', 'trench'],
};

export interface ToolLog { tool: string; ms: number; ok: boolean; summary: string; results: string[] }
export interface Activity { key: string; label: string; state: 'start' | 'done' | 'error'; summary?: string }

/** A place an unclear address may mean, with the question ready to ask about it. */
export interface PlaceChoice { label: string; question: string }
export interface ResearchTurn {
  question: string;
  answer?: string;
  results: ResearchResult[];
  cited: string[];
  web: { url: string; title: string }[];
  tools: ToolLog[];
  activity: Activity[];
  status?: string;
  error?: string;
  stopped?: string;
  actions?: AgentAction[];
  focus?: Focus;
  /** The area this answer searched; the next question in the conversation reuses it. */
  area?: SearchArea;
  /** The full report of each place the question is about. It arrives before the answer. */
  reports?: AddressReport[];
  /** The places an unclear address may mean. */
  choices?: PlaceChoice[];
  askedAt: string;
}
export interface Conversation { id: string; title: string; updatedAt: string; turns: ResearchTurn[] }

export interface MapViewContext { center: LatLng; zoom?: number; bounds?: [number, number, number, number]; selectedId?: string; projectId?: string }

export interface ResearchStatus { configured: boolean; enabled: boolean; canManage: boolean; research?: { configured: boolean; sam: boolean } }

export const TRUST_LABEL: Record<Trust, string> = {
  verified: 'Field verified', source_reported: 'Published record', approximate: 'Approximate', unverified: 'Not verified',
};
export const TRUST_HINT: Record<Trust, string> = {
  verified: 'A company record with documented field verification.',
  source_reported: 'As published by the named source. Not field verified.',
  approximate: 'Position or match is approximate (geocoded address, regional or discovered data).',
  unverified: 'A record without field verification, or a source of unknown standing.',
};
/** Conversations stay in this browser, per company and user (never shared with other companies). */
const storeKey = (companyId: string, userId: string) => `research.v1.${companyId}.${userId}`;
const MAX_CONVERSATIONS = 25;
function load(key: string): Conversation[] {
  try { const v = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function save(key: string, list: Conversation[]) {
  // Results can be large; keep the newest conversations that fit.
  for (let n = Math.min(list.length, MAX_CONVERSATIONS); n > 0; n--) {
    try { localStorage.setItem(key, JSON.stringify(list.slice(0, n))); return; } catch { /* too large: drop the oldest */ }
  }
}

/** History the server receives: the questions and answers only (results are re-found by tools when needed). */
export const historyOf = (turns: ResearchTurn[]) =>
  turns.filter((t) => t.answer).slice(-4).flatMap((t) => [{ role: 'user' as const, content: t.question }, { role: 'assistant' as const, content: t.answer! }]);

type Line =
  | { type: 'status'; text: string }
  | { type: 'tool'; tool: string; label: string; state: 'start' | 'done' | 'error'; summary?: string }
  | { type: 'web'; query: string }
  | { type: 'report'; report: AddressReport }
  | { type: 'choices'; choices: PlaceChoice[] }
  | { type: 'done'; reports?: AddressReport[]; choices?: PlaceChoice[]; answer: string; results: ResearchResult[]; cited: string[]; web: { url: string; title: string }[]; tools: ToolLog[]; stopped?: string; actions?: AgentAction[]; area?: SearchArea }
  | { type: 'error'; error: string };

export function useResearch() {
  const { company, user } = useSession();
  const key = storeKey(company.id, user.id);
  const [conversations, setConversations] = useState<Conversation[]>(() => load(key));
  const [currentId, setCurrentId] = useState<string | null>(() => load(key)[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<ResearchStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => { const l = load(key); setConversations(l); setCurrentId(l[0]?.id ?? null); }, [key]);
  useEffect(() => {
    setStatus(null); setStatusError(null);
    api<ResearchStatus>(`/api/ai/assistant?companyId=${encodeURIComponent(company.id)}`).then(setStatus).catch((e: Error) => setStatusError(e.message));
  }, [company.id]);
  useEffect(() => () => abort.current?.abort(), []);

  const update = useCallback((fn: (list: Conversation[]) => Conversation[]) => {
    setConversations((prev) => { const next = fn(prev); save(key, next); return next; });
  }, [key]);

  const current = conversations.find((c) => c.id === currentId) ?? null;

  const ask = useCallback(async (question: string, view?: MapViewContext, focus: Focus = 'auto') => {
    const q = question.trim();
    if (!q || busy) return;
    const conv = conversations.find((c) => c.id === currentId);
    const id = conv?.id ?? `c${Date.now().toString(36)}`;
    const history = conv ? historyOf(conv.turns) : [];
    // Follow-ups ("only aerial", "what about water mains?") search the same place as the last answer.
    const area = conv ? [...conv.turns].reverse().find((t) => t.area)?.area : undefined;
    const turn: ResearchTurn = { question: q, results: [], cited: [], web: [], tools: [], activity: [], status: 'Starting', focus, askedAt: new Date().toISOString() };
    const patch = (fn: (t: ResearchTurn) => ResearchTurn) => update((list) => list.map((c) => (c.id === id ? { ...c, updatedAt: new Date().toISOString(), turns: c.turns.map((t, i) => (i === c.turns.length - 1 ? fn(t) : t)) } : c)));
    update((list) => {
      const existing = list.find((c) => c.id === id);
      const next: Conversation = existing ? { ...existing, updatedAt: turn.askedAt, turns: [...existing.turns, turn] } : { id, title: q.slice(0, 80), updatedAt: turn.askedAt, turns: [turn] };
      return [next, ...list.filter((c) => c.id !== id)];
    });
    setCurrentId(id);
    setBusy(true);
    const ctrl = new AbortController();
    abort.current = ctrl;
    let n = 0;
    try {
      await apiLines('/api/ai/assistant', { companyId: company.id, mode: 'research', question: q, history, view, focus, area }, (raw) => {
        const l = raw as Line;
        if (l.type === 'status') patch((t) => ({ ...t, status: l.text }));
        else if (l.type === 'choices') patch((t) => ({ ...t, choices: l.choices }));
        else if (l.type === 'report') patch((t) => ({ ...t, reports: [...(t.reports ?? []), l.report] }));
        else if (l.type === 'web') patch((t) => ({ ...t, activity: [...t.activity, { key: `w${n++}`, label: `Searching the web for “${l.query}”`, state: 'done' }] }));
        else if (l.type === 'tool') patch((t) => {
          if (l.state === 'start') return { ...t, activity: [...t.activity, { key: `t${n++}`, label: l.label, state: 'start' }] };
          const i = t.activity.findIndex((a) => a.label === l.label && a.state === 'start');
          const a: Activity = { key: i >= 0 ? t.activity[i].key : `t${n++}`, label: l.label, state: l.state, summary: l.summary };
          return { ...t, activity: i >= 0 ? t.activity.map((x, j) => (j === i ? a : x)) : [...t.activity, a] };
        });
        else if (l.type === 'done') patch((t) => ({ ...t, status: undefined, answer: l.answer, results: l.results ?? [], cited: l.cited ?? [], web: l.web ?? [], tools: l.tools ?? [], stopped: l.stopped, actions: l.actions ?? [], area: l.area, reports: l.reports ?? t.reports, choices: l.choices }));
        else if (l.type === 'error') patch((t) => ({ ...t, status: undefined, error: l.error }));
        else if ((raw as { error?: string })?.error) patch((t) => ({ ...t, status: undefined, error: (raw as { error: string }).error }));
      }, ctrl.signal);
      patch((t) => (t.answer || t.error ? t : { ...t, status: undefined, error: 'The research stopped before it finished. Try again.' }));
    } catch (e) {
      patch((t) => ({ ...t, status: undefined, error: ctrl.signal.aborted ? 'Stopped.' : (e as Error).message }));
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }, [busy, company.id, conversations, currentId, update]);

  return {
    status, statusError, busy, conversations, current, ask,
    stop: () => abort.current?.abort(),
    newConversation: () => setCurrentId(null),
    open: (id: string) => setCurrentId(id),
    remove: (id: string) => { update((list) => list.filter((c) => c.id !== id)); if (id === currentId) setCurrentId(null); },
  };
}

/** Points of a result's geometry (for zooming the map to it). */
export function resultPoints(g: ResearchGeom): LatLng[] {
  return g.kind === 'point' ? [g.at] : g.kind === 'line' ? g.path : g.ring;
}

/** Hand-off from the Research page to the map: results to draw, kept for this browser tab only. */
const SHOW_KEY = 'research.show';
export function sendToMap(results: ResearchResult[], focusId?: string, actions?: AgentAction[]) {
  try { sessionStorage.setItem(SHOW_KEY, JSON.stringify({ results: results.filter((r) => r.geometry), focusId, actions })); } catch { /* storage blocked */ }
}
export function takeFromMap(): { results: ResearchResult[]; focusId?: string; actions?: AgentAction[] } | null {
  try { const s = sessionStorage.getItem(SHOW_KEY); sessionStorage.removeItem(SHOW_KEY); return s ? JSON.parse(s) : null; } catch { return null; }
}

export interface ConnectionTest { ok: boolean; model: string; steps: { step: string; ok: boolean; detail: string }[]; models: string[] }
export const testConnection = (companyId: string) => api<ConnectionTest>(`/api/ai/assistant?companyId=${encodeURIComponent(companyId)}&check=openai`);
export interface ResearchUsage { questions30d: number; questions24h: number; failed30d: number; inputTokens30d: number; outputTokens30d: number; dailyLimit: number }
export const researchUsage = (companyId: string) => api<{ usage: ResearchUsage | null }>(`/api/ai/assistant?companyId=${encodeURIComponent(companyId)}&usage=1`);
