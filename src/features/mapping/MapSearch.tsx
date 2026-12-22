import { useEffect, useMemo, useRef, useState } from 'react';
import { Globe, Loader2, MapPin, Search } from 'lucide-react';
import { AiMark } from '@/components/ui/AiMark';
import { geocode, resolveSuggestion, suggestAddresses, type AddressSuggestion } from '@/config/map';
import { UTILITY_KINDS, utilityKindOf } from '@/core/gis/utilityKind';
import type { FieldCapture, GisFeature, LatLng } from '@/core/gis/types';
import type { Project } from '@/core/data/types';
import { LAYER_BY_ID } from '@/core/gis/meta';

export type SearchHit =
  | { kind: 'feature'; id: string; label: string; hint: string; color?: string }
  | { kind: 'suggest'; id: string; label: string; hint: string; s: AddressSuggestion }
  | { kind: 'project'; id: string; label: string; hint: string }
  | { kind: 'address'; id: string; label: string; hint: string; at: LatLng }
  | { kind: 'coords'; id: string; label: string; hint: string; at: LatLng }
  | { kind: 'capture'; id: string; label: string; hint: string; at: LatLng }
  | { kind: 'ai'; id: string; label: string; hint: string };

/** "29.76, -95.37", "29.76 -95.37" or "N29.76 W95.37" → [lat, lng]. */
export function parseCoords(s: string): LatLng | null {
  const m = s.trim().match(/^([NS])?\s*(-?\d{1,2}(?:\.\d+)?)\s*°?\s*([NS])?[\s,;]+([EW])?\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?$/i);
  if (!m) return null;
  let lat = Number(m[2]), lng = Number(m[5]);
  if (/s/i.test(m[1] ?? m[3] ?? '')) lat = -Math.abs(lat);
  if (/w/i.test(m[4] ?? m[6] ?? '')) lng = -Math.abs(lng);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
}

