import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Check, ChevronDown, ExternalLink, History, Loader2, MapPin, Plus, Search, Square, Telescope, Trash2 } from 'lucide-react';
import {
  FOCUS_OPTIONS, KIND_LABEL, TRUST_HINT, TRUST_LABEL, useResearch, type AgentAction, type Focus, type MapViewContext, type ResearchResult, type ResearchTurn,
} from '@/core/ai/research';
import { timeAgo } from '@/core/format';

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

const fmtDist = (r: ResearchResult) => (r.crosses ? 'Crosses the route (plan view)' : r.distanceM !== undefined ? `${Math.round(r.distanceM * 3.2808).toLocaleString()} ft (${Math.round(r.distanceM)} m) away` : undefined);

/** Answer text: paragraphs, bullets and bold, with [r3] citations as buttons that jump to the result. */
function AnswerText({ text, ids, onCite }: { text: string; ids: Set<string>; onCite: (id: string) => void }) {
  const inline = (s: string, k: string): ReactNode[] => s.split(/(\[r\d+\](?:\[r\d+\])*|\*\*[^*]+\*\*)/g).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={`${k}${i}`}>{part.slice(2, -2)}</strong>;
    const cites = [...part.matchAll(/\[(r\d+)\]/g)].map((m) => m[1]);
    if (cites.length && part.replace(/\[r\d+\]/g, '') === '') {
      return <Fragment key={`${k}${i}`}>{cites.map((c) => ids.has(c)
        ? <button key={c} type="button" className="rsx-cite" onClick={() => onCite(c)} aria-label={`Show result ${c}`}>{c.slice(1)}</button>
        : <span key={c} className="rsx-cite is-missing" title="Not a result of this research">?</span>)}</Fragment>;
    }
    return <Fragment key={`${k}${i}`}>{part}</Fragment>;
  });
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { blocks.push(<ul key={`u${blocks.length}`}>{list.map((l, i) => <li key={i}>{inline(l, `l${blocks.length}-${i}`)}</li>)}</ul>); list = []; } };
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (/^[-*•]\s+/.test(t)) { list.push(t.replace(/^[-*•]\s+/, '')); continue; }
    flush();
    if (!t) continue;
    if (/^#{1,4}\s/.test(t)) blocks.push(<h4 key={`h${blocks.length}`}>{t.replace(/^#+\s*/, '')}</h4>);
    else blocks.push(<p key={`p${blocks.length}`}>{inline(t, `p${blocks.length}`)}</p>);
  }
  flush();
  return <div className="rsx-answer">{blocks}</div>;
}

