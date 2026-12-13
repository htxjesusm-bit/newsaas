import { useMemo, useState } from 'react';
import { Globe, Search, Sparkles } from 'lucide-react';
import { geocode } from '@/config/map';
import type { FieldCapture, GisFeature, LatLng } from '@/core/gis/types';
import type { Project } from '@/core/data/types';
import { LAYER_BY_ID } from '@/core/gis/meta';

export type SearchHit =
  | { kind: 'feature'; id: string; label: string; hint: string }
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

export function MapSearch({ features, projects, captures, aiReady, onPick }: { features: GisFeature[]; projects: Project[]; captures: FieldCapture[]; aiReady: boolean; onPick: (h: SearchHit) => void }) {
  const [q, setQ] = useState('');
  const [online, setOnline] = useState<{ q: string; hits: SearchHit[]; msg?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(0);
  const term = q.trim().toLowerCase();

  const local = useMemo<SearchHit[]>(() => {
    if (term.length < 2) return [];
    const out: SearchHit[] = [];
    const c = parseCoords(q);
    if (c) out.push({ kind: 'coords', id: 'xy', label: `${c[0].toFixed(6)}, ${c[1].toFixed(6)}`, hint: 'Go to coordinates (WGS 84)', at: c });
    out.push(...projects.filter((x) => [x.name, x.client, x.address, x.location].some((s) => s?.toLowerCase().includes(term))).slice(0, 5).map((x): SearchHit => ({ kind: 'project', id: x.id, label: x.name, hint: `Project · ${x.address}` })));
    const exact = features.filter((x) => x.name.toLowerCase() === term);
    const rest = features.filter((x) => x.name.toLowerCase() !== term && [x.name, x.label, x.status, LAYER_BY_ID[x.layer]?.noun ?? '', ...Object.values(x.details)].some((s) => s.toLowerCase().includes(term)));
    out.push(...[...exact, ...rest].slice(0, 10).map((x): SearchHit => ({ kind: 'feature', id: x.id, label: x.name, hint: `${LAYER_BY_ID[x.layer]?.noun} · ${x.label}` })));
    out.push(...captures.filter((x) => x.position && x.note.toLowerCase().includes(term)).slice(0, 4).map((x): SearchHit => ({ kind: 'capture', id: x.id, label: 'Field capture', hint: x.note.slice(0, 80), at: x.position! })));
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

  const shownOnline = online && online.q === q ? online : null;
  const all = [...local, ...(shownOnline?.hits ?? [])];
  const choose = (h: SearchHit) => { onPick(h); setQ(''); setOnline(null); setActive(0); };

  return (
    <div className="gsearch">
      <form className="gsearch__bar" role="search" onSubmit={(e) => { e.preventDefault(); if (all[active]) choose(all[active]); else void searchOnline(); }}>
        <Search size={16} aria-hidden />
        <input value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(all.length - 1, a + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
          if (e.key === 'Escape') setQ('');
        }} placeholder="Search asset ID, pole, route, project, address or coordinates" aria-label="Search the map" aria-autocomplete="list" aria-controls="gsearch-list" />
        <button type="button" className="gsearch__addr" onClick={() => void searchOnline()} disabled={busy || !q.trim()} title="Search addresses online"><Globe size={14} /> {busy ? 'Searching…' : 'Address'}</button>
      </form>
      {term.length >= 2 && (
        <ul className="gsearch__list" id="gsearch-list" aria-label="Search results">
          {all.map((h, i) => <li key={h.kind + h.id + i}><button className={i === active ? 'is-active' : ''} onMouseEnter={() => setActive(i)} onClick={() => choose(h)}>{h.kind === 'ai' ? <Sparkles size={14} className="gsearch__ai" /> : null}<span><b>{h.label}</b><span className="gsub block">{h.hint}</span></span></button></li>)}
          {all.length === 0 && !shownOnline && <li className="gsub gsearch__none">No records match. Press “Address” to search addresses online.</li>}
          {shownOnline?.msg && <li className="gsub gsearch__none" role="status">{shownOnline.msg}</li>}
        </ul>
      )}
    </div>
  );
}
