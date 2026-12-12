import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '@/core/company/SessionProvider';
import { useOpsActions } from '@/core/ops/actions';
import { sumProduction, woPct } from '@/core/ops/logic';
import { addDays, formatNumber, timeAgo, todayIso } from '@/core/format';
import { Card } from '@/components/ui/Card';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ProgressBar } from '@/components/ui/Badge';
import { Field } from '@/components/ui/Field';
import { crewName, ReportBadge, WoBadge } from './shared';

export function Foreman() {
  const { data: d, can } = useSession();
  const act = useOpsActions();
  const [crewId, setCrewId] = useState(d.crews[0]?.id ?? '');
  const [note, setNote] = useState(''); const [wo, setWo] = useState(''); const [sent, setSent] = useState(false);
  const crew = d.crews.find((c) => c.id === crewId);
  const wos = d.ops.workOrders.filter((w) => w.crewId === crewId);
  const reports = d.ops.reports.filter((r) => r.crewId === crewId).sort((a, b) => b.date.localeCompare(a.date));
  const week = sumProduction(reports.filter((r) => r.date >= addDays(todayIso(), -7) && r.status !== 'draft' && r.status !== 'returned'));
  const issues = d.ops.issues.filter((i) => d.ops.workOrders.some((w) => w.id === i.workOrderId && w.crewId === crewId) && i.status !== 'resolved');
  const notes = d.ops.logs.filter((l) => l.forPm);
  const send = () => { if (!note.trim()) return; const w = d.ops.workOrders.find((x) => x.id === wo); act.addLog({ kind: 'note', text: note.trim(), projectId: w?.projectId ?? crew?.projectId, workOrderId: w?.id, forPm: true }); setNote(''); setSent(true); };
  const missing = crew && wos.some((w) => w.status === 'in_progress') && !reports.some((r) => r.date === todayIso());
  return (
    <div className="stack">
      <Card title="Foreman workspace" subtitle="Manage a crew’s work, review its reports and raise problems. Choose a crew to view (demo selector; real sign-in would choose it for you).">
        <label className="field"><span className="field__label">Crew</span><select className="select" value={crewId} onChange={(e) => { setCrewId(e.target.value); setSent(false); }}>{d.crews.map((c) => <option key={c.id} value={c.id}>{c.crew} · {c.lead}</option>)}</select></label>
        {crew && <dl className="facts"><div><dt>Foreman</dt><dd>{crew.lead}</dd></div><div><dt>Headcount</dt><dd>{crew.headcount}</dd></div><div><dt>Status</dt><dd>{crew.state}</dd></div><div><dt>Current task</dt><dd>{crew.task}</dd></div></dl>}
        {missing && <p className="notice notice--warn" role="alert">No daily report has been started today for this crew. <Link className="link" to={`/operations/reports/new?crew=${crewId}`}>Start today’s report</Link></p>}
      </Card>
      <div className="fb-stats">
        <div><strong>{formatNumber(week.boreFt + week.trenchFt)}</strong><span>Bore + trench ft, last 7 days</span></div>
        <div><strong>{formatNumber(week.cableFt)}</strong><span>Cable ft, last 7 days</span></div>
        <div><strong>{formatNumber(week.laborHours)}</strong><span>Labor hours, last 7 days</span></div>
        <div><strong>{issues.length}</strong><span>Open issues on this crew’s work</span></div>
      </div>
      <Card title="Work orders" subtitle={`${wos.length} for ${crewName(d, crewId)}`}>
        {wos.length === 0 ? <p className="empty">No work orders assigned.</p> : <div className="table-wrap"><table className="table"><thead><tr><th>Work order</th><th>Status</th><th>Progress</th><th>Actions</th></tr></thead><tbody>
          {wos.map((w) => <tr key={w.id}><td><Link className="link" to={`/operations/work-orders/${w.id}`}><strong>{w.code}</strong> {w.title}</Link></td><td><WoBadge s={w.status} /></td><td style={{ minWidth: 120 }}><ProgressBar value={woPct(w)} label={`${w.code} progress`} /></td>
            <td>{can('projects.manage') && w.status === 'scheduled' && <Button size="sm" onClick={() => act.setWoStatus(w.id, 'in_progress', 'Started by foreman.')}>Start</Button>}
              {can('projects.manage') && w.status === 'in_progress' && <ButtonLink size="sm" to={`/operations/work-orders/${w.id}`}>Update / block</ButtonLink>}</td></tr>)}
        </tbody></table></div>}
      </Card>
      <div className="grid--main">
        <Card title="Crew reports" action={<ButtonLink size="sm" to={`/operations/reports/new?crew=${crewId}`}>New report</ButtonLink>}>
          {reports.length === 0 ? <p className="empty">No reports.</p> : <ul className="list">{reports.map((r) => <li key={r.id} className="list__item"><Link className="link" to={`/operations/reports/${r.id}`}>{r.date}</Link><ReportBadge s={r.status} /></li>)}</ul>}
        </Card>
        <Card title="Message the project manager" subtitle="Saved as a note on the project that managers can see in Field Operations. It does not send email or text messages.">
          <div className="form__grid form__grid--one">
            <Field label="Related work order"><select className="select" value={wo} onChange={(e) => setWo(e.target.value)}><option value="">None</option>{wos.map((w) => <option key={w.id} value={w.id}>{w.code} {w.title}</option>)}</select></Field>
            <Field label="Message"><textarea className="textarea" rows={3} value={note} onChange={(e) => { setNote(e.target.value); setSent(false); }} /></Field>
            <div><Button variant="primary" disabled={!note.trim() || !can('field.submit')} onClick={send}>Save note for PM</Button> {sent && <span className="sub" role="status">Saved.</span>}</div>
          </div>
          {notes.length > 0 && <ul className="list">{notes.slice(0, 3).map((n) => <li key={n.id} className="list__item list__item--stack"><span>{n.text}</span><span className="sub">{n.by} · {timeAgo(n.at)}</span></li>)}</ul>}
        </Card>
      </div>
    </div>
  );
}
