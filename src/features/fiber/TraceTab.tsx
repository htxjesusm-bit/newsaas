import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Flag, MapPin } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { strandLabel, traceStrand } from '@/core/fiber/logic';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { RecordBadge, Swatch, mapLink } from './shared';

export function TraceTab() {
  const { data } = useSession();
  const [sp, setSp] = useSearchParams();
  const f = data.fiber;
  const cableId = f.cables.find((c) => c.id === sp.get('cable'))?.id ?? f.cables[0]?.id ?? '';
  const cable = f.cables.find((c) => c.id === cableId);
  const strandRaw = Number(sp.get('strand') ?? 1);
  const dir = sp.get('dir') === 'origin' ? 'origin' : 'dest';
  const valid = !!cable && Number.isInteger(strandRaw) && strandRaw >= 1 && strandRaw <= cable.fiberCount;
  const trace = valid ? traceStrand(f, { cableId, strand: strandRaw }, dir) : null;
  const set = (patch: Record<string, string>) => setSp({ cable: cableId, strand: String(strandRaw), dir, ...patch });
  const weak = trace?.hops.filter((h) => h.splice && h.splice.record !== 'verified').length ?? 0;
  const project = cable?.projectId;

  return (
    <div className="stack">
      <Card title="Trace a fiber" subtitle="Follows recorded splices through closures, cabinets and splitters. It never guesses a connection: if a record is missing, the trace stops and says why.">
        <div className="form__grid">
          <Field label="Cable"><select className="select" value={cableId} onChange={(e) => set({ cable: e.target.value, strand: '1' })}>{f.cables.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.fiberCount}F)</option>)}</select></Field>
          <Field label="Strand number" error={!valid && cable ? `Enter 1 to ${cable.fiberCount}` : undefined}><input className="input" inputMode="numeric" value={sp.get('strand') ?? '1'} onChange={(e) => set({ strand: e.target.value })} /></Field>
          <Field label="Trace toward"><select className="select" value={dir} onChange={(e) => set({ dir: e.target.value })}><option value="dest">Destination end</option><option value="origin">Origin end</option></select></Field>
        </div>
      </Card>
      {f.cables.length === 0 && <p className="empty">There are no cables to trace.</p>}
      {trace && cable && (
        <Card title={`Recorded path from ${cable.name} strand ${strandRaw}`}
          action={trace.gisNames.length ? <Link className="btn btn--secondary btn--sm" to={mapLink(project, trace.gisNames)}><MapPin size={14} /> Show on map</Link> : <span className="sub">No mapped assets on this path</span>}>
          {weak > 0 && <p className="notice" role="note"><AlertTriangle size={14} aria-hidden /> {weak} splice record{weak > 1 ? 's' : ''} on this path {weak > 1 ? 'are' : 'is'} not verified. Treat the path as unconfirmed until checked in the field or on the splice sheet.</p>}
          <ol className="fb-trace">
            {trace.hops.map((h, i) => (
              <li key={i}>
                <div className="fb-trace__cable"><Swatch n={h.strand} size={14} /> <Link className="link" to={`/fiber/cables/${h.cable.id}?tab=strands&strand=${h.strand}`}><strong>{h.cable.name}</strong></Link> strand {h.strand}<span className="sub">{strandLabel(h.strand).split('· ')[1]}</span></div>
                {h.node && <div className="fb-trace__node">at <Link className="link" to={`/fiber/closures/${h.node.id}?tab=diagram`}>{h.node.name}</Link> <span className="sub">({h.node.kind})</span>{h.splice && <> · <RecordBadge r={h.splice.record} />{h.splice.lossDb !== undefined && <span className="sub"> reported {h.splice.lossDb.toFixed(2)} dB</span>}</>}</div>}
              </li>
            ))}
          </ol>
          <p className="fb-trace__end"><Flag size={14} aria-hidden /> <Badge tone="neutral">End of documented path</Badge> {trace.end}</p>
        </Card>
      )}
    </div>
  );
}
