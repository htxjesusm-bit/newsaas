import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, FilePlus2, MapPin, Map as MapIcon, Ruler, TriangleAlert, Wifi, WifiOff } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { useOpsActions } from '@/core/ops/actions';
import { woPct } from '@/core/ops/logic';
import { formatDue } from '@/core/format';
import { Card } from '@/components/ui/Card';
import { Badge, ProgressBar } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { AddRecord } from './FieldDocs';
import { NewIssue } from './Issues';
import { getPosition, mapTo, PriorityBadge, ReportBadge, WoBadge } from './shared';

export function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => { const u = () => setOn(true), d = () => setOn(false); addEventListener('online', u); addEventListener('offline', d); return () => { removeEventListener('online', u); removeEventListener('offline', d); }; }, []);
  return on;
}

export function OfflineNote() {
  const on = useOnline();
  return (
    <Card title="Connection and offline" action={<Badge tone={on ? 'success' : 'warning'} dot>{on ? 'Online' : 'Offline'}</Badge>}>
      <p className="sub">{on ? <Wifi size={14} aria-hidden /> : <WifiOff size={14} aria-hidden />} Offline field operation is <strong>not available yet</strong>. This demo keeps everything in memory for the current session, and there is no server to sync to. Report drafts are saved on this device only. Offline storage and automatic sync need a backend and are planned work.</p>
    </Card>
  );
}

export function FieldApp() {
  const { data: d, can } = useSession();
  const act = useOpsActions();
  const [crewId, setCrewId] = useState(d.crews[0]?.id ?? '');
  const [open, setOpen] = useState<string | null>(null);
  const [rec, setRec] = useState<null | { kind: 'photo' | 'measurement' | 'note'; project: string; wo: string }>(null); const [issue, setIssue] = useState<null | { project: string; wo: string }>(null); const [msg, setMsg] = useState('');
  const crew = d.crews.find((c) => c.id === crewId);
  const wos = d.ops.workOrders.filter((w) => w.crewId === crewId && w.status !== 'completed');
  const reports = d.ops.reports.filter((r) => r.crewId === crewId).slice(0, 3);
  const gps = async (projectId: string, woId: string, label: string) => {
    setMsg('Getting location…');
    try { const p = await getPosition(); act.addLog({ kind: 'gps', projectId, workOrderId: woId, text: `GPS location at ${label}`, gps: p }); setMsg(`Saved GPS ${p.lat}, ${p.lng} (±${p.accuracyM} m)`); } catch (e) { setMsg(e instanceof Error ? e.message : 'Location failed'); }
  };
  return (
    <div className="stack op-field">
      <Card title="Field worker" subtitle="Large controls for phones. In this demo you choose which crew you are viewing; real sign-in would do this automatically.">
        <label className="field"><span className="field__label">Viewing as crew</span><select className="select" value={crewId} onChange={(e) => setCrewId(e.target.value)}>{d.crews.map((c) => <option key={c.id} value={c.id}>{c.crew} · {c.lead}</option>)}</select></label>
        {crew && <p className="sub">{crew.headcount} people · {crew.task}</p>}
      </Card>
      {msg && <p className="notice" role="status">{msg}</p>}
      <h2 className="sub-heading">Today’s assignments</h2>
      {wos.length === 0 && <p className="empty">No open work orders for this crew.</p>}
      {wos.map((w) => (
        <Card key={w.id} title={<><strong>{w.code}</strong> {w.title}</>} subtitle={`${w.location} · due ${formatDue(w.dueDate)}`}>
          <div className="toolbar"><WoBadge s={w.status} /><PriorityBadge p={w.priority} /></div>
          <ProgressBar value={woPct(w)} label={`${w.code} progress`} /><span className="sub">{w.completedQty.toLocaleString()} / {w.plannedQty.toLocaleString()} {w.unit}</span>
          <Button className="op-big" onClick={() => setOpen(open === w.id ? null : w.id)}>{open === w.id ? 'Hide instructions' : 'View instructions'}</Button>
          {open === w.id && <div className="op-instr"><p>{w.instructions}</p><p className="sub">Equipment: {w.equipment.join(', ') || 'none listed'}</p>
            {w.status === 'blocked' && <p className="notice notice--warn">This work order is blocked. Do not start until your foreman confirms.</p>}</div>}
          <div className="op-actions">
            <ButtonLink className="op-big" to={mapTo(w.projectId, w.gisName)} icon={<MapIcon size={18} />}>Open map</ButtonLink>
            <Button className="op-big" icon={<Camera size={18} />} disabled={!can('field.submit')} onClick={() => setRec({ kind: 'photo', project: w.projectId, wo: w.id })}>Add photo</Button>
            <Button className="op-big" icon={<MapPin size={18} />} disabled={!can('field.submit')} onClick={() => gps(w.projectId, w.id, w.location)}>Record GPS</Button>
            <Button className="op-big" icon={<Ruler size={18} />} disabled={!can('field.submit')} onClick={() => setRec({ kind: 'measurement', project: w.projectId, wo: w.id })}>Measurement</Button>
            <Button className="op-big" icon={<TriangleAlert size={18} />} disabled={!can('field.submit')} onClick={() => setIssue({ project: w.projectId, wo: w.id })}>Report issue</Button>
            <ButtonLink className="op-big" variant="primary" to={`/operations/reports/new?wo=${w.id}`} icon={<FilePlus2 size={18} />}>Daily update</ButtonLink>
          </div>
        </Card>
      ))}
      {!can('field.submit') && <p className="notice">Your role is view-only, so field recording buttons are turned off.</p>}
      <Card title="Your crew’s recent reports">{reports.length === 0 ? <p className="empty">No reports yet.</p> : <ul className="list">{reports.map((r) => <li key={r.id} className="list__item"><Link className="link" to={`/operations/reports/${r.id}`}>{r.date}</Link><ReportBadge s={r.status} /></li>)}</ul>}</Card>
      <OfflineNote />
      {rec && <AddRecord presetKind={rec.kind} presetProject={rec.project} presetWo={rec.wo} onClose={() => setRec(null)} />}
      {issue && <NewIssue presetProject={issue.project} presetWo={issue.wo} onClose={() => setIssue(null)} />}
    </div>
  );
}
