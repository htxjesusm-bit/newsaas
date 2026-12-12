import { Link, Navigate, useLocation } from 'react-router-dom';
import { SECTIONS } from '@/core/sections';
import { Card } from '@/components/ui/Card';
import { PlaceholderTag } from '@/components/ui/Badge';

/** Roadmap page for sections that are not built yet. Replace by registering a real route in App.tsx. */
export function SectionPlaceholder() {
  const { pathname } = useLocation();
  const section = SECTIONS.find((s) => s.path === pathname);
  if (!section) return <Navigate to="/" replace />;

  return (
    <div className="stack">
      <header className="page-head">
        <p className="eyebrow">Section {section.number} of 9</p>
        <h1><section.icon size={26} aria-hidden /> {section.title}</h1>
        <p className="lede">{section.summary}</p>
        <PlaceholderTag>Not built yet</PlaceholderTag>
      </header>

      <Card title="Planned capabilities" subtitle="A roadmap preview. Nothing on this list is functional yet.">
        <ul className="roadmap">
          {section.planned.map((f) => (
            <li key={f.title}><strong>{f.title}</strong><span>{f.description}</span></li>
          ))}
        </ul>
      </Card>

      <p><Link to="/" className="link">← Back to dashboard</Link></p>
    </div>
  );
}
