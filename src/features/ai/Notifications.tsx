import { Link } from 'react-router-dom';
import { Card } from '@/components/ui/Card';
import { useFindings } from '@/core/ai/useFindings';
import { useSession } from '@/core/company/SessionProvider';
import { SevBadge } from './SmartChecks';

export function AiNotifications() {
  const { notified } = useFindings();
  const { data } = useSession();
  return (
    <Card title="Notification center" subtitle="Open checks that match your active automations. Review a check to clear it.">
      {data.ai.rules.every((r) => !r.enabled) && <p className="notice" role="note">All automations are off, so nothing is notified.</p>}
      {notified.length === 0 ? <p className="empty">You’re all caught up.</p> : (
        <ul className="list">{notified.map((f) => <li key={f.id} className="list__item"><SevBadge s={f.severity} /><div className="list__grow"><strong>{f.title}</strong><span className="sub">{f.detail}</span></div><Link className="link" to="/ai">Review</Link></li>)}</ul>)}
    </Card>
  );
}
