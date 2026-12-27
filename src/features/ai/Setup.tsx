import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useEffect, useState } from 'react';
import { useAssistantStatus } from '@/core/ai/assistant';
import { researchUsage, testConnection, type ConnectionTest, type ResearchUsage } from '@/core/ai/research';
import { useSession } from '@/core/company/SessionProvider';
import { usePlatformAdmin } from '@/features/mapping/usePlatformAdmin';

/** Ractify administrators only (the server checks): test the OpenAI connection and see research usage. */
function ResearchAdmin() {
  const { company } = useSession();
  const [test, setTest] = useState<ConnectionTest | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [usage, setUsage] = useState<ResearchUsage | null | undefined>(undefined);
  useEffect(() => { researchUsage(company.id).then((r) => setUsage(r.usage)).catch(() => setUsage(null)); }, [company.id]);
  const run = async () => { setBusy(true); setErr(null); try { setTest(await testConnection(company.id)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  return (
    <Card title="OpenAI connection (only you see this)" action={test ? <Badge tone={test.ok ? 'success' : 'danger'} dot>{test.ok ? 'Working' : 'Problem'}</Badge> : undefined}>
      <p className="sub">Checks that the server's OpenAI key is accepted, that the account can use the configured model, and that a small request succeeds (billing). The key itself never leaves the server.</p>
      <div><Button loading={busy} variant="secondary" onClick={run} disabled={busy}>Test OpenAI connection</Button></div>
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
  const operator = usePlatformAdmin();
  const badge = !status ? <Badge tone="neutral">Checking…</Badge> : !status.configured ? <Badge tone="neutral">Temporarily unavailable</Badge> : status.enabled ? <Badge tone="success" dot>On</Badge> : <Badge tone="warning" dot>Off</Badge>;
  return (
    <div className="stack">
      <Card title="Ractify AI for your company" action={badge}>
        <p>Ractify AI is on from the day your plan starts. There is nothing to set up. It answers questions about the map and your company’s records, reads drawings, and researches water, sewer, storm, gas, electric and telecom anywhere in the US. It shows its sources and cannot change your data.</p>
        <p className="sub">A question, and the records your role can see that are needed to answer it, are sent to our AI provider, OpenAI. OpenAI does not use them to train its models.</p>
        {error && <p className="notice notice--warn" role="alert">{error}</p>}
        {status && !status.configured && <p className="notice">Ractify AI is temporarily unavailable. Please try again soon.</p>}
        {status && (status.canManage
          ? <Button variant={status.enabled ? 'secondary' : 'primary'} onClick={() => setEnabled(!status.enabled)}>{status.enabled ? 'Turn off for my company' : 'Turn on for my company'}</Button>
          : <p className="sub">Only owners and admins can turn it off.</p>)}
      </Card>
      {operator && <ResearchAdmin />}
      <Card title="Rules the assistant follows">
        <ul>
          <li>Answers only from your records and cites them. If the records don’t say, it says so.</li>
          <li>Never confirms utility locations, excavation safety, certified test results or approvals that are not recorded. 811 locates and field verification are always required.</li>
          <li>Read-only: it cannot create, edit, approve or send anything.</li>
        </ul>
      </Card>
    </div>
  );
}
