import { useEffect, useId, useRef, useState } from 'react';
import { Loader2, MapPin } from 'lucide-react';
import { suggestAddresses, type AddressSuggestion } from '@/config/map';

type State = { s: 'idle' } | { s: 'loading' } | { s: 'ok'; q: string; hits: AddressSuggestion[]; source: string } | { s: 'error' };

/**
 * Text field with address (or city) suggestions from the map's geocoder. Suggestions are only what the geocoder
 * returns; typing on without choosing always works, including when the service is down.
 * Keyboard: arrows move, Enter chooses, Escape closes.
 */
export function AddressInput({ label, value, onChange, onPick, kind, error, placeholder, hint }: {
  label: string; value: string; onChange: (v: string) => void; onPick: (label: string) => void; kind: 'address' | 'city'; error?: string; placeholder?: string; hint?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>({ s: 'idle' });
  const [active, setActive] = useState(-1);
  const [retry, setRetry] = useState(0);
  /** Text that came from a choice (or was there on load): not looked up again until edited. */
  const settled = useRef(value);
  const min = kind === 'city' ? 2 : 3;

  useEffect(() => {
    const q = value.trim();
    if (q.length < min || value === settled.current) { setState({ s: 'idle' }); return; }
    const ctl = new AbortController();
    setState({ s: 'loading' });
    const t = setTimeout(() => {
      const limit = setTimeout(() => ctl.abort('timeout'), 8000);
      suggestAddresses(q, null, ctl.signal, kind)
        .then((r) => { if (!ctl.signal.aborted) { setState({ s: 'ok', q, ...r }); setActive(-1); } })
        .catch(() => { if (!ctl.signal.aborted || ctl.signal.reason === 'timeout') setState({ s: 'error' }); })
        .finally(() => clearTimeout(limit));
    }, 280);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [value, kind, min, retry]);

  const hits = state.s === 'ok' ? state.hits : [];
  const showing = open && state.s !== 'idle';
  const choose = (h: AddressSuggestion) => { settled.current = h.label; setOpen(false); setState({ s: 'idle' }); onPick(h.label); };
  useEffect(() => { document.getElementById(`${id}-o${active}`)?.scrollIntoView({ block: 'nearest' }); }, [active, id]);

  return (
    <div className="field addr" data-case="place" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <label className="field__label" htmlFor={id}>{label}</label>
      <div className="addr__box">
        <input
          id={id} className="input" role="combobox" aria-autocomplete="list" aria-expanded={showing} aria-controls={`${id}-l`} aria-activedescendant={showing && active >= 0 ? `${id}-o${active}` : undefined}
          aria-invalid={!!error} aria-describedby={error ? `${id}-e` : undefined} autoComplete="off" autoCapitalize="words" placeholder={placeholder} value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            // Tidied capitals on leaving the field (core/text/blur.ts) are not typing: nothing to look up.
            const typed = document.activeElement === e.target;
            settled.current = typed ? '' : e.target.value;
            if (typed) setOpen(true);
            onChange(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && showing) { e.preventDefault(); e.stopPropagation(); setOpen(false); return; }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              if (!hits.length) return;
              e.preventDefault(); setOpen(true);
              setActive((a) => (e.key === 'ArrowDown' ? (a + 1) % hits.length : (a <= 0 ? hits.length : a) - 1));
            } else if (e.key === 'Enter' && showing && active >= 0 && hits[active]) { e.preventDefault(); choose(hits[active]); }
          }}
        />
        {showing && (
          <div className="addr__pop" onMouseDown={(e) => e.preventDefault()}>
            <ul id={`${id}-l`} role="listbox" aria-label={`${label.replace(/\s*\*$/, '')} suggestions`}>
              {hits.map((h, i) => (
                <li key={h.id} id={`${id}-o${i}`} role="option" aria-selected={i === active} className={i === active ? 'is-active' : ''} onMouseEnter={() => setActive(i)} onClick={() => choose(h)}>
                  <MapPin size={15} aria-hidden /><span>{h.label}</span>
                </li>
              ))}
            </ul>
            <p className="addr__note" role="status">
              {state.s === 'loading' && <><Loader2 size={14} className="spin" aria-hidden /> Looking up {kind === 'city' ? 'cities' : 'addresses'}…</>}
              {state.s === 'ok' && !hits.length && <>No match found. Check the spelling, or keep what you typed.</>}
              {state.s === 'ok' && hits.length > 0 && <>Suggestions: {state.source}</>}
              {state.s === 'error' && <>Suggestions are unavailable right now. You can keep typing the {kind === 'city' ? 'city' : 'address'}. <button type="button" className="link-btn" onClick={() => setRetry((n) => n + 1)}>Try again</button></>}
            </p>
          </div>
        )}
      </div>
      {hint && !error && <span className="field__hint">{hint}</span>}
      {error && <span id={`${id}-e`} className="field__error" role="alert">{error}</span>}
    </div>
  );
}
