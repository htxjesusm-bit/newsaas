import { useState } from 'react';
import { useSession } from '@/core/company/SessionProvider';
import { timeAgo } from '@/core/format';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import type { TabProps } from '../shared';

export function ActivityTab({ project, plan }: TabProps) {
  const { updatePlan } = useSession();
  const [note, setNote] = useState('');
  const post = () => { if (!note.trim()) return; updatePlan(project.id, (p) => p, `Note: ${note.trim()}`); setNote(''); };
  return (
    <div className="stack">
      <Card title="Add a note">
        <textarea className="textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} aria-label="Project note" placeholder="Record a decision, call or update for the project history" />
        <div className="form__actions"><Button variant="primary" disabled={!note.trim()} onClick={post}>Post note</Button></div>
      </Card>
      <Card title="Activity" subtitle="Newest first. Entries made now are kept for this session only.">
        <ul className="list">
          {plan.activity.map((a) => <li key={a.id} className="list__item"><div className="list__grow"><strong>{a.text}</strong><span className="sub">{a.by}</span></div><span className="sub list__time">{timeAgo(a.at)}</span></li>)}
          {plan.activity.length === 0 && <li className="empty">No activity yet.</li>}
        </ul>
      </Card>
    </div>
  );
}
