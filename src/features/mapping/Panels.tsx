import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Save, Trash2 } from 'lucide-react';
import { CONFIDENCE, CONFIDENCE_ORDER, LAYERS, LAYER_BY_ID, LEVELS, SAFETY_NOTICE, SAMPLE_NOTICE, levelAtLeast } from '@/core/gis/meta';
import { explainConflict, formatLength, type Conflict } from '@/core/gis/geo';
import type { BaseMap, Confidence, LayerId, SavedMapView, ViewLevel } from '@/core/gis/types';
import type { Project } from '@/core/data/types';
import { Badge, PlaceholderTag } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

export function LayersPanel({ base, setBase, level, on, toggle, conf, toggleConf, showConflicts, setShowConflicts, counts }: {
  base: BaseMap; setBase: (b: BaseMap) => void; level: ViewLevel; on: Set<LayerId>; toggle: (l: LayerId) => void;
  conf: Set<Confidence>; toggleConf: (c: Confidence) => void; showConflicts: boolean; setShowConflicts: (b: boolean) => void;
  counts: Record<string, number>;
}) {
  const groups = [...new Set(LAYERS.map((l) => l.group))];
  return (
    <div className="stack">
      <fieldset className="fieldset"><legend>Base map</legend>
        <label className="radio"><input type="radio" name="base" checked={base === 'street'} onChange={() => setBase('street')} /> Street</label>
        <label className="radio"><input type="radio" name="base" checked={base === 'satellite'} onChange={() => setBase('satellite')} /> Satellite</label>
        <p className="sub">Imagery is a general public basemap, not survey-grade and may be out of date.</p>
      </fieldset>
      {groups.map((g) => (
        <fieldset className="fieldset" key={g}><legend>{g}</legend>
          {LAYERS.filter((l) => l.group === g).map((l) => {
            const avail = levelAtLeast(level, l.minLevel);
            return (
              <label key={l.id} className={`layer-row${avail ? '' : ' is-disabled'}`}>
                <input type="checkbox" className="check" disabled={!avail} checked={avail && on.has(l.id)} onChange={() => toggle(l.id)} />
                <i className="layer-row__sw" style={{ background: l.color }} aria-hidden />
                <span className="layer-row__name">{l.label}</span>
                <span className="sub">{avail ? (counts[l.id] ?? 0) : `${LEVELS.find((x) => x.id === l.minLevel)!.label} view`}</span>
              </label>
            );
          })}
        </fieldset>
      ))}
      <fieldset className="fieldset"><legend>Warnings</legend>
        <label className="layer-row"><input type="checkbox" className="check" checked={showConflicts} onChange={(e) => setShowConflicts(e.target.checked)} /><span className="layer-row__name">Show possible-conflict markers</span></label>
      </fieldset>
      <fieldset className="fieldset"><legend>Data confidence (filter and legend)</legend>
        {CONFIDENCE_ORDER.map((c) => (
          <label key={c} className="layer-row">
            <input type="checkbox" className="check" checked={conf.has(c)} onChange={() => toggleConf(c)} />
            <i className="layer-row__sw layer-row__sw--ring" style={{ borderColor: CONFIDENCE[c].color }} aria-hidden />
            <span className="layer-row__name">{CONFIDENCE[c].label}<span className="sub block">{CONFIDENCE[c].meaning}</span></span>
          </label>
        ))}
        <p className="sub">Line style also shows confidence: solid = recorded or verified, dashed = proposed, dotted = estimated or unknown.</p>
      </fieldset>
    </div>
  );
}

