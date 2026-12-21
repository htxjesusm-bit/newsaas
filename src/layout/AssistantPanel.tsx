import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send, X } from 'lucide-react';
import { AiMark } from '@/components/ui/AiMark';
import { Link } from 'react-router-dom';
import { askAssistant, sourceLink, useAssistantStatus, type Source } from '@/core/ai/assistant';
import { useSession } from '@/core/company/SessionProvider';

type Msg = { role: 'user' | 'assistant'; content: string; sources?: Source[] };

/** Company AI assistant: answers questions from this company's records, cites them, and never changes data. */
export function AssistantPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { company } = useSession();
  const { status, error: statusError } = useAssistantStatus();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, busy]);

  if (!open) return null;
  const ready = status?.configured && status.enabled;

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const question = q.trim();
    if (!question || busy) return;
    const history = msgs.map(({ role, content }) => ({ role, content }));
    setMsgs((m) => [...m, { role: 'user', content: question }]);
    setQ(''); setBusy(true); setError(null);
    try {
      const r = await askAssistant(company.id, question, history);
      setMsgs((m) => [...m, { role: 'assistant', content: r.answer, sources: r.sources }]);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="AI assistant">
        <header className="drawer__head">
          <h2><AiMark size={18} aria-hidden /> Assistant</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close assistant"><X size={18} /></button>
        </header>
        <div className="drawer__body" aria-live="polite">
          {!status && !statusError && <p className="sub">Checking assistant status…</p>}
          {statusError && <p className="notice notice--warn">{statusError}</p>}
          {status && !status.configured && <p className="notice">The AI assistant is not available on this server yet. <Link className="link" to="/ai/setup" onClick={onClose}>Learn more</Link></p>}
          {status?.configured && !status.enabled && (
            <p className="notice">The assistant is turned off for {company.name}. {status.canManage ? <Link className="link" to="/ai/setup" onClick={onClose}>Turn it back on in AI setup</Link> : 'Ask an owner or admin to turn it on.'}</p>
          )}
          {ready && msgs.length === 0 && <p className="sub">Ask about your projects, map records, field reports, fiber or materials. Answers come only from your company’s records and list the records used. The assistant cannot change anything.</p>}
          {msgs.map((m, i) => (
            <div key={i} className={`chat chat--${m.role}`}>
              <p className="chat__text">{m.content}</p>
              {m.sources && m.sources.length > 0 && (
                <ul className="chat__sources" aria-label="Sources">{m.sources.map((s) => <li key={`${s.collection}:${s.id}`}><Link className="link" to={sourceLink(s)} onClick={onClose}>{s.label}</Link></li>)}</ul>
              )}
            </div>
          ))}
          {busy && <p className="sub" role="status">Thinking…</p>}
          {error && <p className="notice notice--warn" role="alert">{error}</p>}
          <div ref={end} />
        </div>
        <form className="drawer__foot" onSubmit={send}>
          <input value={q} onChange={(e) => setQ(e.target.value)} disabled={!ready || busy} maxLength={2000}
            placeholder={ready ? 'Ask about your projects…' : 'Assistant unavailable'} aria-label="Message the assistant" />
          <button className="icon-btn" type="submit" disabled={!ready || busy || !q.trim()} aria-label="Send"><Send size={18} /></button>
        </form>
      </aside>
    </>
  );
}
