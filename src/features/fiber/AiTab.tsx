import { Card } from '@/components/ui/Card';
import { PlaceholderTag } from '@/components/ui/Badge';

const TOOLS = [
  ['AI cable identification', 'Suggest a likely cable from a reel-tag photo or partial ID, for a person to confirm.'],
  ['AI fiber tracing assistant', 'Explain a recorded trace in plain language and point out missing splice records.'],
  ['Splice diagram generation', 'Draft a splice diagram from a splice sheet for a splicer to review.'],
  ['Color-code assistant', 'Answer color and tube questions using the cable’s own datasheet.'],
  ['Test-report analysis', 'Summarize uploaded OTDR and loss reports and flag items for a qualified reviewer.'],
];

export function AiTab() {
  return (
    <div className="stack">
      <p className="notice" role="note"><strong>Not connected.</strong> No AI service is connected to FiberOps. Nothing on this page produces AI output, and the manual tools in the other tabs do not depend on it.</p>
      <Card title="Planned AI-assisted fiber tools" subtitle="These will be built in Section 7 (AI Intelligence). Listed here so the data model is ready for them.">
        <ul className="list">{TOOLS.map(([t, d]) => <li key={t} className="list__item"><div className="list__grow"><strong>{t}</strong><span className="sub">{d}</span></div><PlaceholderTag>Not connected</PlaceholderTag></li>)}</ul>
      </Card>
      <Card title="Rules these tools will follow">
        <ul className="list--pad">
          <li>They read only recorded data in your company’s fiber records and cite the record they used.</li>
          <li>They never invent a connection, a strand assignment or a splice.</li>
          <li>They never certify a test result. Reports stay “Not reviewed” until a person reviews them.</li>
          <li>Every suggestion needs human confirmation before any record changes.</li>
        </ul>
        <p className="sub">Needs before it can work: an AI provider and API key, a secure backend to call it, and file storage for uploaded reports.</p>
      </Card>
    </div>
  );
}
