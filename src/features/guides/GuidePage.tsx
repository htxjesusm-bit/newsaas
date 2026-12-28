import { Link } from 'react-router-dom';
import { CtaBand, FaqList, MarketingPage } from '@/features/site/Pages';
import { Pill } from '@/features/landing/LandingLayout';
import { DIG_811, DIG_811_SOURCE } from '@/config/dig811';
import { GUIDES, type Guide, type GuideTable } from './content';
import './guides.css';

function Table({ caption, head, rows }: GuideTable) {
  return (
    <div className="lp-compare-wrap guide__table" tabIndex={0} aria-label={`${caption}, scrolls sideways on small screens`}>
      <table className="lp-compare lp-compare--text">
        <caption className="lp-sr">{caption}</caption>
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r[0]}>{r.map((c, i) => (i ? <td key={i}>{c}</td> : <th key={i} scope="row">{c}</th>))}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** Every state's 811 center and rules, from src/config/dig811.ts. */
function StateRules() {
  return (
    <section aria-labelledby="states">
      <h2 id="states">811 notice time, mark life and tolerance zone by state</h2>
      <div className="lp-compare-wrap guide__table guide__states">
        <table className="lp-compare lp-compare--text">
          <caption className="lp-sr">811 rules by state</caption>
          <thead><tr><th scope="col">State</th><th scope="col">Tell 811 this long before</th><th scope="col">Marks count for</th><th scope="col">Tolerance zone</th><th scope="col">White marks required</th><th scope="col">811 center</th></tr></thead>
          <tbody>
            {Object.entries(DIG_811).map(([code, s]) => (
              <tr key={code} id={code.toLowerCase()}>
                <th scope="row">{s.state}</th><td data-label="Tell 811 this long before">{s.notice}</td><td data-label="Marks count for">{s.marks}</td><td data-label="Tolerance zone">{s.zone.replace(' on each side of the marks', ' each side')}</td><td data-label="White marks required">{s.premark ? 'Yes' : 'No'}</td>
                <td data-label="811 center">{s.centers.map((c) => <span key={c.name} className="guide__center"><a href={c.url} target="_blank" rel="noopener noreferrer">{c.name}</a>{c.area ? ` (${c.area})` : ''}: {c.phone}</span>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>Listed by the {DIG_811_SOURCE.name} on {DIG_811_SOURCE.read}. Confirm the current rule with your center.</p>
    </section>
  );
}

export function GuidePage({ guide }: { guide: Guide }) {
  const more = GUIDES.filter((g) => g.path !== guide.path);
  const updated = new Date(`${guide.updated}T12:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  return (
    <MarketingPage title={guide.title} description={guide.description} tab={guide.tab}>
      <article className="lp-page guide">
        <div className="lp-wrap guide__in">
          <Pill>Guide for contractors</Pill>
          <h1>{guide.title}</h1>
          <p className="guide__lede">{guide.lede}</p>
          <p className="guide__cta"><Link to="/pricing" className="lp-btn lp-btn--red">Get Ractify</Link><Link to="/features" className="lp-btn lp-btn--ghost">See what Ractify does</Link></p>
          {guide.path === '/call-811' && <StateRules />}
          {guide.sections.map((s) => (
            <section key={s.h}>
              <h2>{s.h}</h2>
              {s.p?.map((p) => <p key={p}>{p}</p>)}
              {s.table && <Table {...s.table} />}
              {s.steps && <ol>{s.steps.map((x) => <li key={x}>{x}</li>)}</ol>}
              {s.list && <ul>{s.list.map((x) => <li key={x}>{x}</li>)}</ul>}
            </section>
          ))}
          <section aria-labelledby="guide-faq"><h2 id="guide-faq">Common questions</h2><FaqList items={guide.faq} /></section>
          <section aria-labelledby="guide-more"><h2 id="guide-more">More guides</h2><ul className="guide__more">{more.map((g) => <li key={g.path}><Link to={g.path}>{g.label}</Link></li>)}</ul></section>
          <section aria-labelledby="guide-sources"><h2 id="guide-sources">Sources</h2><ul>{guide.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a></li>)}</ul>
            <p className="guide__updated">Updated {updated}. General information, not legal or engineering advice. Always call 811 before you dig.</p></section>
        </div>
      </article>
      <CtaBand />
    </MarketingPage>
  );
}
