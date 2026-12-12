import { useMemo, useState } from 'react';
import { Globe, Search } from 'lucide-react';
import type { FieldCapture, GisFeature, LatLng } from '@/core/gis/types';
import type { Project } from '@/core/data/types';
import { LAYER_BY_ID } from '@/core/gis/meta';
import { Button } from '@/components/ui/Button';

export type SearchHit =
  | { kind: 'feature'; id: string; label: string; hint: string }
  | { kind: 'project'; id: string; label: string; hint: string }
  | { kind: 'address'; id: string; label: string; hint: string; at: LatLng };

export function MapSearch({ features, projects, captures, onPick }: { features: GisFeature[]; projects: Project[]; captures: FieldCapture[]; onPick: (h: SearchHit | { kind: 'capture'; c: FieldCapture }) => void }) {
  const [q, setQ] = useState('');
  const [online, setOnline] = useState<{ q: string; hits: SearchHit[]; msg?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const term = q.trim().toLowerCase();

  const local = useMemo<SearchHit[]>(() => {
    if (term.length < 2) return [];
    const f = features.filter((x) => [x.name, x.label, x.status, ...Object.values(x.details)].some((s) => s.toLowerCase().includes(term)))
      .slice(0, 8).map((x): SearchHit => ({ kind: 'feature', id: x.id, label: x.name, hint: `${LAYER_BY_ID[x.layer].label} · ${x.label}` }));
    const p = projects.filter((x) => [x.name, x.client, x.address, x.location].some((s) => s.toLowerCase().includes(term)))
      .slice(0, 5).map((x): SearchHit => ({ kind: 'project', id: x.id, label: x.name, hint: `Project · ${x.address}` }));
    return [...p, ...f];
  }, [term, features, projects]);

  const searchOnline = async () => {
    if (!q.trim()) return;
    setBusy(true);
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=us&q=${encodeURIComponent(q.trim())}`, { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(String(r.status));
      const j: { place_id: number; display_name: string; lat: string; lon: string }[] = await r.json();
      setOnline({ q, hits: j.map((x) => ({ kind: 'address', id: String(x.place_id), label: x.display_name, hint: 'Address (OpenStreetMap Nominatim)', at: [parseFloat(x.lat), parseFloat(x.lon)] })), msg: j.length ? undefined : 'No matching addresses found.' });
    } catch {
      setOnline({ q, hits: [], msg: 'Address search could not reach the geocoding service. Check your connection and try again.' });
    } finally { setBusy(false); }
  };

  const capHits = term.length < 2 ? [] : captures.filter((c) => c.note.toLowerCase().includes(term) && c.position);
  const shownOnline = online && online.q === q ? online : null;

  return (
    <div className="mapsearch">
      <form className="mapsearch__bar" role="search" onSubmit={(e) => { e.preventDefault(); void searchOnline(); }}>
        <Search size={16} aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search projects, asset IDs, cable IDs, poles, handholes, or an address" aria-label="Search the map" />
        <Button size="sm" type="submit" icon={<Globe size={14} />} disabled={busy || !q.trim()} title="Sends your text to OpenStreetMap Nominatim">{busy ? 'Searching…' : 'Find address'}</Button>
      </form>
      {term.length >= 2 && (
        <ul className="mapsearch__list" aria-label="Search results">
          {local.map((h) => <li key={h.kind + h.id}><button onClick={() => { onPick(h); setQ(''); }}><b>{h.label}</b><span className="sub">{h.hint}</span></button></li>)}
          {capHits.map((c) => <li key={c.id}><button onClick={() => { onPick({ kind: 'capture', c }); setQ(''); }}><b>Field capture</b><span className="sub">{c.note}</span></button></li>)}
          {shownOnline?.hits.map((h) => <li key={h.id}><button onClick={() => { onPick(h); setQ(''); setOnline(null); }}><b>{h.label}</b><span className="sub">{h.hint}</span></button></li>)}
          {local.length === 0 && capHits.length === 0 && !shownOnline && <li className="sub mapsearch__none">No records match. Press “Find address” to search addresses online.</li>}
          {shownOnline?.msg && <li className="sub mapsearch__none" role="status">{shownOnline.msg}</li>}
        </ul>
      )}
    </div>
  );
}
