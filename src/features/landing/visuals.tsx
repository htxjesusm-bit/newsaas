import { AlertTriangle, FileText, FolderKanban, Map as MapIcon, Sparkles, Users } from 'lucide-react';

const RED = '#E3262B', BLUE = '#2B6FD6', GREEN = '#2FB35A';

/** Product mockup: sidebar, layered map with conflict markers, and the design-screening panel. */
export function ProductMockup() {
  return (
    <div className="lp-mock-wrap" data-reveal>
      <div className="lp-mock" role="img" aria-label="Example Ractify workspace with a layered map of planned bores and recorded utilities, with a design screening panel listing three potential conflicts.">
        <div className="lp-mock__bar" aria-hidden><i /><i /><i /><span>Sample project · Main Street fiber extension</span></div>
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

/** An illustrative response, kept separate from customer records and live research. */
export function ChatDemo() {
  return (
    <div className="lp-glass lp-chat">
      <div className="lp-chat__head">
        <img src="/logo-symbol.svg" alt="" width={26} height={28} />
        Ractify AI <span>Example</span>
      </div>
      <div className="lp-msg lp-msg--user">Which utilities should we review before boring along Main Street?</div>
      <div className="lp-msg lp-msg--ai">
        <strong>The proposed bore crosses a mapped gas main.</strong>
        <ul>
          <li>The recorded gas line position is approximate.</li>
          <li>As-built drawings show a telecom duct bank along the route.</li>
          <li>Field records also show a water line.</li>
        </ul>
        <span className="lp-risk"><AlertTriangle size={16} aria-hidden />Verify the crossing before boring</span>
      </div>
      <p className="lp-chat__note">This example uses sample records. Always call 811 and verify conditions in the field before excavation.</p>
    </div>
  );
}
