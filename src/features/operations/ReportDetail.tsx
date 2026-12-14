import { useCrumbTitle } from '@/layout/Crumbs';
import { FileLink, StoredImage } from '@/core/files/storage';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSession } from '@/core/company/SessionProvider';
import { useOpsActions } from '@/core/ops/actions';
import { PRODUCTION_FIELDS } from '@/core/ops/types';
import { formatDate, timeAgo } from '@/core/format';
import { Card } from '@/components/ui/Card';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { crewName, ProjectLink, ReportBadge } from './shared';

export function ReportDetail() {
  const { id } = useParams();
  const { data: d, can, user } = useSession();
  const act = useOpsActions();
  const r = d.ops.reports.find((x) => x.id === id);
  useCrumbTitle(r ? `Daily report ${r.date}` : undefined);
  const [modal, setModal] = useState<null | 'approved' | 'returned' | 'reopen'>(null);
  if (!r) return <Card title="Report not found"><p className="empty">This report does not exist for this company. <Link className="link" to="/operations/reports">Back to reports</Link></p></Card>;
  const wo = d.ops.workOrders.find((w) => w.id === r.workOrderId);
  const mine = r.author.toLowerCase() === user.name.toLowerCase(); // names are capitalized on save; older records may not be
  const editable = (r.status === 'draft' || r.status === 'returned') && (mine || can('approvals.decide'));
  const reviewer = can('approvals.decide');
  const text = (label: string, v: string) => <div className="rp-block"><h3 className="sub-heading">{label}</h3><p>{v.trim() || <span className="sub">Nothing recorded.</span>}</p></div>;
  return (
    <div className="stack">
      <header className="page-head">
        <p className="eyebrow"><Link className="link" to="/operations/reports">Daily reports</Link> / {formatDate(r.date)}</p>
        <h1>Daily report: {formatDate(r.date)}</h1>
        <p className="lede"><ReportBadge s={r.status} /> · <ProjectLink d={d} id={r.projectId} /> · {crewName(d, r.crewId)} · by {r.author}</p>
      </header>
      {r.status === 'returned' && r.review && <p className="notice notice--warn" role="alert"><strong>Returned by {r.review.by}:</strong> {r.review.comment}</p>}
      {r.status === 'approved' && r.review && <p className="notice" role="status"><strong>Approved by {r.review.by}</strong> {timeAgo(r.review.at)}{r.review.comment ? `: ${r.review.comment}` : ''}. This is a recorded review, not a compliance certification.</p>}
      <div className="toolbar">
        {editable && <ButtonLink variant="primary" to={`/operations/reports/${r.id}/edit`}>{r.status === 'returned' ? 'Correct and resubmit' : 'Edit draft'}</ButtonLink>}
        {r.status === 'draft' && mine && <Button onClick={() => act.submitReport(r.id)}>Submit for review</Button>}
        {r.status === 'submitted' && reviewer && <><Button variant="primary" onClick={() => setModal('approved')}>Approve</Button><Button onClick={() => setModal('returned')}>Return for correction</Button></>}
        {r.status === 'approved' && reviewer && <Button onClick={() => setModal('reopen')}>Reopen for correction</Button>}
        {r.status === 'submitted' && !reviewer && <span className="sub">Waiting for a project manager or administrator to review.</span>}
      </div>
      <div className="grid--main">
        <Card title="Work summary">
          <dl className="facts"><div><dt>Weather</dt><dd>{r.weather}</dd></div><div><dt>Locations</dt><dd>{r.locations}</dd></div><div><dt>Crew on site</dt><dd>{r.crewMembers}</dd></div><div><dt>Work order</dt><dd>{wo ? <Link className="link" to={`/operations/work-orders/${wo.id}`}>{wo.code} {wo.title}</Link> : 'Not linked'}</dd></div></dl>
          {text('Work completed', r.completed)}{text('Materials used', r.materials)}
        </Card>
        <Card title="Production">
          <dl className="facts">{PRODUCTION_FIELDS.map((p) => <div key={p.key}><dt>{p.label}</dt><dd>{r.production[p.key].toLocaleString()} {p.unit}</dd></div>)}</dl>
        </Card>
      </div>
      <Card title="Conditions and observations">{text('Delays', r.delays)}{text('Obstacles', r.obstacles)}{text('Safety observations', r.safety)}{text('Notes', r.notes)}
        {r.photos.length > 0 && <div className="fb-photos">{r.photos.map((u) => <FileLink key={u} src={u} className=""><StoredImage src={u} alt="Report photo" /></FileLink>)}</div>}
      </Card>
      <Card title="Review history"><ul className="list">{r.history.length === 0 ? <li className="empty">No history.</li> : r.history.map((h) => <li key={h.id} className="list__item list__item--stack"><span>{h.text}</span><span className="sub">{h.by} · {timeAgo(h.at)}</span></li>)}</ul></Card>
      {modal && <ReviewModal kind={modal} onClose={() => setModal(null)} onSave={(c) => { if (modal === 'reopen') act.reopenReport(r.id, c); else act.reviewReport(r.id, modal, c); }} />}
    </div>
  );
}

function ReviewModal({ kind, onSave, onClose }: { kind: 'approved' | 'returned' | 'reopen'; onSave: (c: string) => void; onClose: () => void }) {
  const [c, setC] = useState(''); const [err, setErr] = useState('');
  const need = kind !== 'approved';
  const save = () => { if (need && !c.trim()) return setErr('Say what needs to be corrected.'); onSave(c.trim()); onClose(); };
  const title = kind === 'approved' ? 'Approve report' : kind === 'returned' ? 'Return for correction' : 'Reopen for correction';
  return <Modal title={title} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>{title}</Button></>}>
    <Field label={need ? 'What needs to be corrected? *' : 'Comment (optional)'} error={err}><textarea className="textarea" rows={3} autoFocus value={c} onChange={(e) => setC(e.target.value)} /></Field>
  </Modal>;
}
