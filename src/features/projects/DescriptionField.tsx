import { useEffect, useId, useRef, useState } from 'react';
import { Check, Loader2, RotateCcw, Sparkles, X } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { api } from '@/features/billing/client';
import { Button } from '@/components/ui/Button';

interface Improved { text: string; /** Figures in the result that are not in the contractor's text. */ check: string[] }
type State = { s: 'idle' } | { s: 'loading' } | { s: 'review'; text: string; check: string[] } | { s: 'error'; message: string };

export const MIN_DESCRIPTION = 10;

/**
 * Project Description with "Improve with AI". The contractor's text is never replaced on its own: the rewrite
 * opens below it, can be edited there, and only "Use this version" puts it in the field.
 */
export function DescriptionField({ value, onChange, disabled, rows = 5, hideLabel }: { value: string; onChange: (v: string) => void; disabled?: boolean; rows?: number; hideLabel?: boolean }) {
  const id = useId();
  const { company } = useSession();
  const [state, setState] = useState<State>({ s: 'idle' });
  /** The text before the last accepted rewrite, for Undo. */
  const [before, setBefore] = useState<string | null>(null);
  const run = useRef(0);
  useEffect(() => () => { run.current = -1; }, []);

  const improve = async () => {
    const me = ++run.current;
    setState({ s: 'loading' });
    try {
      const r = await api<Improved>('/api/ai/assistant', { method: 'POST', body: { companyId: company.id, mode: 'describe', text: value } });
      if (run.current !== me) return;
      if (!r || typeof r.text !== 'string' || !r.text.trim()) throw new Error('The AI service did not return a description. Try again.');
      setState({ s: 'review', text: r.text, check: r.check ?? [] });
    } catch (e) { if (run.current === me) setState({ s: 'error', message: (e as Error).message }); }
  };
  const close = () => { run.current++; setState({ s: 'idle' }); };
  const tooShort = value.trim().length < MIN_DESCRIPTION;

  return (
    <div className="field field--wide desc" data-case="sentence">
      <div className="desc__head">
        <label className={hideLabel ? 'sr-only' : 'field__label'} htmlFor={id}>Project Description</label>
        {!disabled && (
          <Button size="sm" className="desc__ai" icon={state.s === 'loading' ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />} disabled={tooShort || state.s === 'loading'} title={tooShort ? 'Write a few words first' : undefined} onClick={() => void improve()}>
            {state.s === 'loading' ? 'Improving…' : 'Improve with AI'}
          </Button>
        )}
      </div>
      <textarea id={id} className="textarea" rows={rows} disabled={disabled} value={value} placeholder="What is being built, where, and anything the crew should know." autoCapitalize="sentences" onChange={(e) => { setBefore(null); onChange(e.target.value); }} aria-describedby={`${id}-h`} />
      <span id={`${id}-h`} className="field__hint">
        {before !== null ? <>AI version in use. <button type="button" className="link-btn" onClick={() => { onChange(before); setBefore(null); }}>Undo</button></>
          : disabled ? null : 'A few rough sentences are enough. Improve with AI tidies them up and lets you review the result first.'}
      </span>

      {state.s === 'loading' && <p className="desc__status" role="status">Organizing your description. Your text stays as it is.</p>}
      {state.s === 'error' && <div className="desc__status desc__status--error" role="alert"><span>{state.message} Your text is unchanged.</span><Button size="sm" icon={<RotateCcw size={14} />} onClick={() => void improve()}>Try again</Button></div>}
      {state.s === 'review' && (
        <section className="desc__review" aria-label="Suggested description">
          <header><Sparkles size={15} aria-hidden /><strong>Suggested version</strong><span className="sub">Review and edit it before using it.</span></header>
          <textarea className="textarea" data-case="none" aria-label="Suggested project description" rows={Math.min(16, Math.max(6, state.text.split('\n').length + 2))} value={state.text} autoFocus onChange={(e) => setState({ ...state, text: e.target.value })} />
          {state.check.length > 0 && <p className="desc__check" role="note">Check before using: {state.check.map((c) => `“${c}”`).join(', ')} {state.check.length === 1 ? 'is' : 'are'} not in what you wrote.</p>}
          <div className="btn-row">
            <Button size="sm" variant="primary" icon={<Check size={14} />} disabled={!state.text.trim()} onClick={() => { setBefore(value); onChange(state.text.trim()); close(); }}>Use this version</Button>
            <Button size="sm" icon={<X size={14} />} onClick={close}>Keep mine</Button>
            <Button size="sm" variant="ghost" icon={<RotateCcw size={14} />} onClick={() => void improve()}>Write again</Button>
          </div>
        </section>
      )}
    </div>
  );
}
