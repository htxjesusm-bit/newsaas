import { useCrumbTitle } from '@/layout/Crumbs';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FilePlus2, Map as MapIcon } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { useOpsActions } from '@/core/ops/actions';
import { woPct, WO_STATUS } from '@/core/ops/logic';
import type { WoStatus } from '@/core/ops/types';
import { formatDue, timeAgo } from '@/core/format';
import { Card } from '@/components/ui/Card';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { ProgressBar } from '@/components/ui/Badge';
import { crewName, mapTo, num, PriorityBadge, ProjectLink, ReportBadge, WoBadge } from './shared';

export function WorkOrderDetail() {
  const { id } = useParams();
  const { data: d, can } = useSession();
  const act = useOpsActions();
  const w = d.ops.workOrders.find((x) => x.id === id);
  useCrumbTitle(w ? `${w.code} ${w.title}` : undefined);
  const [qty, setQty] = useState(false); const [status, setStatus] = useState(false);
  if (!w) return <Card title="Work order not found"><p className="empty">This work order does not exist for this company. <Link className="link" to="/operations/work-orders">Back to work orders</Link></p></Card>;
  const reports = d.ops.reports.filter((r) => r.workOrderId === w.id);
  const issues = d.ops.issues.filter((i) => i.workOrderId === w.id);
  const logs = d.ops.logs.filter((l) => l.workOrderId === w.id);
  const manage = can('projects.manage');
  return (
    <div className="stack">
      <header className="page-head">
        <p className="eyebrow"><Link className="link" to="/operations/work-orders">Work orders</Link> / {w.code}</p>
        <h1>{w.title}</h1>
        <p className="lede"><WoBadge s={w.status} /> <PriorityBadge p={w.priority} /> · {w.workType} · <ProjectLink d={d} id={w.projectId} /></p>
      </header>
      <div className="toolbar">
        <ButtonLink to={mapTo(w.projectId, w.gisName)} icon={<MapIcon size={14} />}>Open on map</ButtonLink>
        {can('field.submit') && <ButtonLink to={`/operations/reports/new?wo=${w.id}`} icon={<FilePlus2 size={14} />}>Start daily report</ButtonLink>}
        {manage && <Button onClick={() => setQty(true)}>Update progress</Button>}
        {manage && <Button onClick={() => setStatus(true)}>Change status</Button>}
      </div>
      <div className="grid--main">
        <Card title="Instructions"><p>{w.instructions}</p>
          <dl className="facts"><div><dt>Location</dt><dd>{w.location}</dd></div><div><dt>Crew</dt><dd>{crewName(d, w.crewId)}</dd></div><div><dt>Foreman</dt><dd>{w.foreman}</dd></div><div><dt>Due</dt><dd>{formatDue(w.dueDate)}</dd></div><div><dt>Equipment</dt><dd>{w.equipment.join(', ') || 'None listed'}</dd></div><div><dt>Map feature</dt><dd>{w.gisName ?? 'None linked'}</dd></div></dl>
        </Card>
        <Card title="Progress" subtitle="Quantity entered by the foreman or a manager">
          <ProgressBar value={woPct(w)} label="Work order progress" />
          <p><strong>{w.completedQty.toLocaleString()}</strong> of {w.plannedQty.toLocaleString()} {w.unit} ({woPct(w)}%)</p>
        </Card>
      </div>
      <div className="grid--main">
        <Card title="Daily reports" subtitle={`${reports.length} linked`}>
          {reports.length === 0 ? <p className="empty">No reports yet.</p> : <ul className="list">{reports.map((r) => <li key={r.id} className="list__item"><Link className="link" to={`/operations/reports/${r.id}`}>{r.date}</Link><ReportBadge s={r.status} /></li>)}</ul>}
        </Card>
        <Card title="Issues and field records" subtitle={`${issues.length} issues, ${logs.length} records`}>
          {issues.length + logs.length === 0 ? <p className="empty">None linked.</p> : <ul className="list">
            {issues.map((i) => <li key={i.id} className="list__item list__item--stack"><span><strong>{i.kind}</strong> ({i.status})</span><span className="sub">{i.description}</span></li>)}
            {logs.map((l) => <li key={l.id} className="list__item list__item--stack"><span><strong>{l.kind}</strong>: {l.text}{l.value ? ` — ${l.value}` : ''}</span><span className="sub">{l.by} · {timeAgo(l.at)}</span></li>)}
          </ul>}
        </Card>
      </div>
      <Card title="History"><ul className="list">{w.history.map((h) => <li key={h.id} className="list__item list__item--stack"><span>{h.text}</span><span className="sub">{h.by} · {timeAgo(h.at)}</span></li>)}</ul></Card>
      {qty && <QtyModal onClose={() => setQty(false)} current={w.completedQty} unit={w.unit} planned={w.plannedQty} onSave={(n) => act.updateWorkOrder(w.id, { completedQty: n, status: n >= w.plannedQty ? 'completed' : w.status === 'scheduled' && n > 0 ? 'in_progress' : w.status }, `Completed quantity set to ${n.toLocaleString()} ${w.unit}.`)} />}
      {status && <StatusModal current={w.status} onClose={() => setStatus(false)} onSave={(s, n) => act.setWoStatus(w.id, s, n)} />}
    </div>
  );
}

function QtyModal({ current, unit, planned, onSave, onClose }: { current: number; unit: string; planned: number; onSave: (n: number) => void; onClose: () => void }) {
  const [v, setV] = useState(String(current)); const [err, setErr] = useState('');
  const save = () => { const n = num(v); if (v.trim() === '' || Number.isNaN(Number(v)) || Number(v) < 0) return setErr('Enter a number of zero or more.'); onSave(n); onClose(); };
  return <Modal title="Update progress" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
    <Field label={`Total completed (${unit})`} hint={`Planned: ${planned.toLocaleString()} ${unit}. Reaching the planned quantity marks the work order completed.`} error={err}><input className="input" autoFocus inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} /></Field>
  </Modal>;
}

function StatusModal({ current, onSave, onClose }: { current: WoStatus; onSave: (s: WoStatus, note: string) => void; onClose: () => void }) {
  const [s, setS] = useState<WoStatus>(current); const [note, setNote] = useState(''); const [err, setErr] = useState('');
  const save = () => { if (s === 'blocked' && !note.trim()) return setErr('Say what is blocking the work.'); onSave(s, note.trim()); onClose(); };
  return <Modal title="Change status" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
    <div className="form__grid form__grid--one">
      <Field label="Status"><select className="select" value={s} onChange={(e) => setS(e.target.value as WoStatus)}>{Object.entries(WO_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
      <Field label="Note" error={err} hint={s === 'blocked' ? 'Required when blocking' : undefined}><textarea className="textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </div>
  </Modal>;
}
