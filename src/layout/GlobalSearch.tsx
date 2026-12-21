import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Search } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ACCOUNT_PAGES } from '@/core/navigation';
import { useNavSections } from './GlobalNav';

interface Result { id: string; group: string; label: string; hint?: string; icon: LucideIcon; to: string }

/** Command-palette style search over sections and the active company's records only. */
export function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const sections = useNavSections();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const all = useMemo<Result[]>(() => [
    ...sections.map(({ s }) => ({ id: `s-${s.id}`, group: 'Sections', label: s.label, hint: s.summary, icon: s.icon, to: s.path })),
    // Every page of every section, so "work orders" or "requests" goes straight there.
    ...sections.flatMap(({ s, pages }) => pages.filter((p) => p.to !== s.path).map((p) => ({ id: `p-${p.to}`, group: 'Pages', label: `${s.label}: ${p.label}`, hint: p.hint, icon: s.icon, to: p.to }))),
    ...ACCOUNT_PAGES.map((p) => ({ id: `p-${p.to}`, group: 'Pages', label: p.label, hint: p.hint, icon: FileText, to: p.to })),
  ], [sections]);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return all.filter((r) => r.group === 'Sections');
    return all.filter((r) => `${r.label} ${r.hint ?? ''} ${r.group}`.toLowerCase().includes(term)).slice(0, 30);
  }, [all, q]);

  useEffect(() => { if (open) { setQ(''); setIndex(0); setTimeout(() => inputRef.current?.focus(), 0); } }, [open]);
  useEffect(() => setIndex(0), [q]);

  if (!open) return null;

  const go = (r: Result) => { onClose(); navigate(r.to); };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter' && results[index]) go(results[index]);
  };

  let lastGroup = '';
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="search" role="dialog" aria-modal aria-label="Search" onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKey}>
        <div className="search__input">
          <Search size={18} aria-hidden />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pages, projects, cables, work orders, people…" aria-label="Search" />
          <kbd>Esc</kbd>
        </div>
        <ul className="search__list" role="listbox">
          {results.length === 0 && <li className="search__empty">No results in {`“${q}”`}.</li>}
          {results.map((r, i) => {
            const header = r.group !== lastGroup ? (lastGroup = r.group) : null;
            return (
              <li key={r.id} role="presentation">
                {header && <p className="search__group">{header}</p>}
                <button role="option" aria-selected={i === index} className={`search__item${i === index ? ' is-active' : ''}`} onMouseEnter={() => setIndex(i)} onClick={() => go(r)}>
                  <r.icon size={16} aria-hidden />
                  <span className="search__label">{r.label}</span>
                  {r.hint && <span className="search__hint">{r.hint}</span>}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="search__keys" aria-hidden><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span><span><kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>K</kbd> search from anywhere</span></p>
      </div>
    </div>
  );
}
