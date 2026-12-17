import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '@/features/billing/client';

interface Owner { name: string; id?: string; phone?: string; website?: string; report?: string; note?: string }
interface Group { kind: 'water' | 'sewer' | 'electric' | 'gas'; owners: Owner[]; source: string; asOf: string; error?: string }
const LABEL = { water: 'Water', sewer: 'Sewer', electric: 'Electric', gas: 'Gas' } as const;

/** Who serves the center of the map: useful everywhere, and above all where the owner does not publish its lines. */
export function UtilityOwners({ companyId, center, zoom }: { companyId: string; center: [number, number] | null; zoom: number }) {
  const at = center && zoom >= 12 ? `${center[0].toFixed(3)},${center[1].toFixed(3)}` : '';
  const [got, setGot] = useState<{ at: string; groups: Group[]; error: string }>({ at: '', groups: [], error: '' });
  useEffect(() => {
    if (!at) return;
    let live = true;
    const t = setTimeout(() => {
      api<{ owners: Group[] }>('/api/gis/public', { method: 'POST', body: { action: 'owners', companyId, at: at.split(',').map(Number) } })
        .then((r) => { if (live) setGot({ at, groups: r.owners ?? [], error: '' }); })
        .catch((e) => { if (live) setGot({ at, groups: [], error: e instanceof Error ? e.message : 'Could not look this up.' }); });
    }, 900);
    return () => { live = false; clearTimeout(t); };
  }, [at, companyId]);
  return (
    <section className="gstack grefsec" aria-label="Who serves this spot">
      <h4 className="gh">Who serves this spot</h4>
      {!at ? <p className="gsub">Zoom in to a town to see its water, sewer, electric and gas companies.</p>
        : got.at !== at ? <p className="gsub"><Loader2 size={12} className="spin" /> Looking up the center of the map…</p>
        : got.error ? <p className="gwarn">{got.error}</p>
        : (
          <>
            <dl className="gfacts">
              {got.groups.map((g) => (
                <div key={g.kind} title={`${g.source}, ${g.asOf}`}><dt>{LABEL[g.kind]}</dt><dd>
                  {g.error ?? (g.owners.length === 0 ? 'None on record here' : g.owners.map((o) => (
                    <span key={o.name + (o.id ?? '')} style={{ display: 'block' }}>
                      {o.website || o.report ? <a href={o.website ?? o.report} target="_blank" rel="noreferrer noopener">{o.name}</a> : o.name}{o.phone ? ` · ${o.phone}` : ''}{o.id ? ` · ${o.id}` : ''}{o.note ? ` · ${o.note}` : ''}
                    </span>)))}
                </dd></div>
              ))}
            </dl>
            <p className="gsub">For the center of the map. Service areas overlap and can be out of date (water {got.groups.find((g) => g.kind === 'water')?.asOf}, electric {got.groups.find((g) => g.kind === 'electric')?.asOf}, gas {got.groups.find((g) => g.kind === 'gas')?.asOf}), so confirm the owner. Where an owner does not publish its lines, ask it for records. Always call 811 before digging.</p>
          </>
        )}
    </section>
  );
}
