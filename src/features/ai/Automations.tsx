import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useAiActions } from '@/core/ai/actions';
import { CATEGORIES, type FindingCategory, type FindingSeverity } from '@/core/ai/types';
import { useSession } from '@/core/company/SessionProvider';

export function Automations() {
  const { data, can } = useSession();
  const a = useAiActions();
  const manage = can('company.settings');
  const [name, setName] = useState(''); const [cat, setCat] = useState<FindingCategory>('Schedule'); const [sev, setSev] = useState<FindingSeverity>('high'); const [err, setErr] = useState('');
  return (
    <div className="stack">
      <p className="notice" role="note">An automation sends an <strong>in-app notification</strong> when a smart check of the chosen category and priority appears. Email, text message and other actions are not connected, and automations never change your records.</p>
      <Card title="Your automations" flush>
        {data.ai.rules.length === 0 ? <p className="empty" style={{ padding: 16 }}>No automations. Create one below{manage && ', or restore the defaults'}.</p> : (
          <ul className="list list--pad">{data.ai.rules.map((r) => (
            <li key={r.id} className="list__item"><div className="list__grow"><strong>{r.name}</strong><span className="sub">When a <strong>{r.category}</strong> check at <strong>{r.minSeverity}</strong> priority or above appears, notify the team. Created by {r.createdBy}.</span></div>
              <Badge tone={r.enabled ? 'success' : 'neutral'}>{r.enabled ? 'On' : 'Off'}</Badge>
              {manage && <><Button size="sm" onClick={() => a.toggleRule(r.id)}>{r.enabled ? 'Turn off' : 'Turn on'}</Button><Button size="sm" variant="ghost" onClick={() => a.deleteRule(r.id)}>Delete</Button></>}</li>))}</ul>)}
        {manage && data.ai.rules.length === 0 && <div style={{ padding: 16 }}><Button onClick={a.restoreDefaults}>Restore defaults</Button></div>}
      </Card>
      {manage ? (
        <Card title="New automation">
          <form className="form" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return setErr('Give the automation a name.'); a.addRule({ name: name.trim(), category: cat, minSeverity: sev }); setName(''); setErr(''); }}>
            <div className="form__grid">
              <label className="field"><span className="field__label">Name</span><input value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!err} />{err && <span className="field__error">{err}</span>}</label>
              <label className="field"><span className="field__label">Category</span><select value={cat} onChange={(e) => setCat(e.target.value as FindingCategory)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="field"><span className="field__label">Minimum priority</span><select value={sev} onChange={(e) => setSev(e.target.value as FindingSeverity)}><option value="high">High only</option><option value="medium">Medium and above</option><option value="low">All</option></select></label>
            </div><div><Button type="submit" variant="primary">Create automation</Button></div>
          </form>
        </Card>) : <p className="sub">Only owners and administrators can change automations.</p>}
    </div>
  );
}
