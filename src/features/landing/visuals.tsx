import type { CSSProperties } from 'react';
import { AlertTriangle, ListChecks, Layers, Map as MapIcon, Sparkles } from 'lucide-react';

/** Each utility is told apart by its line style as well as its shade, all from the logo's color and the neutrals. */
const BORE: CSSProperties = { stroke: 'var(--brand)' };
const TELECOM: CSSProperties = { stroke: 'var(--ink)' };
const WATER: CSSProperties = { stroke: 'var(--gray)', strokeDasharray: '10 7' };
const GAS: CSSProperties = { stroke: 'var(--accent)', strokeDasharray: '3 6' };
const LEGEND: [string, CSSProperties][] = [['Planned bore', BORE], ['Telecom', TELECOM], ['Water', WATER], ['Gas', GAS]];

/** Example of the workspace: sections, a layered map with conflict markers, and the design-screening panel. */
export function ProductMockup() {
  return (
    <div className="lp-mock-wrap">
      <div className="lp-mock" role="img" aria-label="Example Ractify workspace with a layered map of planned bores and recorded utilities, with a design screening panel listing three potential conflicts.">
        <div className="lp-mock__bar" aria-hidden>Example: Main Street fiber extension</div>
        <div className="lp-mock__body" aria-hidden>
          <div className="lp-mock__side">
            <span><MapIcon size={20} />Map</span>
            <span><Layers size={20} />Layers</span>
            <span className="is-on"><ListChecks size={20} />Conflicts</span>
            <span><Sparkles size={20} />Ractify AI</span>
          </div>
          <div className="lp-mock__map">
            <svg viewBox="0 0 600 420" preserveAspectRatio="xMidYMid slice" fill="none">
              {/* streets */}
              <path d="M0 140 H600 M0 300 H600 M170 0 V420 M420 0 V420" stroke="var(--white)" strokeWidth="30" />
              {/* recorded utilities */}
              <path d="M0 120 C 150 110 300 135 600 118" strokeWidth="3" style={TELECOM} />
              <path d="M0 318 C 200 330 380 300 600 312" strokeWidth="3" style={WATER} />
              <path d="M392 0 C 400 120 430 260 410 420" strokeWidth="3.5" style={GAS} />
              {/* proposed bore */}
              <path d="M40 380 C 160 300 260 200 330 150 S 520 60 580 40" strokeWidth="6" strokeLinecap="round" style={BORE} />
              {[[399, 111], [124, 322], [376, 121]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="8" fill="var(--white)" stroke="var(--brand)" strokeWidth="4" />)}
            </svg>
            <div className="lp-mock__legend">
              {LEGEND.map(([label, style]) => <span key={label}><svg viewBox="0 0 24 6"><path d="M0 3 H24" strokeWidth="4" style={style} /></svg>{label}</span>)}
            </div>
          </div>
          <div className="lp-mock__ai">
            <h4>Design screening</h4>
            <div className="lp-mock__count"><AlertTriangle size={18} />3 potential conflicts found</div>
            <div className="lp-conf"><b>Bore B-14 crosses gas main <span className="lp-badge lp-badge--high">High</span></b><small>Position estimated. Request a locate and pothole before boring.</small></div>
            <div className="lp-conf"><b>Bore B-14 passes 2.4 m from telecom duct <span className="lp-badge lp-badge--med">Medium</span></b><small>Recorded position from as-builts.</small></div>
            <div className="lp-conf"><b>Bore B-14 passes 6.1 m from water line <span className="lp-badge lp-badge--low">Low</span></b><small>Field verified by your crew.</small></div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** What each industry's drawing shows: the planned route, and where it meets a structure or a recorded line. */
const ART = {
  'fiber-optic': { route: 'M0 80 C 70 30 120 100 180 60 S 280 20 320 40', at: [[70, 59], [180, 60], [262, 32]] },
  telecommunications: { route: 'M0 30 H90 L130 78 H230 L262 44 H320', at: [[90, 30], [130, 78], [230, 78], [262, 44]] },
  'underground-construction': { route: 'M0 24 C 60 24 70 82 130 82 H190 C 250 82 260 24 320 24', at: [[24, 26], [160, 82], [296, 26]] },
} as const;
export type Industry = keyof typeof ART;

/** Small line illustration for each industry card: a planned route among recorded lines. */
export function IndustryArt({ id }: { id: Industry }) {
  return (
    <svg viewBox="0 0 320 110" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden>
      <path d="M0 96 H320" stroke="var(--gray)" strokeWidth="2" strokeDasharray="6 8" />
      <path d="M0 54 H320" stroke="var(--line)" strokeWidth="2" />
      <path d={ART[id].route} stroke="var(--brand)" strokeWidth="4" strokeLinejoin="round" />
      {ART[id].at.map(([x, y]) => <circle key={x} cx={x} cy={y} r="5" fill="var(--white)" stroke="var(--brand)" strokeWidth="3" />)}
    </svg>
  );
}

/** An illustrative response, kept separate from customer records and live research. */
export function ChatDemo() {
  return (
    <div className="lp-chat">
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
        <span className="lp-risk"><AlertTriangle size={18} aria-hidden />Verify the crossing before boring</span>
      </div>
      <p className="lp-chat__note">This example uses sample records. Always call 811 and verify conditions in the field before excavation.</p>
    </div>
  );
}
