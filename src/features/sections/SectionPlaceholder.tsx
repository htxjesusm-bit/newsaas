import { Link, useLocation } from 'react-router-dom';
import { sectionOf, SECTION_PAGES } from '@/core/navigation';
import { SECTIONS } from '@/core/sections';
import { Card } from '@/components/ui/Card';
import { PlaceholderTag } from '@/components/ui/Badge';

/** Roadmap page for sections that are not built yet. Replace by registering a real route in App.tsx. */
export function SectionPlaceholder() {
  const { pathname } = useLocation();
  const section = SECTIONS.find((s) => s.path === pathname);
  if (!section) return <PageNotFound />;

  return (
    <div className="stack">
      <header className="page-head">
        <p className="eyebrow">Section {section.number} of {SECTIONS.length}</p>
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

/** An address inside the app that has no page: says so, and offers the section's pages and the dashboard. */
export function PageNotFound() {
  const { pathname } = useLocation();
  const sec = sectionOf(pathname);
  const pages = sec ? SECTION_PAGES[sec.id] ?? [] : [];
  return (
    <div className="stack">
      <header className="page-head">
        <p className="eyebrow">Page not found</p>
        <h1>There is no page at this address</h1>
        <p className="lede"><code>{pathname}</code> does not exist{sec && sec.id !== 'dashboard' ? ` in ${sec.label}` : ''}. The link may be old or mistyped.</p>
      </header>
      {sec && sec.id !== 'dashboard' && (
        <Card title={`${sec.label} pages`}>
          <ul className="linkgrid">
            <li><Link className="linkcard" to={sec.path}><strong>{sec.label}</strong><span>{sec.summary}</span></Link></li>
            {pages.filter((p) => p.to !== sec.path).map((p) => <li key={p.to}><Link className="linkcard" to={p.to}><strong>{p.label}</strong>{p.hint && <span>{p.hint}</span>}</Link></li>)}
          </ul>
        </Card>
      )}
      <p><Link to="/" className="link">Go to the dashboard</Link></p>
    </div>
  );
}
