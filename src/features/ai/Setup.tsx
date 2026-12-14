import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useEffect, useState } from 'react';
import { useAssistantStatus } from '@/core/ai/assistant';
import { researchUsage, testConnection, type ConnectionTest, type ResearchUsage } from '@/core/ai/research';
import { useSession } from '@/core/company/SessionProvider';

/** Owner/admin: test the OpenAI connection (key, model, a tiny request) and see research usage. */
function ResearchAdmin() {
  const { company } = useSession();
  const [test, setTest] = useState<ConnectionTest | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [usage, setUsage] = useState<ResearchUsage | null | undefined>(undefined);
  useEffect(() => { researchUsage(company.id).then((r) => setUsage(r.usage)).catch(() => setUsage(null)); }, [company.id]);
  const run = async () => { setBusy(true); setErr(null); try { setTest(await testConnection(company.id)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  return (
    <Card title="Research agent: connection and usage" action={test ? <Badge tone={test.ok ? 'success' : 'danger'} dot>{test.ok ? 'Working' : 'Problem'}</Badge> : undefined}>
      <p className="sub">Checks that the server's OpenAI key is accepted, that the account can use the configured model, and that a small request succeeds (billing). The key itself never leaves the server.</p>
      <div><Button variant="secondary" onClick={run} disabled={busy}>{busy ? 'Testing…' : 'Test OpenAI connection'}</Button></div>
      {err && <p className="notice notice--warn" role="alert">{err}</p>}
      {test && (
        <ul className="rsx-checks" aria-label="Connection test">
          {test.steps.map((st) => <li key={st.step} className={st.ok ? 'is-ok' : 'is-bad'}><strong>{st.step}:</strong> {st.detail}</li>)}
          {!test.steps.find((x) => x.step === 'Model')?.ok && test.models.length > 0 && <li className="sub">Models on this account: {test.models.slice(0, 30).join(', ')}{test.models.length > 30 ? '…' : ''}</li>}
        </ul>
      )}
      <p className="sub">{usage === undefined ? 'Loading usage…' : usage === null ? 'Usage tracking is not set up yet (database table ai_research_log).'
        : `Last 30 days: ${usage.questions30d} research question${usage.questions30d === 1 ? '' : 's'} (${usage.failed30d} failed), ${(usage.inputTokens30d / 1000).toFixed(0)}k input and ${(usage.outputTokens30d / 1000).toFixed(0)}k output tokens. Last 24 hours: ${usage.questions24h} of ${usage.dailyLimit} allowed per day.`}</p>
    </Card>
  );
}

export function AiSetup() {
  const { status, error, setEnabled } = useAssistantStatus();
  // One company switch covers the assistant (Anthropic) and the research agent (OpenAI); either key makes it available.
  const anyAi = !!status && (status.configured || !!status.research?.configured);
  const badge = !status ? <Badge tone="neutral">Checking…</Badge> : !anyAi ? <Badge tone="neutral">Not available</Badge> : status.enabled ? <Badge tone="success" dot>On</Badge> : <Badge tone="warning" dot>Off</Badge>;
  return (
    <div className="stack">
      <Card title="AI assistant and research agent" action={badge}>
        <p>The <strong>assistant</strong> answers questions about your company’s records (projects, field reports, crews, materials, quality and, for managers, job costs). The <strong>research agent</strong> (Research, in the top bar and on the map) searches underground and aerial infrastructure (fiber, telecom, water, sewer, storm, gas, electric) in your records, connected GIS sources, public GIS data and the web. Both show their sources and cannot change anything.</p>
        <p className="sub">When AI is on, each assistant question and the records your role can see are sent to Anthropic; each research question, the map area it is about, and the matching records your role can see are sent to OpenAI (not stored by OpenAI for training). Turn it off at any time.</p>
        {status && <p className="sub">Assistant: {status.configured ? 'available' : 'not available on this server'} · Research agent: {status.research?.configured ? 'available' : 'not available on this server'}</p>}
        {error && <p className="notice notice--warn" role="alert">{error}</p>}
        {status && !anyAi && <p className="notice">This server has no AI provider key configured, so AI cannot be turned on. (Site owner: set <code>ANTHROPIC_API_KEY</code> for the assistant and/or <code>OPENAI_API_KEY</code> for the research agent in the server environment.)</p>}
        {anyAi && status && (status.canManage
          ? <Button variant={status.enabled ? 'secondary' : 'primary'} onClick={() => setEnabled(!status.enabled)}>{status.enabled ? 'Turn off for my company' : 'Turn on for my company'}</Button>
          : <p className="sub">Only owners and admins can change this setting.</p>)}
      </Card>
      {status?.canManage && status.research?.configured && <ResearchAdmin />}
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
