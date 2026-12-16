import { AlertTriangle, Camera, Radar, RotateCcw, SquareDashed, PencilLine, X } from 'lucide-react';
import { aboutArea } from '@/core/gis/area';
import { polygonAreaM2 } from '@/core/gis/geo';
import type { LatLng } from '@/core/gis/types';

/** The bar over the map for selecting an area: what to do while selecting, then its size and what can be done with it. */
export function AreaBar({ drawing, shape, setShape, dragM2, ring, what, onCancel, onAgain, onClear, onFind, onConflicts, onCapture }: {
  drawing: boolean; shape: 'box' | 'free'; setShape: (s: 'box' | 'free') => void;
  /** Size so far while dragging. */
  dragM2: number | null; ring: LatLng[] | null;
  /** The kind of record being outlined (drawing a polygon record), absent for a plain selection. */
  what?: string;
  onCancel: () => void; onAgain: () => void; onClear: () => void; onFind: () => void; onConflicts: () => void; onCapture: () => void;
}) {
  if (drawing) return (
    <div className="gisx__area" role="region" aria-label="Select an area">
      <p role="status">{dragM2 ? <b>{aboutArea(dragM2)}</b> : `Hold and drag on the map${what ? ` to outline the ${what}` : ''}`}</p>
      <div className="gseg" role="group" aria-label="Selection shape">
        <button aria-pressed={shape === 'box'} className={shape === 'box' ? 'is-on' : ''} onClick={() => setShape('box')}><SquareDashed size={14} /> Rectangle</button>
        <button aria-pressed={shape === 'free'} className={shape === 'free' ? 'is-on' : ''} onClick={() => setShape('free')}><PencilLine size={14} /> Freehand</button>
      </div>
      <button className="btn btn--ghost btn--sm" onClick={onCancel}><X size={14} /> Cancel</button>
    </div>
  );
  if (!ring) return null;
  return (
    <div className="gisx__area" role="region" aria-label="Selected area">
      <p role="status"><b>{aboutArea(polygonAreaM2(ring))}</b> selected</p>
      <div className="gisx__areabtns">
        <button className="btn btn--primary btn--sm" onClick={onFind}><Radar size={14} /> Find utilities</button>
        <button className="btn btn--secondary btn--sm" onClick={onConflicts}><AlertTriangle size={14} /> Conflicts</button>
        <button className="btn btn--secondary btn--sm" onClick={onCapture}><Camera size={14} /> Field record</button>
        <button className="btn btn--ghost btn--sm" onClick={onAgain}><RotateCcw size={14} /> Select again</button>
        <button className="btn btn--ghost btn--sm" onClick={onClear}><X size={14} /> Clear</button>
      </div>
    </div>
  );
}