function ResultCard({ r, cited, focused, onShow, onOpen }: { r: ResearchResult; cited: boolean; focused: boolean; onShow?: () => void; onOpen?: () => void }) {
  const [more, setMore] = useState(false);
  const dist = fmtDist(r);
  const attrs = Object.entries(r.attributes);
  return (
    <article id={`rsx-${r.id}`} className={`rsx-card${focused ? ' is-focus' : ''}`} aria-label={r.title}>
      <header className="rsx-card__head">
        <span className="rsx-card__id" aria-hidden>{r.id.slice(1)}</span>
        <div className="rsx-card__title">
          <strong>{r.title}</strong>
          {r.subtitle && <span>{r.subtitle}</span>}
        </div>
      </header>
      <div className="rsx-tags">
        <span className="rsx-tag">{KIND_LABEL[r.kind] ?? r.kind}</span>
        <span className={`rsx-tag rsx-trust--${r.trust}`} title={TRUST_HINT[r.trust]}>{TRUST_LABEL[r.trust]}</span>
        {cited && <span className="rsx-tag rsx-tag--cited">Cited</span>}
        {r.crosses && <span className="rsx-tag rsx-tag--warn"><AlertTriangle size={11} /> Potential conflict</span>}
      </div>
      <dl className="rsx-facts">
        {r.location && <><dt>Location</dt><dd>{r.location}</dd></>}
        {dist && <><dt>Distance</dt><dd>{dist}</dd></>}
        {r.dates.map((d) => <Fragment key={d.label}><dt>{d.label}</dt><dd>{d.value}</dd></Fragment>)}
        {r.organization && <><dt>Organization</dt><dd>{r.organization}</dd></>}
        <dt>Verification</dt><dd>{r.verification}</dd>
        <dt>Confidence</dt><dd>{r.confidence}</dd>
        {r.missing.length > 0 && <><dt>Missing</dt><dd>{r.missing.join(', ')}</dd></>}
        <dt>Source</dt>
        <dd>{r.sourceUrl ? <a className="link" href={r.sourceUrl} target="_blank" rel="noreferrer noopener">{r.sourceName ?? 'Original source'} <ExternalLink size={11} /></a> : r.sourceName ?? 'Not stated'}
          {r.lastUpdated && <span className="rsx-muted"> · updated {r.lastUpdated}</span>}</dd>
      </dl>
      {attrs.length > 0 && (
        <div className="rsx-more">
          <button type="button" className="rsx-linkbtn" onClick={() => setMore(!more)} aria-expanded={more}><ChevronDown size={13} className={more ? 'is-open' : ''} /> {more ? 'Hide' : 'Show'} {attrs.length} attribute{attrs.length === 1 ? '' : 's'}</button>
          {more && <dl className="rsx-facts rsx-facts--attrs">{attrs.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>}
        </div>
      )}
      {(onShow || onOpen) && (
        <div className="rsx-actions">
          {onShow && <button type="button" className="btn btn--secondary btn--sm" onClick={onShow}><MapPin size={14} /> Show on map</button>}
          {onOpen && <button type="button" className="btn btn--secondary btn--sm" onClick={onOpen}>{r.open?.kind === 'project' ? 'Open project' : 'Open record'}</button>}
        </div>
      )}
      <p className="rsx-muted rsx-retrieved">Retrieved {timeAgo(r.retrievedAt)}</p>
    </article>
  );
}

function Turn({ t, focus, setFocus, onShow, onOpen, onAction }: {
  t: ResearchTurn; focus?: string; setFocus: (id: string) => void;
  onShow?: (r: ResearchResult) => void; onOpen?: (r: ResearchResult) => void; onAction?: (a: AgentAction, t: ResearchTurn) => void;
}) {
  const ids = useMemo(() => new Set(t.results.map((r) => r.id)), [t.results]);
  const cited = new Set(t.cited);
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? t.results : t.results.slice(0, Math.max(6, t.cited.length));
  const running = !t.answer && !t.error;
  return (
    <section className="rsx-turn">
      <p className="rsx-q">{t.focus && t.focus !== 'auto' && <span className="rsx-qfocus">{FOCUS_OPTIONS.find((f) => f.id === t.focus)?.label}</span>}{t.question}</p>
      {(running || t.activity.length > 0) && (
        <details className="rsx-activity" open={running}>
          <summary>{running ? <><Loader2 size={13} className="rsx-spin" /> {t.status ?? 'Researching'}…</> : `Research steps (${t.activity.length})`}</summary>
          <ol>
            {t.activity.map((a) => (
              <li key={a.key} className={`is-${a.state}`}>
                {a.state === 'start' ? <Loader2 size={12} className="rsx-spin" /> : a.state === 'error' ? <AlertTriangle size={12} /> : <Check size={12} />}
                <span>{a.label}{a.summary ? <span className="rsx-muted"> — {a.summary}</span> : null}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
      {t.error && <p className="notice notice--warn" role="alert">{t.error}</p>}
      {t.answer && (
        <div className="rsx-result">
          <div className="rsx-label">Answer <span className="rsx-muted">· AI-written summary of the results below; facts are cited</span></div>
          <AnswerText text={t.answer} ids={ids} onCite={(id) => { setFocus(id); document.getElementById(`rsx-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }} />
          {t.stopped && <p className="notice">{t.stopped}</p>}
          {onAction && (t.actions?.length ?? 0) > 0 && (
            <div className="rsx-actions rsx-agent-actions" aria-label="Suggested actions">
              {t.actions!.map((a, i) => <button key={i} type="button" className="btn btn--secondary btn--sm" onClick={() => onAction(a, t)}>{a.type === 'navigate' ? <ArrowRight size={14} /> : <MapPin size={14} />} {a.label}</button>)}
            </div>
          )}
        </div>
      )}
      {t.results.length > 0 && (
        <div className="rsx-results">
          <div className="rsx-label">Records found <span className="rsx-muted">· {t.results.length} from tools, built from the sources, not by the AI</span></div>
          {shown.map((r) => (
            <ResultCard key={r.id} r={r} cited={cited.has(r.id)} focused={focus === r.id}
              onShow={onShow && r.geometry ? () => { setFocus(r.id); onShow(r); } : undefined}
              onOpen={r.open && onOpen ? () => onOpen(r) : undefined} />
          ))}
          {t.results.length > shown.length && <button type="button" className="rsx-linkbtn" onClick={() => setShowAll(true)}>Show all {t.results.length} records</button>}
        </div>
      )}
      {t.web.length > 0 && (
        <div className="rsx-web">
          <div className="rsx-label">Web sources</div>
          <ul>{t.web.map((w) => <li key={w.url}><a className="link" href={w.url} target="_blank" rel="noreferrer noopener">{w.title || w.url}</a> <span className="rsx-muted">{(() => { try { return new URL(w.url).hostname; } catch { return ''; } })()}</span></li>)}</ul>
        </div>
      )}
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

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [turns.length, last?.answer, last?.error]);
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

      <div className="rsx-body" aria-live="polite">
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
          <Turn key={`${rs.current?.id}-${i}`} t={t} focus={focus} setFocus={setFocus}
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
