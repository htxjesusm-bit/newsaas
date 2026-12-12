import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useAssistantStatus } from '@/core/ai/assistant';

export function AiSetup() {
  const { status, error, setEnabled } = useAssistantStatus();
  const badge = !status ? <Badge tone="neutral">Checking…</Badge> : !status.configured ? <Badge tone="neutral">Not available</Badge> : status.enabled ? <Badge tone="success" dot>On</Badge> : <Badge tone="warning" dot>Off</Badge>;
  return (
    <div className="stack">
      <Card title="AI assistant" action={badge}>
        <p>The assistant answers questions about your company’s records (projects, field reports, crews, materials, quality and, for managers, job costs). It shows which records it used and cannot change anything.</p>
        <p className="sub">When it is on, each question and the records your role can see are sent to Anthropic (the AI provider) to produce the answer. Turn it off at any time.</p>
        {error && <p className="notice notice--warn" role="alert">{error}</p>}
        {status && !status.configured && <p className="notice">This server has no AI provider key configured, so the assistant cannot be turned on. (Site owner: set <code>ANTHROPIC_API_KEY</code> in the server environment.)</p>}
        {status?.configured && (status.canManage
          ? <Button variant={status.enabled ? 'secondary' : 'primary'} onClick={() => setEnabled(!status.enabled)}>{status.enabled ? 'Turn off for my company' : 'Turn on for my company'}</Button>
          : <p className="sub">Only owners and admins can change this setting.</p>)}
      </Card>
      <Card title="Rules the assistant follows">
        <ul>
          <li>Answers only from your records and cites them. If the records don’t say, it says so.</li>
          <li>Never confirms utility locations, excavation safety, certified test results or approvals that are not recorded. 811 locates and field verification are always required.</li>
          <li>Financial records are included only for owners, admins and project managers.</li>
          <li>Read-only: it cannot create, edit, approve or send anything.</li>
        </ul>
      </Card>
    </div>
  );
}
