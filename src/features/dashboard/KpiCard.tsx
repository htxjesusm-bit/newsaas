import { Link } from 'react-router-dom';
import { Badge, type Tone } from '@/components/ui/Badge';

/** A key figure; with `to`, the whole card opens the page behind the number. */
export function KpiCard({ label, value, note, tone = 'neutral', to }: { label: string; value: string; note?: string; tone?: Tone; to?: string }) {
  const body = (
    <>
      <p className="kpi__label">{label}</p>
      <p className="kpi__value">{value}</p>
      {note && (tone === 'neutral' ? <p className="kpi__note">{note}</p> : <Badge tone={tone} dot>{note}</Badge>)}
    </>
  );
  return to ? <Link className="kpi kpi--link" to={to} aria-label={`${label}: ${value}${note ? `, ${note}` : ''}. Open`}>{body}</Link> : <div className="kpi">{body}</div>;
}
