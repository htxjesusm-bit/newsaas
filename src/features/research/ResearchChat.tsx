import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Check, History, Loader2, MapPin, Plus, Search, Square, Telescope, Trash2 } from 'lucide-react';
import {
  FOCUS_OPTIONS, useResearch, type AgentAction, type Focus, type MapViewContext, type ResearchResult, type ResearchTurn,
} from '@/core/ai/research';
import { timeAgo } from '@/core/format';
import { AddressReport } from '@/features/mapping/AddressReport';
import { AnswerText } from './AnswerText';
import { PlaceChoices } from './PlaceChoices';
import { hasRecords, ResearchReport } from './ResearchReport';

const PAGE_SUGGESTIONS = [
  'Find underground fiber near 901 Bagby St, Houston, TX',
  'Show water mains around 1 Dr Carlton B Goodlett Pl, San Francisco, CA',
  'Find sewer and stormwater infrastructure near 39.7392, -104.9903',
  'What GIS utility records are available for Austin, TX, and who publishes them?',
];
const MAP_SUGGESTIONS = [
  'Explain the utility infrastructure in this area',
  'Find aerial fiber and telecom here',
  'Find available utility records near my selected bore route',
  'Show water mains around the map center',
];

function Turn({ t, focus, setFocus, onAsk, onShow, onOpen, onAction }: {
  t: ResearchTurn; /** Absent while a question is running. */ onAsk?: (question: string) => void; focus?: string; setFocus: (id: string) => void;
  onShow?: (r: ResearchResult) => void; onOpen?: (r: ResearchResult) => void; onAction?: (a: AgentAction, t: ResearchTurn) => void;
}) {
  const byId = useMemo(() => new Map(t.results.map((r) => [r.id, r])), [t.results]);
  const running = !t.answer && !t.error, records = useRef<HTMLDivElement>(null);
  const steps = (
    <details className="rsx-activity" open>
      <summary><Loader2 size={13} className="rsx-spin" /> {t.status ?? 'Researching'}…</summary>
      <ol>
        {t.activity.map((a) => (
          <li key={a.key} className={`is-${a.state}`}>
            {a.state === 'start' ? <Loader2 size={12} className="rsx-spin" /> : a.state === 'error' ? <AlertTriangle size={12} /> : <Check size={12} />}
            <span>{a.label}{a.summary ? <span className="rsx-muted">: {a.summary}</span> : null}</span>
          </li>
        ))}
      </ol>
    </details>
  );
  const found = hasRecords(t);
  const actions = onAction && (t.actions?.length ?? 0) > 0 && (
    <div className="rsx-actions" aria-label="Suggested actions">
      {t.actions!.map((a, i) => <button key={i} type="button" className="btn btn--secondary btn--sm" onClick={() => onAction(a, t)}>{a.type === 'navigate' ? <ArrowRight size={14} /> : <MapPin size={14} />} {a.label}</button>)}
    </div>
  );
  // The table opens the row first; scroll once it is there.
  const jump = (id: string) => { setFocus(id); setTimeout(() => document.getElementById(`rsx-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60); };
  const reports = t.reports ?? [], text = t.answer && <AnswerText text={t.answer} cite={(id) => { const r = byId.get(id); return r && { label: id.slice(1), title: r.title, onClick: () => jump(id) }; }} />;
  const toMap = (at: [number, number], label: string) => onAction?.({ type: 'map_view', center: at, zoom: 18, label }, t);
  const web = t.web.length > 0 && <section className="rpt-card" aria-label="Web pages"><h3>Web pages</h3><ul className="rpt-sources">{t.web.map((w) => <li key={w.url}><a className="link" href={w.url} target="_blank" rel="noreferrer noopener">{w.title || w.url}</a></li>)}</ul></section>;
  return (
    <section className="rsx-turn">
      <p className="rsx-q">{t.focus && t.focus !== 'auto' && <span className="rsx-qfocus">{FOCUS_OPTIONS.find((f) => f.id === t.focus)?.label}</span>}{t.question}</p>
      {running && steps}
      {t.error && <p className="notice notice--warn" role="alert">{t.error}</p>}
      {/* An address is answered with its full report, the AI's sentences first. Otherwise records are the answer, and the
          AI's words show only when there are none: it asks which city, or explains. */}
      {reports.map((r, i) => (
        <section key={r.at.join()} className="rpt-card" aria-label="Address report">
          <header className="rpt-title">
            <div><h3>{r.address ?? `${r.at[0].toFixed(5)}, ${r.at[1].toFixed(5)}`}</h3><p>Address report</p></div>
            {onAction && <button type="button" className="btn btn--secondary btn--sm" onClick={() => toMap(r.at, r.address ?? 'Address')}><MapPin size={14} /> Show on map</button>}
          </header>
          <AddressReport r={r} onOpen={onAction && ((x) => x.at && toMap(x.at, x.what ?? x.label))} lead={i === 0 && text && <div className="arpt-lead">{text}{found && <button type="button" className="rsx-linkbtn" onClick={() => records.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>See every record found in tables</button>}</div>} />
          {i === 0 && !found && t.stopped && <p className="notice">{t.stopped}</p>}
          {i === 0 && !found && actions}
        </section>
      ))}
      {found && t.answer && <div ref={records} className="rsx-records"><ResearchReport t={t} brief={reports.length > 0} focus={focus} onJump={jump} onShow={onShow ? (r) => { setFocus(r.id); onShow(r); } : undefined} onOpen={onOpen}>{actions}</ResearchReport></div>}
      {!found && !reports.length && text && <section className="rpt-card" aria-label="Answer">{text}{t.stopped && <p className="notice">{t.stopped}</p>}{actions}</section>}
      {!running && !!t.choices?.length && <PlaceChoices choices={t.choices} onAsk={onAsk} />}
      {web}
    </section>
  );
}

export interface ResearchChatProps {
  /** page: the Research page; panel: beside the map; drawer: Ask Ractify over any other page. */
  variant: 'page' | 'panel' | 'drawer';
  /** The map view to research ("here", "this area"); absent off the map. */
  view?: () => MapViewContext | undefined;
  /** Show one result on the map (the map panel draws it; the page hands off to the map). */
  onShow?: (r: ResearchResult, all: ResearchResult[]) => void;
  /** A research turn finished: its results (the map draws them). */
  onResults?: (results: ResearchResult[], cited: string[]) => void;
  onOpen?: (r: ResearchResult) => void;
  /** Run an action the agent proposed (the user clicked it). */
  onAction?: (a: AgentAction, turn: ResearchTurn) => void;
  /** A turn finished with map actions: the map panel runs them at once (they only move or filter the view). */
  onMapActions?: (actions: AgentAction[]) => void;
  /** A result chosen elsewhere (clicked on the map). */
  focusId?: string;
}

/** The research agent conversation: search bar, suggestions, progress, answer, result cards, sources, history. */
export function ResearchChat({ variant, view, onShow, onResults, onOpen, onAction, onMapActions, focusId }: ResearchChatProps) {
  const rs = useResearch();
  const [q, setQ] = useState('');
  const [focus, setFocus] = useState<string>();
  useEffect(() => { if (focusId) setFocus(focusId); }, [focusId]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [mode, setMode] = useState<Focus>('auto');
  const end = useRef<HTMLDivElement>(null);
  const turns = rs.current?.turns ?? [];
  const last = turns[turns.length - 1];
  const lastDone = last?.answer ? last : undefined;

  // A new question scrolls to the end; an answer is read from its top. The report of an address comes before the AI's
  // words: whoever is reading it by then stays where they are.
  const body = useRef<HTMLDivElement>(null);
  const readable = !!last?.answer || !!last?.reports?.length, failed = !readable && last?.error;
  useEffect(() => {
    if (readable) body.current?.querySelector('.rsx-turn:last-of-type')?.scrollIntoView({ block: 'start' });
    else end.current?.scrollIntoView({ block: 'end' });
  }, [turns.length, readable, failed]);
  // Draw each finished turn's results (map panel), once.
  const drawn = useRef<string | null>(null);
  useEffect(() => {
    if (!lastDone || !onResults) return;
    const key = `${rs.current?.id}:${turns.length}:${lastDone.askedAt}`;
    if (drawn.current === key) return;
    drawn.current = key;
    onResults(lastDone.results, lastDone.cited);
    // Map actions only for a turn that just finished here (not when reopening history).
    const fresh = Date.now() - new Date(lastDone.askedAt).getTime() < 10 * 60_000;
    const mapActs = (lastDone.actions ?? []).filter((a) => a.type !== 'navigate');
    if (fresh && mapActs.length && onMapActions) onMapActions(mapActs);
  }, [lastDone, onResults, onMapActions, rs, turns.length]);

  const ready = !!rs.status?.enabled && !!rs.status.research?.configured;
  const submit = (text: string) => { if (!ready || rs.busy || !text.trim()) return; void rs.ask(text, view?.(), mode); setQ(''); };
  const onSubmit = (e: FormEvent) => { e.preventDefault(); submit(q); };
  const suggestions = variant === 'panel' ? MAP_SUGGESTIONS : PAGE_SUGGESTIONS;

  let gate: ReactNode = null;
  if (rs.statusError) gate = <p className="notice notice--warn">Ractify AI could not be reached: {rs.statusError}</p>;
  else if (!rs.status) gate = <p className="rsx-muted" role="status">Checking the research agent…</p>;
  else if (!rs.status.enabled) gate = <p className="notice">AI is turned off for this company. {rs.status.canManage ? <Link className="link" to="/ai/setup">Turn it back on in AI setup</Link> : 'Ask an owner or admin to turn it on.'}</p>;
  else if (!rs.status.research?.configured) gate = <p className="notice">Ractify AI is temporarily unavailable. Please try again soon.</p>;

  return (
    <div className={`rsx rsx--${variant}`}>
      <div className="rsx-bar">
        <button type="button" className="rsx-linkbtn" onClick={() => setHistoryOpen(!historyOpen)} aria-expanded={historyOpen}><History size={14} /> History{rs.conversations.length ? ` (${rs.conversations.length})` : ''}</button>
        <button type="button" className="rsx-linkbtn" onClick={() => { rs.newConversation(); setHistoryOpen(false); setFocus(undefined); }} disabled={rs.busy || !rs.current}><Plus size={14} /> New research</button>
      </div>
      {historyOpen && (
        <ul className="rsx-history" aria-label="Research history">
          {rs.conversations.length === 0 && <li className="rsx-muted">No research yet. Questions and results are kept in this browser for your account and company.</li>}
          {rs.conversations.map((c) => (
            <li key={c.id} className={c.id === rs.current?.id ? 'is-on' : ''}>
              <button type="button" onClick={() => { rs.open(c.id); setHistoryOpen(false); }} disabled={rs.busy}>
                <strong>{c.title}</strong><span className="rsx-muted">{c.turns.length} question{c.turns.length === 1 ? '' : 's'} · {timeAgo(c.updatedAt)}</span>
              </button>
              <button type="button" className="gicon rsx-del" onClick={() => rs.remove(c.id)} aria-label={`Delete “${c.title}”`} disabled={rs.busy}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}

      <div className="rsx-body" ref={body} aria-live="polite">
        {gate}
        {turns.length === 0 && (
          <div className="rsx-intro">
            <Telescope size={variant === 'page' ? 30 : 22} aria-hidden />
            <p>{variant === 'panel'
              ? 'Ask about the area on the map: utility records, who publishes them, conflicts along a route, or public projects nearby. Results are drawn on the map.'
              : 'Search underground and aerial infrastructure: fiber, telecom, water, sewer, storm, gas and electric records anywhere in the US. Ask follow-ups like “only aerial” or “what about water mains?”. Every result links to its source and says how far it can be trusted.'}</p>
            <div className="rsx-suggest" aria-label="Suggested questions">
              {suggestions.map((s) => <button key={s} type="button" disabled={!ready || rs.busy} onClick={() => submit(s)}>{s}</button>)}
            </div>
          </div>
        )}
        {turns.map((t, i) => (
          <Turn key={`${rs.current?.id}-${i}`} t={t} focus={focus} setFocus={setFocus} onAsk={ready && !rs.busy ? submit : undefined}
            onShow={onShow ? (r) => onShow(r, t.results) : undefined} onOpen={onOpen} onAction={onAction} />
        ))}
        <div ref={end} />
      </div>

      <div className="rsx-modes" role="radiogroup" aria-label="Research focus">
        {FOCUS_OPTIONS.map((f) => (
          <button key={f.id} type="button" role="radio" aria-checked={mode === f.id} className={mode === f.id ? 'is-on' : ''} title={f.hint} onClick={() => setMode(f.id)} disabled={rs.busy}>{f.label}</button>
        ))}
      </div>
      <form className="rsx-form" onSubmit={onSubmit}>
        <Search size={16} aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={2000} disabled={!ready}
          placeholder={!ready ? 'Research agent unavailable' : turns.length ? 'Ask a follow-up…' : variant === 'panel' ? 'Ask about this area…' : 'Ask a research question…'} aria-label="Research question" />
        {rs.busy
          ? <button type="button" className="btn btn--secondary btn--sm" onClick={rs.stop}><Square size={12} /> Stop</button>
          : <button type="submit" className="btn btn--primary btn--sm" disabled={!ready || !q.trim()}>Research</button>}
      </form>
      <p className="rsx-foot">AI research can be incomplete or wrong. Results are records as published by their sources, not field verification. Before digging, call 811 and verify in the field.</p>
    </div>
  );
}