export function ConflictsPanel({ conflicts, projects, onShow }: { conflicts: Conflict[]; projects: Project[]; onShow: (c: Conflict) => void }) {
  const tone = { high: 'danger', medium: 'warning', low: 'info' } as const;
  return (
    <div className="stack">
      <p className="notice notice--warn">{SAFETY_NOTICE}</p>
      <p className="sub">Screening compares proposed designs with the recorded utility geometry loaded in this workspace. Utilities that are missing from the records cannot be flagged, so no warning does not mean an area is clear.</p>
      {conflicts.length === 0 ? <p className="empty">No possible conflicts found in the records currently loaded for this view.</p> : (
        <ul className="conflicts">{conflicts.map((c) => (
          <li key={c.id} className={`conflict conflict--${c.level}`}>
            <div className="conflict__head"><Badge tone={tone[c.level]} dot>{c.level === 'high' ? 'High' : c.level === 'medium' ? 'Medium' : 'Low'} · {c.crosses ? 'Crosses' : formatLength(c.distanceM)}</Badge><b>{c.design.name} ↔ {c.utility.name}</b></div>
            <p>{explainConflict(c, projects.find((p) => p.id === c.design.projectId)?.name)}</p>
            <Button size="sm" icon={<Eye size={14} />} onClick={() => onShow(c)}>Show on map</Button>
          </li>
        ))}</ul>
      )}
      <p className="sub">Distance bands (screening only): High at 1.5 m (5 ft) or less or crossing, Medium to 3 m (10 ft), Low to 7.6 m (25 ft).</p>
    </div>
  );
}

export function ViewsPanel({ views, onSave, onApply, onDelete }: {
  views: SavedMapView[]; onSave: (name: string) => void; onApply: (v: SavedMapView) => void; onDelete: (id: string) => void;
}) {
  const [name, setName] = useState('');
  return (
    <div className="stack">
      <div>
        <label className="field__label" htmlFor="vname">Save the current view</label>
        <div className="btn-row">
          <input id="vname" className="input" style={{ flex: 1 }} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Katy bores, field view" />
          <Button variant="primary" icon={<Save size={14} />} disabled={!name.trim()} onClick={() => { onSave(name.trim()); setName(''); }}>Save</Button>
        </div>
        <p className="sub">Saves position, base map, view level, layers and project. Stored in this browser for this company only.</p>
      </div>
      {views.length === 0 ? <p className="empty">No saved views yet.</p> : (
        <ul className="list">{views.map((v) => (
          <li key={v.id} className="list__item">
            <div className="list__grow"><strong>{v.name}</strong><span className="sub">{LEVELS.find((l) => l.id === v.level)?.label} view · {v.base}</span></div>
            <Button size="sm" onClick={() => onApply(v)}>Open</Button>
            <button className="icon-btn" aria-label={`Delete view ${v.name}`} onClick={() => onDelete(v.id)}><Trash2 size={16} /></button>
          </li>
        ))}</ul>
      )}
    </div>
  );
}

const PREP = [
  ['Offline maps', 'Downloaded map areas and cached tiles for field use. The map needs an internet connection today.'],
  ['GIS data import', 'Importing shapefiles, GeoJSON, KML or ArcGIS/QGIS layers. Not available yet.'],
  ['Utility records and 811', 'Locate tickets and utility owner records require third-party services and agreements. Not connected.'],
  ['Survey-grade positioning', 'RTK GNSS receivers or survey data. Phone GPS accuracy is typically several meters.'],
  ['Server storage and sync', 'Drawn features and field captures are not saved to a database. They are lost when this session ends.'],
  ['AI map analysis', 'Planned for the AI section. No AI analysis runs here today.'],
];

export function LimitsPanel({ isDemo }: { isDemo: boolean }) {
  return (
    <div className="stack">
      {isDemo && <p className="notice">{SAMPLE_NOTICE}</p>}
      <p className="notice notice--warn">{SAFETY_NOTICE}</p>
      <div>
        <h4 className="panel-h">What is working</h4>
        <ul className="plain">
          <li>Interactive street and satellite basemaps (OpenStreetMap and Esri imagery, loaded live).</li>
          <li>Layers, view levels, search, measuring and drawing, conflict screening of recorded geometry, and field capture in this session.</li>
          <li>Saved map views, stored in this browser.</li>
        </ul>
      </div>
      <div>
        <h4 className="panel-h">Not connected yet</h4>
        <ul className="prep">{PREP.map(([t, d]) => <li key={t}><PlaceholderTag>Not built</PlaceholderTag><div><b>{t}</b><p className="sub">{d}</p></div></li>)}</ul>
      </div>
      <p className="sub">Basemap tiles come from public servers for demonstration. A production deployment needs a commercial tile provider and its terms. <Link className="link" to="/projects">Back to projects</Link></p>
    </div>
  );
}
export { LAYER_BY_ID };
