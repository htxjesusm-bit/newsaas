import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';

export function AiSetup() {
  return (
    <div className="stack">
      <Card title="AI assistant" action={<Badge tone="neutral">Not connected</Badge>}>
        <p>No AI model or service is connected to this app, so there is no assistant, no AI-written reports and no AI estimates. Nothing on this page sends your data anywhere.</p>
        <textarea disabled aria-label="Ask the assistant (unavailable)" placeholder="Assistant unavailable until an AI provider is connected" rows={3} style={{ width: '100%' }} />
      </Card>
      <Card title="What is needed before it can be turned on">
        <ol>
          <li>The company owner chooses an AI provider and signs its terms (for example OpenAI, Anthropic or Google). This is a paid service.</li>
          <li>The provider API key is stored as a server-side environment variable in Vercel, never in browser code.</li>
          <li>A server endpoint (<code>/api/ai</code>) is built that checks sign-in, company membership and the subscription before sending anything to the provider. It does not exist yet.</li>
          <li>The owner approves what company data may be sent to the provider, and a privacy policy covers it.</li>
          <li>Every AI answer is shown as a draft with the records it used, and a person must approve it before it changes anything or is sent to anyone.</li>
        </ol>
      </Card>
      <Card title="Rules that will apply">
        <ul><li>AI output is a suggestion. It never replaces inspections, engineering judgment, utility locates or official approvals.</li><li>It will not state that work is compliant, certified or safe.</li><li>Answers must cite the company records they came from.</li></ul>
      </Card>
    </div>
  );
}
