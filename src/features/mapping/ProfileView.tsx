import { useMemo } from 'react';
import { LAYER_BY_ID } from '@/core/gis/meta';
import { buildProfile } from '@/core/gis/profile';
import type { GisFeature } from '@/core/gis/types';

const FT = 3.2808;

/**
 * Cross-section along a line: recorded depth stations and the records it crosses or passes within 3 m of.
 * Records without depth are drawn as a dashed column labelled "depth unknown"; nothing is estimated.
 */
export function ProfileView({ line, features, onSelect }: { line: GisFeature; features: GisFeature[]; onSelect: (id: string) => void }) {
  const p = useMemo(() => buildProfile(line, features), [line, features]);
  if (!p) return null;
  const known = [...p.points.map((x) => x.depthM), ...p.crossings.map((c) => c.depthM ?? 0)];
  const maxD = Math.max(2, ...known) * 1.25;
  const W = 340, H = 170, L = 34, R = 8, T = 14, B = 24;
  const x = (s: number) => L + (s / Math.max(p.lengthM, 1)) * (W - L - R);
  const y = (d: number) => T + (d / maxD) * (H - T - B);
  const ticks = [0, maxD / 2, maxD].map((d) => ({ d, label: `${(d * FT).toFixed(0)} ft` }));
  const path = p.points.map((pt, i) => `${i ? 'L' : 'M'}${x(pt.stationM).toFixed(1)},${y(pt.depthM).toFixed(1)}`).join(' ');
  return (
    <div className="gprof">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Profile of ${line.name}: ${p.points.length} depth stations, ${p.crossings.length} records crossing or nearby`}>
        <rect x={L} y={T} width={W - L - R} height={H - T - B} className="gprof__soil" />
        <line x1={L} x2={W - R} y1={T} y2={T} className="gprof__ground" />
        {ticks.map((t) => <g key={t.d}><line x1={L - 3} x2={L} y1={y(t.d)} y2={y(t.d)} className="gprof__tick" /><text x={L - 5} y={y(t.d) + 3} textAnchor="end" className="gprof__lbl">{t.label}</text></g>)}
        <text x={L} y={H - 6} className="gprof__lbl">0</text>
        <text x={W - R} y={H - 6} textAnchor="end" className="gprof__lbl">{(p.lengthM * FT).toFixed(0)} ft</text>
        {p.points.length > 1 && <path d={path} className="gprof__bore" />}
        {p.points.map((pt, i) => <circle key={i} cx={x(pt.stationM)} cy={y(pt.depthM)} r={3} className={pt.source === 'measured' ? 'gprof__m' : 'gprof__d'}><title>{`Station ${(pt.stationM * FT).toFixed(0)} ft, depth ${(pt.depthM * FT).toFixed(1)} ft (${pt.source})`}</title></circle>)}
        {p.crossings.map((c, i) => {
          const cx = x(c.stationM);
          const color = LAYER_BY_ID[c.feature.layer]?.color ?? '#a1a1aa';
          return typeof c.depthM === 'number'
            ? <g key={i} onClick={() => onSelect(c.feature.id)} className="gprof__x"><circle cx={cx} cy={y(c.depthM)} r={5} fill={color} stroke="#fff" strokeWidth={1.5} /><title>{`${c.feature.name}: depth ${(c.depthM * FT).toFixed(1)} ft (${c.depthSource})`}</title></g>
            : <g key={i} onClick={() => onSelect(c.feature.id)} className="gprof__x"><line x1={cx} x2={cx} y1={T} y2={H - B} stroke={color} strokeDasharray="3 3" strokeWidth={2} /><title>{`${c.feature.name}: depth unknown`}</title></g>;
        })}
      </svg>
      {p.points.length === 0 && <p className="gsub">No depths recorded for this line. Add measured or design stations to draw its profile; nothing is estimated.</p>}
      {p.points.length > 0 && p.coverage < 0.95 && <p className="gsub">Recorded stations cover {Math.round(p.coverage * 100)}% of the line. Depth outside them is not shown.</p>}
      {p.crossings.length > 0 && (
        <table className="gtable">
          <thead><tr><th>Record</th><th>Station</th><th>Depth</th><th>Separation</th></tr></thead>
          <tbody>{p.crossings.map((c, i) => (
            <tr key={i}>
              <td><button className="glink" onClick={() => onSelect(c.feature.id)}>{c.feature.name}</button><span className="gsub block">{c.crosses ? 'crosses' : `${(c.offsetM * FT).toFixed(1)} ft away`}</span></td>
              <td>{(c.stationM * FT).toFixed(0)} ft</td>
              <td>{typeof c.depthM === 'number' ? `${(c.depthM * FT).toFixed(1)} ft` : <span className="gwarn-t">Unknown</span>}</td>
              <td>{typeof c.separationM === 'number' ? `${(c.separationM * FT).toFixed(1)} ft` : <span className="gsub">Cannot compute</span>}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <p className="gsub">Vertical separation is shown only where both depths are on file. It is a planning aid, not a substitute for exposing the line.</p>
    </div>
  );
}
