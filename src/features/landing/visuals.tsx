import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FileText, FolderKanban, Map as MapIcon, Sparkles, Users } from 'lucide-react';

const RED = '#E3262B', BLUE = '#2B6FD6', GREEN = '#2FB35A';

/** Animated network lines behind the hero: red wavy trunk, green dashed riser, blue dashed base line, light rays. */
export function HeroNetwork() {
  return (
    <svg className="lp-net" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden focusable="false">
      <defs>
        <filter id="lp-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        <filter id="lp-glow-lg" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="10" /></filter>
        <linearGradient id="lp-ray" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stopColor="#fff" stopOpacity=".22" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      {/* light rays from the right */}
      {[120, 210, 300, 390, 480, 600].map((y, i) => <line key={y} x1="1440" y1="320" x2={-100 + i * 40} y2={y + i * 70} stroke="url(#lp-ray)" strokeWidth="1" opacity=".5" />)}
      {/* blue dashed base line */}
      <path d="M-20 868 C 380 820 880 890 1460 800" fill="none" stroke={BLUE} strokeWidth="2.5" strokeDasharray="10 14" className="lp-flow lp-flow--slow" opacity=".85" />
      <circle cx="1140" cy="836" r="14" fill={BLUE} opacity=".45" filter="url(#lp-glow-lg)" className="lp-pulse" />
      <circle cx="1140" cy="836" r="5.5" fill="#cfe0ff" />
      {/* green dashed diagonal */}
      <path d="M-20 828 L 1460 252" fill="none" stroke={GREEN} strokeWidth="2.5" strokeDasharray="12 12" className="lp-flow" opacity=".85" />
      <circle cx="1010" cy="436" r="14" fill={GREEN} opacity=".5" filter="url(#lp-glow-lg)" className="lp-pulse" />
      <circle cx="1010" cy="436" r="5.5" fill="#d3ffe2" />
      {/* red trunk */}
      <path d="M-30 540 C 220 430 420 650 720 540 S 1180 380 1470 470" fill="none" stroke={RED} strokeWidth="9" opacity=".35" filter="url(#lp-glow-lg)" />
      <path d="M-30 540 C 220 430 420 650 720 540 S 1180 380 1470 470" fill="none" stroke={RED} strokeWidth="4.5" strokeLinecap="round" />
      {[[250, 505], [720, 540], [1180, 430]].map(([x, y]) => (
        <g key={x}>
          <circle cx={x} cy={y} r="16" fill="#fff" opacity=".35" filter="url(#lp-glow-lg)" className="lp-pulse" />
          <circle cx={x} cy={y} r="6" fill="#fff" />
        </g>
      ))}
    </svg>
  );
}

