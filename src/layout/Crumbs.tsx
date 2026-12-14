import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { crumbsFor } from '@/core/navigation';
import { headingCase } from '@/core/text/case';

/** Detail pages name their record (a project, a cable) for the breadcrumb trail. */
const TitleCtx = createContext<{ title: string; setTitle: (t: string) => void }>({ title: '', setTitle: () => {} });

export function CrumbProvider({ children }: { children: ReactNode }) {
  // Cleared by the detail page itself when it unmounts (a reset here would run after the page set its title).
  const [title, setTitle] = useState('');
  return <TitleCtx.Provider value={{ title, setTitle }}>{children}</TitleCtx.Provider>;
}

/** Names the record this page shows, in the breadcrumb trail. */
export function useCrumbTitle(title: string | undefined) {
  const { setTitle } = useContext(TitleCtx);
  useEffect(() => { setTitle(title ?? ''); return () => setTitle(''); }, [title, setTitle]);
}

/** Dashboard › Section › Page › Record. Not shown on the dashboard itself or on the full-screen map. */
export function Breadcrumbs() {
  const { pathname } = useLocation();
  const { title } = useContext(TitleCtx);
  const crumbs = crumbsFor(pathname, title);
  if (crumbs.length < 2) return null;
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      <ol>
        {crumbs.map((c, i) => (
          <li key={`${i}-${c.label}`}>
            {i > 0 && <ChevronRight size={13} aria-hidden className="crumbs__sep" />}
            {c.to ? <Link to={c.to}>{headingCase(c.label)}</Link> : <span aria-current="page">{i === crumbs.length - 1 && title ? c.label : headingCase(c.label)}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
