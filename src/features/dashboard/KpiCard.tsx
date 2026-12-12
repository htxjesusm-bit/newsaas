import { Badge, type Tone } from '@/components/ui/Badge';

export function KpiCard({ label, value, note, tone = 'neutral' }: { label: string; value: string; note?: string; tone?: Tone }) {
  return (
    <div className="kpi">
      <p className="kpi__label">{label}</p>
      <p className="kpi__value">{value}</p>
      {note && (tone === 'neutral' ? <p className="kpi__note">{note}</p> : <Badge tone={tone} dot>{note}</Badge>)}
    </div>
  );
}
