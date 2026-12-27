import { Fragment, type ReactNode } from 'react';

export interface Cite { label: string; title: string; onClick: () => void }

/**
 * An AI answer: headings, paragraphs, bullets, numbered steps, bold and links, with citations as small buttons.
 * `cite` resolves an id in square brackets; one that is not a result of this answer is marked, never hidden.
 */
export function AnswerText({ text, cite }: { text: string; cite: (id: string) => Cite | undefined }) {
  const inline = (s: string, k: string): ReactNode[] => s.split(/(\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)|\[(?:r\d+|[a-zA-Z.]+:[^\]\s]+)(?:\s*,\s*r\d+)*\]|\*\*[^*]+\*\*)/g).map((part, i) => {
    const key = `${k}-${i}`;
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={key}>{part.slice(2, -2)}</strong>;
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
    if (link) return <a key={key} className="link" href={link[2]} target="_blank" rel="noreferrer noopener">{link[1]}</a>;
    if (/^\[(?:r\d+|[a-zA-Z.]+:)/.test(part)) return <Fragment key={key}>{part.slice(1, -1).split(/\s*,\s*(?=r\d)/).map((id) => {
      const c = cite(id);
      return c ? <button key={id} type="button" className="rsx-cite" onClick={c.onClick} aria-label={`Show result ${c.label}`} title={c.title}>{c.label}</button>
        : <span key={id} className="rsx-cite is-missing" title="Not a result of this answer">?</span>;
    })}</Fragment>;
    return <Fragment key={key}>{part}</Fragment>;
  });
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const n = blocks.length, items = list.items.map((l, i) => <li key={i}>{inline(l, `l${n}-${i}`)}</li>);
    blocks.push(list.ordered ? <ol key={`o${n}`}>{items}</ol> : <ul key={`u${n}`}>{items}</ul>);
    list = null;
  };
  for (const line of text.split('\n')) {
    const t = line.trim(), item = /^(?:([-*•])|\d{1,2}[.)])\s+(.*)$/.exec(t);
    if (item) { const ordered = !item[1]; if (list && list.ordered !== ordered) flush(); (list ??= { ordered, items: [] }).items.push(item[2]); continue; }
    if (!t) continue; // a blank line between bullets does not end the list
    flush();
    const head = /^#{1,4}\s+(.*)$/.exec(t) ?? /^\*\*([^*]+?):?\*\*:?$/.exec(t);
    if (head) blocks.push(<h4 key={`h${blocks.length}`}>{head[1].replace(/\*\*/g, '')}</h4>);
    else blocks.push(<p key={`p${blocks.length}`}>{inline(t, `p${blocks.length}`)}</p>);
  }
  flush();
  return <div className="rsx-answer">{blocks}</div>;
}
