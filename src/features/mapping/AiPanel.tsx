import { geometryPoints } from '@/core/gis/geo';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ImagePlus, Send, X } from 'lucide-react';
import { AiMark } from '@/components/ui/AiMark';
import { askMapAssistant, photoForAi, useAssistantStatus, type Source } from '@/core/ai/assistant';
import { useSession } from '@/core/company/SessionProvider';
import type { GisFeature, LatLng } from '@/core/gis/types';
import type { PlaceChoice } from '@/core/ai/research';
import { AnswerText } from '@/features/research/AnswerText';
import { PlaceChoices } from '@/features/research/PlaceChoices';
import type { AddressReport as Report } from '@/core/gis/addressReport';
import { AddressReport } from './AddressReport';

type Msg = { role: 'user' | 'assistant'; content: string; sources?: Source[]; report?: Report; choices?: PlaceChoice[]; photo?: string };

const PROMPTS = [
  'Show all recorded utilities near this bore path.',
  'Which sections of this route have low-confidence information?',
  'Show construction completed this week.',
  'Find possible conflicts around this excavation.',
  'Summarize the infrastructure near this project.',
  'Which records are missing depth or a quality level?',
  'Summarize field captures waiting for review.',
];

/** Map AI: answers from company records, with server-computed distances around the selection or a map point. */
export function AiPanel({ selected, focusPoint, pending, onConsumed, onShowSources, onGoTo }: {
  selected?: GisFeature; focusPoint?: LatLng; pending?: string; onConsumed: () => void; onShowSources: (ids: string[]) => void; onGoTo: (at: LatLng) => void;
}) {
  const { company, isLocal } = useSession();
  const { status, error: statusError } = useAssistantStatus();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [radius, setRadius] = useState(50);
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const end = useRef<HTMLDivElement>(null), newest = useRef<HTMLDivElement>(null);
  const ready = !!status?.configured && !!status.enabled;

  // A question scrolls to the end; an answer is read from its top.
  useEffect(() => { if (msgs[msgs.length - 1]?.role === 'assistant') newest.current?.scrollIntoView({ block: 'start' }); else end.current?.scrollIntoView({ block: 'end' }); }, [msgs, busy]);
  useEffect(() => { if (pending && ready && !busy) { void ask(pending); onConsumed(); } else if (pending) { setQ(pending); onConsumed(); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [pending, ready]);

  async function ask(question: string) {
    if (!question.trim() || busy) return;
    const history = msgs.map(({ role, content }) => ({ role, content }));
    const p = photo;
    setMsgs((m) => [...m, { role: 'user', content: question, photo: p?.url }]);
    setQ(''); setPhoto(null); setBusy(true); setError('');
    try {
      const image = p ? await photoForAi(p.file) : undefined;
      // A public record is not stored with the company, so the server is given its position and looks it up itself.
      const pub = selected?.reference ? geometryPoints(selected.geometry) : null;
      const at = pub ? pub[Math.floor(pub.length / 2)] : !selected ? focusPoint : undefined;
      const r = await askMapAssistant(company.id, question, history, { selectedId: pub ? undefined : selected?.id, at, radiusM: radius }, image);
      setMsgs((m) => [...m, { role: 'assistant', content: r.answer, sources: r.sources, report: r.report, choices: r.choices }]);
      const ids = r.sources.filter((s) => s.collection === 'gis.features' || s.collection === 'public').map((s) => s.id);
      if (ids.length) onShowSources(ids);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void ask(q.trim()); };

  if (isLocal) return <p className="gnote">The AI assistant is not available in the local test workspace.</p>;
  if (statusError) return <p className="gerr">{statusError}</p>;
  if (!status) return <p className="gsub" role="status">Checking the assistant…</p>;
  if (!status.configured) return <p className="gnote">Ractify AI is temporarily unavailable. Please try again soon.</p>;
  if (!status.enabled) return <p className="gnote">The AI assistant is off for this company. {status.canManage ? <Link className="link" to="/ai/setup">Turn it back on in Ractify AI → AI setup</Link> : 'An owner or admin can turn it on.'}</p>;

  const answer = (m: Msg) => <AnswerText text={m.content} cite={(key) => { const i = (m.sources ?? []).findIndex((s) => `${s.collection}:${s.id}` === key), s = m.sources?.[i]; return s && { label: String(i + 1), title: s.label, onClick: () => onShowSources([s.id]) }; }} />;
  return (
    <div className="gai">
      <div className="gai__ctx">
        <AiMark size={14} />
        <span>{selected ? <>Focused on <b>{selected.name}</b></> : focusPoint ? <>Focused on map point {focusPoint[0].toFixed(5)}, {focusPoint[1].toFixed(5)}</> : 'Whole company workspace'}</span>
        <label>within <select className="select" value={radius} onChange={(e) => setRadius(Number(e.target.value))}>{[15, 30, 50, 100, 250, 500].map((r) => <option key={r} value={r}>{Math.round(r * 3.28)} ft</option>)}</select></label>
      </div>
      <div className="gai__log" aria-live="polite">
        {msgs.length === 0 && (
          <div className="gstack">
            <p className="gsub">Answers come from your company’s records and published records around the place you ask about, with distances measured by the app. Interpretations are labeled as suggestions. Nothing is changed on the map.</p>
            <div className="gai__prompts">{PROMPTS.map((p) => <button key={p} className="gchip" onClick={() => void ask(p)}>{p}</button>)}</div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} ref={i === msgs.length - 1 ? newest : undefined} className={`gai__m gai__m--${m.role}`}>
            {m.photo && <img src={m.photo} alt="Attached field photo" className="gai__photo" />}
            {m.role === 'user' ? <div className="gai__text">{m.content}</div> : m.report
              ? <><h3 className="arpt-title">{m.report.address ?? 'This spot'}</h3><AddressReport r={m.report} lead={<div className="arpt-lead">{answer(m)}</div>} onOpen={(x) => x.at && onGoTo(x.at)} /></>
              : answer(m)}
            {!!m.choices?.length && <PlaceChoices choices={m.choices} onAsk={busy ? undefined : (question) => void ask(question)} />}
            {m.sources && m.sources.length > 0 && (
              <div className="gai__src">
                <span className="gsub">Sources:</span>
                {m.sources.map((s, i) => s.collection === 'gis.features' || s.collection === 'public'
                  ? <button key={s.collection + s.id} className="gchip" onClick={() => onShowSources([s.id])}><b>{i + 1}</b> {s.label}</button>
                  : <span key={s.collection + s.id} className="gchip is-static"><b>{i + 1}</b> {s.label}</span>)}
              </div>
            )}
            {m.role === 'assistant' && <p className="gai__label">AI-generated from the records. Interpretations are suggestions, not verified facts.</p>}
          </div>
        ))}
        {busy && <p className="gsub" role="status">Analyzing records…</p>}
        {error && <p className="gerr" role="alert">{error}</p>}
        <div ref={end} />
      </div>
      <form className="gai__form" onSubmit={submit}>
        {photo && <div className="gai__att"><img src={photo.url} alt="Photo to analyze" /><button type="button" className="gicon" aria-label="Remove photo" onClick={() => setPhoto(null)}><X size={14} /></button><span className="gsub">The AI suggests possible asset types; you confirm.</span></div>}
        <div className="gai__row">
          <label className="gicon" title="Attach a field photo to identify an asset"><ImagePlus size={17} /><input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) setPhoto({ file: f, url: URL.createObjectURL(f) }); e.target.value = ''; }} /></label>
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={photo ? 'What should the AI look for in this photo?' : 'Ask about the map…'} aria-label="Ask the AI about the map" maxLength={2000} />
          <button className="btn btn--primary btn--sm" disabled={busy || !q.trim()} aria-label="Send"><Send size={14} /></button>
        </div>
      </form>
    </div>
  );
}
