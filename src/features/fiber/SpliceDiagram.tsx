import { useState } from 'react';
import type { FiberData, NetNode, Splice } from '@/core/fiber/types';
import { cableById, strandColor, tubeColor, tubeOf } from '@/core/fiber/logic';
import { RECORD } from './shared';

const ROW = 30; const W = 760; const PAD = 40; const LX = 250; const RX = W - 250;
const isStrand = (b: Splice['b']): b is { cableId: string; strand: number } => 'cableId' in b;

/** Technical splice layout: cable entrances on the sides, one row per recorded splice. Drawn only from records. */
export function SpliceDiagram({ data, node, splices }: { data: FiberData; node: NetNode; splices: Splice[] }) {
  const [sel, setSel] = useState<string>();
  const rows = [...splices].sort((a, b) => a.a.cableId.localeCompare(b.a.cableId) || a.a.strand - b.a.strand);
  const entrances = [...new Set(data.cables.filter((c) => c.originNodeId === node.id || c.destNodeId === node.id).map((c) => c.id))];
  const H = PAD * 2 + Math.max(rows.length, 1) * ROW;
  const chosen = rows.find((r) => r.id === sel);
  const label = (c: string, s: number) => `${cableById(data, c)?.name ?? '?'} · T${tubeOf(s)} ${tubeColor(tubeOf(s)).name} / F${s}`;

  return (
    <div className="fb-diagram">
      <p className="sub">Cable entrances at {node.name}: {entrances.length ? entrances.map((id) => cableById(data, id)?.name).join(', ') : 'none documented'}. Revision: {node.diagramRevision}. This diagram shows recorded splices only; unrecorded fibers are not drawn.</p>
      {rows.length === 0 ? <p className="empty">No splices are recorded at this location, so there is nothing to draw.</p> : (
        <div className="fb-diagram__scroll">
          <svg viewBox={`0 0 ${W} ${H}`} width={W} role="img" aria-label={`Splice diagram for ${node.name}: ${rows.length} recorded splices`}>
            <text x={LX} y={20} textAnchor="end" className="fb-d-head">Side A</text><text x={RX} y={20} textAnchor="start" className="fb-d-head">Side B</text>
            {rows.map((s, i) => {
              const y = PAD + i * ROW + ROW / 2;
              const a = s.a; const b = s.b;
              const ca = strandColor(a.strand).hex;
              const cb = isStrand(b) ? strandColor(b.strand).hex : '#94a3b8';
              const dashed = s.record !== 'verified';
              const active = s.id === sel;
              return (
                <g key={s.id} className={`fb-d-row${active ? ' is-active' : ''}`} tabIndex={0} role="button" aria-label={`Splice ${label(a.cableId, a.strand)} to ${isStrand(b) ? label(b.cableId, b.strand) : b.termination}`} onClick={() => setSel(s.id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setSel(s.id)}>
                  <rect x={0} y={y - ROW / 2} width={W} height={ROW} className="fb-d-hit" />
                  <text x={LX - 16} y={y + 4} textAnchor="end" className="fb-d-label">{label(a.cableId, a.strand)}</text>
                  <circle cx={LX} cy={y} r={6} fill={ca} stroke="rgba(255,255,255,.55)" strokeWidth={1} />
                  <line x1={LX + 6} y1={y} x2={W / 2 - 14} y2={y} stroke={ca} strokeWidth={3} strokeDasharray={dashed ? '5 4' : undefined} />
                  <rect x={W / 2 - 14} y={y - 8} width={28} height={16} rx={4} className={`fb-d-splice fb-d-splice--${s.record}`} />
                  <text x={W / 2} y={y + 4} textAnchor="middle" className="fb-d-loss">{s.lossDb !== undefined ? s.lossDb.toFixed(2) : '—'}</text>
                  <line x1={W / 2 + 14} y1={y} x2={RX - 6} y2={y} stroke={cb} strokeWidth={3} strokeDasharray={dashed ? '5 4' : undefined} />
                  <circle cx={RX} cy={y} r={6} fill={isStrand(b) ? cb : 'none'} stroke="rgba(255,255,255,.55)" strokeWidth={1} />
                  <text x={RX + 16} y={y + 4} className="fb-d-label">{isStrand(b) ? label(b.cableId, b.strand) : b.termination}</text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
      <p className="sub">Number in the box is the reported splice loss in dB. Dashed lines are splices that are not verified.</p>
      {chosen && (
        <div className="fb-recordnote" role="status">
          <strong>Selected splice</strong> <span>{label(chosen.a.cableId, chosen.a.strand)} → {isStrand(chosen.b) ? label(chosen.b.cableId, chosen.b.strand) : chosen.b.termination}. {chosen.method}, tray {chosen.tray ?? 'not recorded'}, by {chosen.by}. {RECORD[chosen.record].label}.{chosen.note ? ` ${chosen.note}` : ''}</span>
        </div>
      )}
    </div>
  );
}
