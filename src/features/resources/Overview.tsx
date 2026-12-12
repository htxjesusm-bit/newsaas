import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { useSession } from '@/core/company/SessionProvider';
import { certIssues, crewMembers, employeeName, equipmentAlerts, findConflicts, lowStock, expiry, pendingQty } from '@/core/resources/logic';
import { formatDate } from '@/core/format';

export function ResOverview() {
  const { data } = useSession();
  const r = data.resources;
  const conflicts = findConflicts(r);
  const certs = r.employees.flatMap((e) => certIssues(e).map((c) => ({ e, c })));
  const eq = equipmentAlerts(r.equipment);
  const vehicles = r.vehicles.filter((v) => v.status === 'maintenance' || (v.nextServiceDue && new Date(v.nextServiceDue) < new Date(Date.now() + 14 * 864e5)));
  const low = r.materials.filter(lowStock);
  const toApprove = r.requests.filter((q) => q.status === 'requested');
  const active = r.employees.filter((e) => e.status === 'active').length;

  return (
    <div className="stack">
      <div className="fb-stats">
        <Stat label="Active employees" value={`${active} / ${r.employees.length}`} to="/resources/people" />
        <Stat label="Crews" value={r.crews.length} to="/resources/crews" />
        <Stat label="Equipment available" value={`${r.equipment.filter((e) => e.status === 'available').length} / ${r.equipment.length}`} to="/resources/equipment" />
        <Stat label="Schedule conflicts" value={conflicts.length} to="/resources/schedule" tone={conflicts.length ? 'danger' : undefined} />
        <Stat label="Low-stock materials" value={low.length} to="/resources/materials" tone={low.length ? 'warning' : undefined} />
        <Stat label="Requests to approve" value={toApprove.length} to="/resources/requests" />
      </div>
      <div className="grid--main">
        <Card title="Needs attention" subtitle="Derived only from the records in this workspace.">
          <ul className="list">
            {conflicts.map((c, i) => <Item key={`c${i}`} tone="danger" label={c.kind} text={c.text} to="/resources/schedule" />)}
            {certs.map(({ e, c }) => <Item key={c.id} tone={expiry(c.expires) === 'expired' ? 'danger' : 'warning'} label={expiry(c.expires) === 'expired' ? 'Certification expired' : 'Certification expiring'} text={`${e.name}: ${c.name} (${formatDate(c.expires)})`} to="/resources/people" />)}
            {eq.map((e) => <Item key={e.id} tone="warning" label={e.status === 'out_of_service' ? 'Equipment out of service' : 'Service due'} text={`${e.code} ${e.name}`} to="/resources/equipment" />)}
            {vehicles.map((v) => <Item key={v.id} tone="warning" label="Vehicle service" text={`${v.unit} ${v.description}`} to="/resources/fleet" />)}
            {low.map((m) => <Item key={m.id} tone="warning" label="Reorder needed" text={`${m.name}: ${m.onHand.toLocaleString()} ${m.unit} on hand (reorder at ${m.reorderPoint.toLocaleString()}); ${pendingQty(r, m.id).toLocaleString()} ${m.unit} requested`} to="/resources/materials" />)}
            {toApprove.map((q) => <Item key={q.id} tone="info" label="Request awaiting approval" text={`${q.qty.toLocaleString()} ${r.materials.find((m) => m.id === q.materialId)?.name ?? ''} from ${q.requestedBy}`} to="/resources/requests" />)}
          </ul>
          {!conflicts.length && !certs.length && !eq.length && !vehicles.length && !low.length && !toApprove.length && <p className="empty">Nothing needs attention.</p>}
        </Card>
        <Card title="Crews today" subtitle="Size and foreman">
          {r.crews.length === 0 ? <p className="empty">No crews yet. Create one under Crews.</p> : (
            <ul className="list">{r.crews.map((c) => (
              <li key={c.id} className="list__item"><div><strong>{c.name}</strong><div className="sub">Foreman: {employeeName(r, c.foremanId)} · {crewMembers(r, c).length} people</div></div></li>))}</ul>)}
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value, to, tone }: { label: string; value: string | number; to: string; tone?: 'danger' | 'warning' }) {
  return <div><strong className={tone ? `text-${tone}` : undefined}>{value}</strong><span><Link to={to} className="link">{label}</Link></span></div>;
}
function Item({ tone, label, text, to }: { tone: 'danger' | 'warning' | 'info'; label: string; text: string; to: string }) {
  return <li className="list__item"><AlertTriangle size={16} aria-hidden /><div><Badge tone={tone}>{label}</Badge> <Link to={to} className="link">{text}</Link></div></li>;
}
