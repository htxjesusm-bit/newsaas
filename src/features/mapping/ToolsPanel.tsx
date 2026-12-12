import { Check, Eraser, Ruler, Undo2, X } from 'lucide-react';
import { useState } from 'react';
import type { LayerId, LatLng } from '@/core/gis/types';
import { formatArea, formatLength, pathLengthM, polygonAreaM2 } from '@/core/gis/geo';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import type { Project } from '@/core/data/types';

export type Tool =
  | { mode: 'none' }
  | { mode: 'measure_distance' | 'measure_area'; points: LatLng[] }
  | { mode: 'draw'; layer: LayerId; points: LatLng[] };

export const DRAW_TOOLS: { layer: LayerId; label: string; closed: boolean; prefix: string; noun: string }[] = [
  { layer: 'bore_path', label: 'Proposed bore path', closed: false, prefix: 'BP', noun: 'Directional bore' },
  { layer: 'trench', label: 'Proposed trench', closed: false, prefix: 'TR', noun: 'Open trench' },
  { layer: 'conduit', label: 'Proposed conduit', closed: false, prefix: 'CD', noun: 'Conduit run' },
  { layer: 'fiber_route', label: 'Proposed fiber route', closed: false, prefix: 'FC', noun: 'Fiber route' },
  { layer: 'boundary', label: 'Construction boundary', closed: true, prefix: 'PB', noun: 'Construction boundary' },
];

export function ToolsPanel({ tool, setTool, canDraw, projects, defaultProject, onSave }: {
  tool: Tool; setTool: (t: Tool) => void; canDraw: boolean; projects: Project[]; defaultProject?: string;
  onSave: (a: { projectId: string; name: string; layer: LayerId; points: LatLng[] }) => void;
}) {
  const [name, setName] = useState('');
  const [pid, setPid] = useState(defaultProject ?? '');
  const [err, setErr] = useState('');
  const def = tool.mode === 'draw' ? DRAW_TOOLS.find((d) => d.layer === tool.layer)! : undefined;
  const points = tool.mode === 'none' ? [] : tool.points;
  const closed = tool.mode === 'measure_area' || !!def?.closed;

  const result = points.length < 2 ? 'Click the map to add points.' : closed
    ? (points.length < 3 ? 'Add at least 3 points for an area.' : `Area ${formatArea(polygonAreaM2(points))} · perimeter ${formatLength(pathLengthM([...points, points[0]]))}`)
    : `Length ${formatLength(pathLengthM(points))}`;
  const minPts = closed ? 3 : 2;

  const save = () => {
    if (tool.mode !== 'draw') return;
    if (!pid) { setErr('Choose the project this belongs to.'); return; }
    onSave({ projectId: pid, name: name.trim() || `${def!.prefix}-DRAFT-${String(Date.now()).slice(-4)}`, layer: tool.layer, points });
    setName(''); setErr('');
  };
  const start = (t: Tool) => { setTool(t); setErr(''); };

  return (
    <div className="stack">
      <div>
        <h4 className="panel-h">Measure</h4>
        <div className="btn-row">
          <Button size="sm" icon={<Ruler size={14} />} variant={tool.mode === 'measure_distance' ? 'primary' : 'secondary'} onClick={() => start({ mode: 'measure_distance', points: [] })}>Distance</Button>
          <Button size="sm" icon={<Ruler size={14} />} variant={tool.mode === 'measure_area' ? 'primary' : 'secondary'} onClick={() => start({ mode: 'measure_area', points: [] })}>Area</Button>
        </div>
        <p className="sub">Measurements are straight-line map estimates on WGS 84, not survey measurements.</p>
      </div>
      <div>
        <h4 className="panel-h">Draw a proposal</h4>
        {!canDraw && <p className="notice notice--warn">Your role can measure but cannot save proposed routes.</p>}
        <div className="btn-col">
          {DRAW_TOOLS.map((d) => (
            <Button key={d.layer} size="sm" disabled={!canDraw} variant={tool.mode === 'draw' && tool.layer === d.layer ? 'primary' : 'secondary'} onClick={() => start({ mode: 'draw', layer: d.layer, points: [] })}>{d.label}</Button>
          ))}
        </div>
        <p className="sub">Drawn items are saved as <b>Proposed</b> for this session only. They are designs, not verified locations.</p>
      </div>

      {tool.mode !== 'none' && (
        <div className="draft">
          <p><b>{tool.mode === 'draw' ? def!.label : tool.mode === 'measure_area' ? 'Measuring area' : 'Measuring distance'}</b></p>
          <p role="status" aria-live="polite">{result}</p>
          <div className="btn-row">
            <Button size="sm" icon={<Undo2 size={14} />} disabled={points.length === 0} onClick={() => setTool({ ...tool, points: points.slice(0, -1) } as Tool)}>Undo point</Button>
            <Button size="sm" icon={<Eraser size={14} />} disabled={points.length === 0} onClick={() => setTool({ ...tool, points: [] } as Tool)}>Clear</Button>
            <Button size="sm" icon={<X size={14} />} onClick={() => setTool({ mode: 'none' })}>{tool.mode === 'draw' ? 'Cancel' : 'Done'}</Button>
          </div>
          {tool.mode === 'draw' && (
            <div className="form__grid form__grid--one">
              <Field label="Name (optional)"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={`${def!.prefix}-…`} /></Field>
              <Field label="Project *" error={err}>
                <select className="select" value={pid} onChange={(e) => setPid(e.target.value)}><option value="">Choose a project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              </Field>
              <Button variant="primary" icon={<Check size={14} />} disabled={points.length < minPts} onClick={save}>Save as proposed</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
