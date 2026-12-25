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
      {ART[id].at.map(([x, y]) => <circle key={x} cx={x} cy={y} r="5" fill="var(--bg)" stroke="var(--brand)" strokeWidth="3" />)}
    </svg>
  );
}
