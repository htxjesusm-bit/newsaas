import { Card } from '@/components/ui/Card';
import { useSession } from '@/core/company/SessionProvider';
import { timeAgo } from '@/core/format';

export function AiActivity() {
  const { data } = useSession();
  return (
    <Card title="Activity history" subtitle="Who reviewed checks and changed automations. AI model requests would also be listed here; none have been made.">
      {data.ai.activity.length === 0 ? <p className="empty">No activity yet.</p> : (
        <ul className="list">{data.ai.activity.map((x) => <li key={x.id} className="list__item"><div className="list__grow"><span>{x.text}</span><span className="sub">{x.by} · {timeAgo(x.at)}</span></div></li>)}</ul>)}
    </Card>
  );
}
