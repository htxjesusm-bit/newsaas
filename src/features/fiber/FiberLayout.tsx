import { useState, type FormEvent } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { SAMPLE_NOTE } from './shared';

const TABS = [
  { to: '/fiber', label: 'Inventory', end: true }, { to: '/fiber/closures', label: 'Closures & nodes' }, { to: '/fiber/trace', label: 'Route tracing' },
  { to: '/fiber/capacity', label: 'Capacity' }, { to: '/fiber/testing', label: 'Testing' }, { to: '/fiber/docs', label: 'Documentation' }, { to: '/fiber/ai', label: 'AI tools' },
];

export function FiberLayout() {
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const detail = /^\/fiber\/(cables|closures)\/[^/]+/.test(useLocation().pathname);
  const submit = (e: FormEvent) => { e.preventDefault(); if (q.trim()) nav(`/fiber/search?q=${encodeURIComponent(q.trim())}`); };
  return (
    <div className="stack">
      {!detail && <header className="page-head">
        <p className="eyebrow">Section 4</p>
        <h1>Fiber Networks</h1>
        <p className="lede">Cables, strands, closures, splices and test records, with the verification status of every record.</p>
      </header>}
      <p className="notice" role="note"><strong>Sample data.</strong> {SAMPLE_NOTE}</p>
      <form className="fb-search" role="search" onSubmit={submit}>
        <Search size={16} aria-hidden />
        <input className="input" aria-label="Technical search" placeholder="Search cable IDs, strands (e.g. 144-01 #12), closures, cabinets, assignments" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn--primary btn--md" type="submit">Search</button>
      </form>
      <nav className="fb-tabs" aria-label="Fiber sections">
        {TABS.map((t) => <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `fb-tabs__link${isActive ? ' is-active' : ''}`}>{t.label}</NavLink>)}
      </nav>
      <Outlet />
    </div>
  );
}
