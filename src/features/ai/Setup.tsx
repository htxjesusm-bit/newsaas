import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useAssistantStatus } from '@/core/ai/assistant';

export function AiSetup() {
  const { status, error, setEnabled } = useAssistantStatus();
  // One company switch covers the assistant (Anthropic) and the research agent (OpenAI); either key makes it available.
  const anyAi = !!status && (status.configured || !!status.research?.configured);
  const badge = !status ? <Badge tone="neutral">Checking…</Badge> : !anyAi ? <Badge tone="neutral">Not available</Badge> : status.enabled ? <Badge tone="success" dot>On</Badge> : <Badge tone="warning" dot>Off</Badge>;
  return (
    <div className="stack">
      <Card title="AI assistant and research agent" action={badge}>
        <p>The <strong>assistant</strong> answers questions about your company’s records (projects, field reports, crews, materials, quality and, for managers, job costs). The <strong>research agent</strong> (Research, in the top bar and on the map) researches utility records, data sources, public projects and bid opportunities, using your records and public sources. Both show their sources and cannot change anything.</p>
        <p className="sub">When AI is on, each assistant question and the records your role can see are sent to Anthropic; each research question, the map area it is about, and the matching records your role can see are sent to OpenAI (not stored by OpenAI for training). Turn it off at any time.</p>
        {status && <p className="sub">Assistant: {status.configured ? 'available' : 'not available on this server'} · Research agent: {status.research?.configured ? 'available' : 'not available on this server'}{status.research?.configured ? ` · SAM.gov federal bids: ${status.research.sam ? 'connected' : 'not connected'}` : ''}</p>}
        {error && <p className="notice notice--warn" role="alert">{error}</p>}
        {status && !anyAi && <p className="notice">This server has no AI provider key configured, so AI cannot be turned on. (Site owner: set <code>ANTHROPIC_API_KEY</code> for the assistant and/or <code>OPENAI_API_KEY</code> for the research agent in the server environment.)</p>}
        {anyAi && status && (status.canManage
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
