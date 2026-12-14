import { useMemo } from 'react';
import { Badge } from '@/components/ui/Badge';
import { VERIFICATION, validateRecord, type CheckResult } from '@/core/gis/verification';
import type { BBox } from '@/core/gis/reference';
import type { GisFeature, GisImport } from '@/core/gis/types';

const RESULT: Record<CheckResult, { text: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  pass: { text: 'OK', tone: 'success' }, warn: { text: 'Check', tone: 'warning' }, fail: { text: 'Problem', tone: 'danger' }, na: { text: 'n/a', tone: 'neutral' },
};

export function VerificationBadge({ f, others }: { f: GisFeature; others?: GisFeature[] }) {
  const r = useMemo(() => validateRecord(f, { others }), [f, others]);
  return <Badge tone={VERIFICATION[r.status].tone} dot>{VERIFICATION[r.status].label}</Badge>;
}

/** What a record's position rests on, and the validation checks behind it. */
export function VerificationSection({ f, others, imports, coverage, onSelect }: {
  f: GisFeature; others: GisFeature[]; imports?: GisImport[]; coverage?: BBox; onSelect?: (id: string) => void;
}) {
  const r = useMemo(() => validateRecord(f, { others, imports, coverage }), [f, others, imports, coverage]);
  const v = VERIFICATION[r.status];
  return (
    <section className="gstack gverify" aria-label="Verification">
      <div className="ghead-row"><h4 className="gh">Verification</h4><Badge tone={v.tone} dot>{v.label}</Badge></div>
      <p className="gsub">{v.meaning}</p>
      <ul className="gplain">{r.reasons.map((x, i) => <li key={i}>{x}</li>)}</ul>
      <details className="gsrc__why"><summary>Validation checks ({r.checks.filter((c) => c.result === 'fail').length} problem{r.checks.filter((c) => c.result === 'fail').length === 1 ? '' : 's'}, {r.checks.filter((c) => c.result === 'warn').length} to check)</summary>
        <dl className="gfacts">{r.checks.map((c) => <div key={c.id}><dt>{c.label}</dt><dd><Badge tone={RESULT[c.result].tone}>{RESULT[c.result].text}</Badge> {c.detail}</dd></div>)}</dl>
      </details>
      {r.comparisons.length > 0 && onSelect && (
        <div className="gchips">{r.comparisons.map((c) => <button key={c.other.id} className="gchip" onClick={() => onSelect(c.other.id)}>{c.relation === 'conflicting' ? 'Conflicting' : c.relation === 'matching' ? 'Matching' : 'Parallel'}: {c.other.name}</button>)}</div>
      )}
    </section>
  );
}
