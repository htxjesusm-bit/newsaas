import { useState } from 'react';
import { Check, Eraser, Ruler, Undo2, X } from 'lucide-react';
import type { LayerId, LatLng } from '@/core/gis/types';
import { formatArea, formatLength, pathLengthM, polygonAreaM2 } from '@/core/gis/geo';
import { FEATURE_LAYERS, LAYER_BY_ID } from '@/core/gis/meta';
import { Button } from '@/components/ui/Button';
import type { Project } from '@/core/data/types';

export type Tool =
  | { mode: 'none' }
  | { mode: 'measure_distance' | 'measure_area'; points: LatLng[] }
  | { mode: 'draw'; layer: LayerId; points: LatLng[] }
  /** Editing the position of an existing record (vertices can be dragged). */
  | { mode: 'reshape'; id: string; kind: 'point' | 'line' | 'polygon'; points: LatLng[] }
  /** Drawing the shape of a spatial query (Analyze panel). */
  | { mode: 'query'; shape: 'point' | 'line' | 'polygon'; points: LatLng[] };

export interface DrawResult { projectId?: string; name: string; layer: LayerId; points: LatLng[]; kind: 'proposal' | 'record'; source: string }

export const isClosed = (l: LayerId) => LAYER_BY_ID[l].geometry === 'polygon';

export function ToolsPanel({ tool, setTool, canDraw, projects, defaultProject, onSave }: {
  tool: Tool; setTool: (t: Tool) => void; canDraw: boolean; projects: Project[]; defaultProject?: string; onSave: (r: DrawResult) => void;
}) {
  const [name, setName] = useState('');
  const [pid, setPid] = useState(defaultProject ?? '');
  const [kind, setKind] = useState<'proposal' | 'record'>('proposal');
  const [layer, setLayer] = useState<LayerId>('bore_path');
  const [source, setSource] = useState('');
  const [err, setErr] = useState('');
  const def = tool.mode === 'draw' ? LAYER_BY_ID[tool.layer] : undefined;
  const points = tool.mode === 'none' ? [] : tool.points;
  const closed = tool.mode === 'measure_area' || (!!def && def.geometry === 'polygon');
  const isPoint = def?.geometry === 'point';
  const minPts = isPoint ? 1 : closed ? 3 : 2;
  const choices = FEATURE_LAYERS.filter((l) => (kind === 'proposal' ? l.design : true));

  const result = isPoint ? (points.length ? `Location ${points[0][0].toFixed(6)}, ${points[0][1].toFixed(6)}` : 'Click the map to place it.')
    : points.length < 2 ? 'Click the map to add points.' : closed
      ? (points.length < 3 ? 'Add at least 3 points for an area.' : `Area ${formatArea(polygonAreaM2(points))} · perimeter ${formatLength(pathLengthM([...points, points[0]]))}`)
      : `Length ${formatLength(pathLengthM(points))}`;

  const save = () => {
    if (tool.mode !== 'draw') return;
    if (kind === 'proposal' && !pid) { setErr('Choose the project this proposal belongs to.'); return; }
    if (kind === 'record' && !source.trim()) { setErr('Say where this record comes from (drawing, as-built, locate ticket…).'); return; }
    onSave({ projectId: pid || undefined, name: name.trim() || `${def!.prefix}-${kind === 'proposal' ? 'DRAFT' : 'REC'}-${String(Date.now()).slice(-4)}`, layer: tool.layer, points: isPoint ? points.slice(-1) : points, kind, source: source.trim() });
    setName(''); setErr('');
  };
  const start = (t: Tool) => { setTool(t); setErr(''); };

  return (
    <div className="gstack">
      <section>
        <h4 className="gh">Measure</h4>
        <div className="gbtns">
          <Button size="sm" icon={<Ruler size={14} />} variant={tool.mode === 'measure_distance' ? 'primary' : 'secondary'} onClick={() => start({ mode: 'measure_distance', points: [] })}>Distance</Button>
          <Button size="sm" icon={<Ruler size={14} />} variant={tool.mode === 'measure_area' ? 'primary' : 'secondary'} onClick={() => start({ mode: 'measure_area', points: [] })}>Area</Button>
        </div>
        <p className="gsub">Straight-line map measurements on WGS 84. Not survey measurements.</p>
      </section>
      <section>
        <h4 className="gh">Create a record</h4>
        {!canDraw ? <p className="gnote">Your role can measure but cannot create map records.</p> : (
          <div className="gform">
            <div className="gseg" role="group" aria-label="Record kind">
              <button className={kind === 'proposal' ? 'is-on' : ''} aria-pressed={kind === 'proposal'} onClick={() => { setKind('proposal'); if (!LAYER_BY_ID[layer].design) setLayer('bore_path'); }}>Proposed design</button>
              <button className={kind === 'record' ? 'is-on' : ''} aria-pressed={kind === 'record'} onClick={() => setKind('record')}>Existing infrastructure</button>
            </div>
            <label className="gfield">Type<select className="select" value={layer} onChange={(e) => setLayer(e.target.value as LayerId)}>{choices.map((l) => <option key={l.id} value={l.id}>{l.group}: {l.noun}</option>)}</select></label>
            <Button size="sm" variant={tool.mode === 'draw' ? 'primary' : 'secondary'} onClick={() => start({ mode: 'draw', layer, points: [] })}>{tool.mode === 'draw' ? 'Restart drawing' : `Draw ${LAYER_BY_ID[layer].noun.toLowerCase()}`}</Button>
            <p className="gsub">{kind === 'proposal' ? 'Saved as Proposed with status Planned. Proposals are screened for potential conflicts.' : 'Saved as Recorded with the source you give and a “documented” evidence entry. No quality level is assigned.'}</p>
          </div>
        )}
      </section>

      {(tool.mode === 'draw' || tool.mode === 'measure_distance' || tool.mode === 'measure_area') && (
        <div className="gdraft">
          <p><b>{tool.mode === 'draw' ? `Drawing: ${def!.noun}` : tool.mode === 'measure_area' ? 'Measuring area' : 'Measuring distance'}</b></p>
          <p role="status" aria-live="polite">{result}</p>
          <div className="gbtns">
            {!isPoint && <Button size="sm" icon={<Undo2 size={14} />} disabled={points.length === 0} onClick={() => setTool({ ...tool, points: points.slice(0, -1) } as Tool)}>Undo point</Button>}
            <Button size="sm" icon={<Eraser size={14} />} disabled={points.length === 0} onClick={() => setTool({ ...tool, points: [] } as Tool)}>Clear</Button>
            <Button size="sm" icon={<X size={14} />} onClick={() => setTool({ mode: 'none' })}>{tool.mode === 'draw' ? 'Cancel' : 'Done'}</Button>
          </div>
          {tool.mode === 'draw' && (
            <div className="gform">
              <label className="gfield">Asset ID (optional)<input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={`${def!.prefix}-…`} /></label>
              <label className="gfield">Project {kind === 'proposal' ? '*' : '(optional)'}<select className="select" value={pid} onChange={(e) => setPid(e.target.value)}><option value="">Choose a project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              {kind === 'record' && <label className="gfield">Source *<input className="input" value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. As-built drawing AB-114, sheet 3" /></label>}
              {err && <p className="gerr">{err}</p>}
              <Button variant="primary" icon={<Check size={14} />} disabled={points.length < minPts} onClick={save}>Save {kind === 'proposal' ? 'proposal' : 'record'}</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