/** Product mockup: sidebar, layered map with conflict markers, and the design-screening panel. */
export function ProductMockup() {
  return (
    <div className="lp-mock-wrap" data-reveal>
      <div className="lp-mock" role="img" aria-label="Ractify workspace: a layered map of planned bores and recorded utilities, with a design screening panel listing three potential conflicts.">
        <div className="lp-mock__bar" aria-hidden><i /><i /><i /><span>Ractify · Main St fiber extension</span></div>
        <div className="lp-mock__body" aria-hidden>
          <div className="lp-mock__side">
            <span><FolderKanban size={16} />Projects</span>
            <span className="is-on"><MapIcon size={16} />Map</span>
            <span><Sparkles size={16} />AI Assistant</span>
            <span><FileText size={16} />Reports</span>
            <span><Users size={16} />Team</span>
          </div>
          <div className="lp-mock__map">
            <svg viewBox="0 0 600 420" preserveAspectRatio="xMidYMid slice">
              <defs><filter id="lp-mglow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="5" /></filter></defs>
              {/* streets */}
              <path d="M0 140 H600 M0 300 H600 M170 0 V420 M420 0 V420" stroke="rgba(255,255,255,.07)" strokeWidth="26" />
              {/* recorded utilities */}
              <path d="M0 120 C 150 110 300 135 600 118" stroke={BLUE} strokeWidth="3" fill="none" />
              <path d="M0 318 C 200 330 380 300 600 312" stroke={GREEN} strokeWidth="3" fill="none" strokeDasharray="8 6" />
              <path d="M392 0 C 400 120 430 260 410 420" stroke="#f0b429" strokeWidth="3" fill="none" strokeDasharray="3 6" />
              {/* proposed bore */}
              <path d="M40 380 C 160 300 260 200 330 150 S 520 60 580 40" stroke={RED} strokeWidth="5" fill="none" strokeLinecap="round" />
              <path d="M40 380 C 160 300 260 200 330 150 S 520 60 580 40" stroke={RED} strokeWidth="10" fill="none" opacity=".35" filter="url(#lp-mglow)" />
              {[[352, 132, RED], [124, 322, '#f0b429'], [400, 98, BLUE]].map(([x, y, c]) => (
                <g key={String(x)}>
                  <circle cx={Number(x)} cy={Number(y)} r="14" fill={String(c)} opacity=".45" filter="url(#lp-mglow)" className="lp-pulse" />
                  <circle cx={Number(x)} cy={Number(y)} r="6" fill="#fff" stroke={String(c)} strokeWidth="3" />
                </g>
              ))}
            </svg>
            <div className="lp-mock__legend">
              <span className="lp-red"><i />Planned bore</span>
              <span className="lp-blue"><i />Telecom</span>
              <span className="lp-green"><i />Water</span>
              <span style={{ ['--c' as string]: '#f0b429' }}><i />Gas</span>
            </div>
          </div>
          <div className="lp-mock__ai">
            <h4><Sparkles size={16} color="#5b93ec" />Design screening</h4>
            <div className="lp-mock__count"><AlertTriangle size={16} color="#ff3b40" />3 potential conflicts found</div>
            <div className="lp-conf"><b>Bore B-14 crosses gas main <span className="lp-badge lp-red">High</span></b><small>Position estimated. Request a locate and pothole before boring.</small></div>
            <div className="lp-conf"><b>Bore B-14 passes 2.4 m from telecom duct <span className="lp-badge lp-blue" style={{ background: '#b7791f' }}>Med</span></b><small>Recorded position from as-builts.</small></div>
            <div className="lp-conf"><b>Bore B-14 passes 6.1 m from water line <span className="lp-badge lp-green">Low</span></b><small>Field verified by your crew.</small></div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Small line illustration for each industry card. */
export function IndustryArt({ color }: { color: 'red' | 'blue' | 'green' }) {
  const c = { red: RED, blue: BLUE, green: GREEN }[color];
  return (
    <svg viewBox="0 0 320 110" preserveAspectRatio="none" aria-hidden>
      <path d="M0 80 C 70 30 120 100 180 60 S 280 20 320 40" stroke={c} strokeWidth="3" fill="none" />
      <path d="M0 95 C 90 85 200 105 320 88" stroke={c} strokeWidth="2" fill="none" strokeDasharray="6 8" opacity=".55" className="lp-flow lp-flow--slow" />
      <path d="M0 30 L 320 70" stroke={c} strokeWidth="1.5" fill="none" strokeDasharray="3 7" opacity=".35" />
      {[[70, 52], [180, 60], [262, 34]].map(([x, y]) => <g key={x}><circle cx={x} cy={y} r="9" fill={c} opacity=".35" className="lp-pulse" /><circle cx={x} cy={y} r="3.5" fill="#fff" /></g>)}
    </svg>
  );
}

const ANSWER = [
  'From your records for Main St, 4th to 6th:',
  '• Gas main, 6 in: recorded, position estimated',
  '• Telecom duct bank: recorded from as-builts',
  '• Water line, 8 in: field verified',
  'Your planned bore B-14 crosses the gas main.',
];

/** Chat card: the question appears, then the answer types itself out once the card scrolls into view. */
export function ChatDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const total = ANSWER.join('').length;
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [n, setN] = useState(reduced ? total : 0);
  const [started, setStarted] = useState(reduced);

  useEffect(() => {
    if (started || !ref.current) return;
    if (!('IntersectionObserver' in window)) { setStarted(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setStarted(true); io.disconnect(); } }, { threshold: 0.4 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [started]);

  useEffect(() => {
    if (!started || n >= total) return;
    const t = window.setTimeout(() => setN((x) => Math.min(total, x + 2)), 16);
    return () => window.clearTimeout(t);
  }, [started, n, total]);

  let left = n;
  const shown = ANSWER.map((line) => { const s = line.slice(0, Math.max(0, left)); left -= line.length; return s; });
  const done = n >= total;

  return (
    <div className="lp-glass lp-chat" ref={ref} data-reveal>
      <div className="lp-chat__head"><img src="/logo.svg" alt="" width={28} height={28} />Ractify assistant</div>
      <div className="lp-msg lp-msg--user">What's buried along Main St between 4th and 6th?</div>
      <div className="lp-msg lp-msg--ai" aria-live="polite">
        <span className="lp-sr">{ANSWER.join(' ')}</span>
        <div aria-hidden>
          {started && shown.map((s, i) => (s ? <div key={i} style={i === 0 || i === 4 ? { margin: i === 4 ? '8px 0 0' : '0 0 4px' } : undefined}>{i === 4 ? <strong>{s}</strong> : s}</div> : null))}
          {!done && <span className="lp-caret" />}
          {done && <div><span className="lp-risk"><AlertTriangle size={13} />High risk: verify before boring</span></div>}
        </div>
      </div>
      <p className="lp-chat__note">Answers come from the records your team has added, with links to each one. Always call 811 before you dig.</p>
    </div>
  );
}