export function MapSearch({ features, projects, captures, aiReady, onPick, near }: { features: GisFeature[]; projects: Project[]; captures: FieldCapture[]; aiReady: boolean; onPick: (h: SearchHit) => void; near?: () => LatLng | null }) {
  const [q, setQ] = useState('');
  const [online, setOnline] = useState<{ q: string; hits: SearchHit[]; msg?: string } | null>(null);
  const [sugg, setSugg] = useState<{ q: string; hits: AddressSuggestion[]; source: string; error?: boolean } | null>(null);
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(true);
  const ctl = useRef<AbortController | null>(null);
  const term = q.trim().toLowerCase();

  // Address suggestions while typing: 250 ms after the last key, the previous request cancelled.
  useEffect(() => {
    ctl.current?.abort();
    const text = q.trim();
    if (text.length < 3 || parseCoords(text)) { setSugg(null); setTyping(false); return; }
    setTyping(true);
    const c = new AbortController();
    ctl.current = c;
    const t = setTimeout(() => {
      suggestAddresses(text, near?.() ?? null, c.signal)
        .then((r) => { if (!c.signal.aborted) setSugg({ q: text, ...r }); })
        .catch(() => { if (!c.signal.aborted) setSugg({ q: text, hits: [], source: '', error: true }); })
        .finally(() => { if (!c.signal.aborted) setTyping(false); });
    }, 250);
    return () => { clearTimeout(t); c.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const local = useMemo<SearchHit[]>(() => {
    if (term.length < 2) return [];
    const out: SearchHit[] = [];
    const c = parseCoords(q);
    if (c) out.push({ kind: 'coords', id: 'xy', label: `${c[0].toFixed(6)}, ${c[1].toFixed(6)}`, hint: 'Go to coordinates (WGS 84)', at: c });
    out.push(...projects.filter((x) => [x.name, x.client, x.address, x.location].some((s) => s?.toLowerCase().includes(term))).slice(0, 4).map((x): SearchHit => ({ kind: 'project', id: x.id, label: x.name, hint: `Project · ${x.address}` })));
    const exact = features.filter((x) => x.name.toLowerCase() === term);
    const rest = features.filter((x) => x.name.toLowerCase() !== term && [x.name, x.label, x.status, LAYER_BY_ID[x.layer]?.noun ?? '', ...Object.values(x.details)].some((s) => s.toLowerCase().includes(term)));
    out.push(...[...exact, ...rest].slice(0, 6).map((x): SearchHit => { const k = utilityKindOf(x); return { kind: 'feature', id: x.id, label: x.name, hint: `${x.reference?.noun ?? (k ? UTILITY_KINDS[k].label : LAYER_BY_ID[x.layer]?.noun)} · ${x.label}`, color: k ? UTILITY_KINDS[k].color : LAYER_BY_ID[x.layer]?.color }; }));
    out.push(...captures.filter((x) => x.position && x.note.toLowerCase().includes(term)).slice(0, 3).map((x): SearchHit => ({ kind: 'capture', id: x.id, label: 'Field capture', hint: x.note.slice(0, 80), at: x.position! })));
    if (aiReady && term.split(/\s+/).length >= 3) out.push({ kind: 'ai', id: 'ai', label: `Ask AI: “${q.trim()}”`, hint: 'Natural-language search over your records' });
    return out;
  }, [term, q, features, projects, captures, aiReady]);

  const searchOnline = async () => {
    if (!q.trim()) return;
    setBusy(true);
    try {
      const { hits, source } = await geocode(q.trim());
      setOnline({ q, hits: hits.map((x) => ({ kind: 'address', id: x.id, label: x.label, hint: `Address (${source})`, at: x.at })), msg: hits.length ? undefined : 'No matching addresses found.' });
    } catch {
      setOnline({ q, hits: [], msg: 'Address search could not reach the geocoding service. Check your connection and try again.' });
    } finally { setBusy(false); }
  };

  const shownSugg = sugg && sugg.q === q.trim() ? sugg : null;
  const suggHits: SearchHit[] = (shownSugg?.hits ?? []).map((x) => ({ kind: 'suggest', id: x.id, label: x.label, hint: 'Address', s: x }));
  const shownOnline = online && online.q === q ? online : null;
  const all = [...local, ...suggHits, ...(shownOnline?.hits ?? []).filter((h) => !suggHits.some((x) => x.label === h.label))];
  const reset = () => { setQ(''); setOnline(null); setSugg(null); setActive(0); };
  const choose = async (h: SearchHit) => {
    if (h.kind !== 'suggest') { onPick(h); reset(); return; }
    setBusy(true);
    try {
      const at = await resolveSuggestion(h.s);
      if (at) { onPick({ kind: 'address', id: h.id, label: h.label, hint: 'Address', at }); reset(); }
      else setOnline({ q, hits: [], msg: 'That address could not be located. Try another suggestion.' });
    } catch {
      setOnline({ q, hits: [], msg: 'Address search could not reach the geocoding service. Check your connection and try again.' });
    } finally { setBusy(false); }
  };
  const waiting = typing && !shownSugg;

  return (
    <div className="gsearch" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }} onFocus={() => setOpen(true)}>
      <form className="gsearch__bar" role="search" onSubmit={(e) => { e.preventDefault(); if (all[active]) void choose(all[active]); else void searchOnline(); }}>
        <Search size={16} aria-hidden />
        <input value={q} onChange={(e) => { setQ(e.target.value); setActive(0); setOpen(true); }} onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(all.length - 1, a + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
          if (e.key === 'Escape') reset();
        }} placeholder="Address, city, ZIP, ID or coordinates" aria-label="Search the map" role="combobox" aria-expanded={open && term.length >= 2} aria-autocomplete="list" aria-controls="gsearch-list" aria-activedescendant={all[active] ? `gsearch-opt-${active}` : undefined} />
        {busy || waiting ? <Loader2 size={14} className="spin gsearch__pin" aria-label="Searching" /> : null}
        <button type="button" className="gsearch__addr" onClick={() => void searchOnline()} disabled={busy || !q.trim()} title="Search addresses online" aria-label="Search address"><Globe size={18} aria-hidden /> <span>Search address</span></button>
      </form>
      {open && term.length >= 2 && (
        <ul className="gsearch__list" id="gsearch-list" role="listbox" aria-label="Search results">
          {all.map((h, i) => <li key={h.kind + h.id + i} role="presentation"><button type="button" id={`gsearch-opt-${i}`} role="option" aria-selected={i === active} className={i === active ? 'is-active' : ''} onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => void choose(h)}>{h.kind === 'ai' ? <AiMark size={14} className="gsearch__ai" /> : h.kind === 'feature' && h.color ? <i className="gsearch__sw" style={{ background: h.color }} aria-hidden /> : h.kind === 'suggest' || h.kind === 'address' ? <MapPin size={14} className="gsearch__pin" aria-hidden /> : null}<span><b>{h.label}</b><span className="gsub block">{h.hint}</span></span></button></li>)}
          {all.length === 0 && waiting && <li className="gsub gsearch__none" role="status">Searching addresses…</li>}
          {all.length === 0 && !waiting && !shownOnline && <li className="gsub gsearch__none" role="status">{shownSugg?.error ? 'Address suggestions are unavailable right now. Press Enter or “Address” to search.' : 'No matching addresses, utilities or projects. Check the spelling or add a city or ZIP code.'}</li>}
          {shownOnline?.msg && <li className="gsub gsearch__none" role="status">{shownOnline.msg}</li>}
          {shownSugg && shownSugg.hits.length > 0 && <li className="gsub gsearch__src" role="presentation">Addresses: {shownSugg.source}</li>}
        </ul>
      )}
    </div>
  );
}
