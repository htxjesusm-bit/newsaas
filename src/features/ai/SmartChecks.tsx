import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useAiActions } from '@/core/ai/actions';
import { CATEGORIES } from '@/core/ai/types';
import { useFindings, type ReviewedFinding } from '@/core/ai/useFindings';
import { useSession } from '@/core/company/SessionProvider';

export const SevBadge = ({ s }: { s: 'high' | 'medium' | 'low' }) => <Badge tone={s === 'high' ? 'danger' : s === 'medium' ? 'warning' : 'neutral'} dot>{s === 'high' ? 'High' : s === 'medium' ? 'Medium' : 'Low'}</Badge>;

export function SmartChecks() {
  const { all } = useFindings();
  const { can } = useSession();
  const a = useAiActions();
  const [cat, setCat] = useState(''); const [view, setView] = useState<'open' | 'reviewed'>('open');
  const [openId, setOpenId] = useState<string | null>(null); const [note, setNote] = useState('');
  const rows = all.filter((f) => (!cat || f.category === cat) && (view === 'open' ? !f.review : !!f.review));
  const counts = { high: all.filter((f) => !f.review && f.severity === 'high').length, open: all.filter((f) => !f.review).length, reviewed: all.filter((f) => f.review).length };
  const canReview = can('projects.manage');

  const act = (f: ReviewedFinding, status: 'acknowledged' | 'dismissed') => { a.review(f.id, f.title, status, note.trim()); setNote(''); setOpenId(null); };
  return (
    <div className="stack">
      <div className="fb-stats"><div><strong className={counts.high ? 'text-danger' : undefined}>{counts.high}</strong><span>High priority</span></div><div><strong>{counts.open}</strong><span>Open checks</span></div><div><strong>{counts.reviewed}</strong><span>Reviewed</span></div></div>
      <div className="toolbar">
        <select aria-label="Filter by category" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        <select aria-label="Show" value={view} onChange={(e) => setView(e.target.value as 'open' | 'reviewed')}><option value="open">Open</option><option value="reviewed">Reviewed</option></select>
      </div>
      {rows.length === 0 && <Card><p className="empty">{view === 'open' ? 'No open checks. Nothing in your current records triggers a rule.' : 'Nothing reviewed yet.'}</p></Card>}
      {rows.map((f) => (
        <Card key={f.id}>
          <div className="list__row"><div><SevBadge s={f.severity} /> <Badge>{f.category}</Badge></div></div>
          <h3 style={{ margin: '8px 0 4px' }}>{f.title}</h3>
          <p>{f.detail}</p>
          <details><summary>Why was this flagged?</summary><p className="sub">{f.basis}</p></details>
          <p className="sub">Records: {f.evidence.map((e, i) => <span key={i}><Link to={e.to} className="link">{e.label}</Link>{i < f.evidence.length - 1 ? ', ' : ''}</span>)}{f.projectId && <> · <Link to={`/projects/${f.projectId}`} className="link">Project</Link></>}</p>
          {f.review ? (
            <p className="sub">{f.review.status === 'dismissed' ? 'Dismissed' : 'Acknowledged'} by {f.review.by}{f.review.note ? `: ${f.review.note}` : ''} {canReview && <Button size="sm" variant="ghost" onClick={() => a.reopen(f.id, f.title)}>Reopen</Button>}</p>
          ) : canReview && (openId === f.id ? (
            <div className="form">
              <label className="field"><span className="field__label">Note (optional)</span><input value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <div className="toolbar"><Button variant="primary" size="sm" onClick={() => act(f, 'acknowledged')}>Acknowledge</Button><Button size="sm" onClick={() => act(f, 'dismissed')}>Dismiss</Button><Button size="sm" variant="ghost" onClick={() => setOpenId(null)}>Cancel</Button></div>
            </div>
          ) : <Button size="sm" onClick={() => { setOpenId(f.id); setNote(''); }}>Review</Button>)}
        </Card>))}
    </div>
  );
}
