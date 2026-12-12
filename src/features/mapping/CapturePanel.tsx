import { useUploader } from '@/core/files/storage';
import { useState } from 'react';
import { LocateFixed, MapPin } from 'lucide-react';
import type { CaptureType, FieldCapture, LatLng } from '@/core/gis/types';
import type { Project } from '@/core/data/types';
import { timeAgo } from '@/core/format';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Badge } from '@/components/ui/Badge';

const TYPES: { id: CaptureType; label: string }[] = [
  { id: 'note', label: 'Field note' }, { id: 'gps', label: 'GPS location' }, { id: 'photo', label: 'Photo' },
  { id: 'measurement', label: 'Measurement' }, { id: 'discovery', label: 'Underground discovery' },
];

export interface CaptureDraft { projectId?: string; featureId?: string; position?: LatLng }

export function CapturePanel({ projects, captures, draft, setDraft, picking, setPicking, onSubmit, onFocus }: {
  projects: Project[]; captures: FieldCapture[]; draft: CaptureDraft; setDraft: (d: CaptureDraft) => void;
  picking: boolean; setPicking: (b: boolean) => void;
  onSubmit: (c: Omit<FieldCapture, 'id' | 'companyId' | 'at' | 'by' | 'sync'>) => void; onFocus: (c: FieldCapture) => void;
}) {
  const [type, setType] = useState<CaptureType>('note');
  const [note, setNote] = useState('');
  const [val, setVal] = useState(''); const [unit, setUnit] = useState('ft');
  const [photo, setPhoto] = useState<File | null>(null);
  const [acc, setAcc] = useState<number | undefined>();
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');

  const locate = () => {
    if (!navigator.geolocation) { setMsg('This browser cannot provide GPS.'); return; }
    setMsg('Requesting your location…');
    navigator.geolocation.getCurrentPosition(
      (p) => { setDraft({ ...draft, position: [p.coords.latitude, p.coords.longitude] }); setAcc(p.coords.accuracy); setMsg(`Location set (accuracy about ${Math.round(p.coords.accuracy)} m).`); },
      (e) => setMsg(e.code === 1 ? 'Location permission was denied. You can pick a point on the map instead.' : 'Could not get a location. Pick a point on the map instead.'),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const uploader = useUploader('captures');
  const submit = async () => {
    if (type === 'photo' && !photo) { setErr('Choose a photo.'); return; }
    if (type === 'measurement' && !(parseFloat(val) >= 0)) { setErr('Enter a measurement value.'); return; }
    if ((type === 'note' || type === 'discovery') && !note.trim()) { setErr('Describe what you found or observed.'); return; }
    if ((type === 'gps' || type === 'discovery') && !draft.position) { setErr('Set a location first.'); return; }
    const photoUrl = photo ? (await uploader.upload([photo]))[0] : undefined;
    if (photo && !photoUrl) return; // uploader shows the error
    onSubmit({
      type, projectId: draft.projectId, featureId: draft.featureId, position: draft.position, accuracyM: acc, note: note.trim(),
      measurement: type === 'measurement' ? { value: parseFloat(val), unit } : undefined,
      photoUrl, photoName: photo?.name,
    });
    setNote(''); setVal(''); setPhoto(null); setErr(''); setMsg('Saved.');
  };

  return (
    <div className="stack">
      <p className="notice">Records save to your company and queue while you are offline. Photos need a connection to upload.</p>{uploader.error && <p className="field__error" role="alert">{uploader.error}</p>}
      <Field label="Record type"><select className="select" value={type} onChange={(e) => { setType(e.target.value as CaptureType); setErr(''); }}>{TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></Field>
      <Field label="Project"><select className="select" value={draft.projectId ?? ''} onChange={(e) => setDraft({ ...draft, projectId: e.target.value || undefined })}><option value="">No project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <div>
        <p className="field__label">Location {draft.featureId && <Badge>linked to asset</Badge>}</p>
        <div className="btn-row">
          <Button size="sm" icon={<LocateFixed size={14} />} onClick={locate}>Use my GPS</Button>
          <Button size="sm" icon={<MapPin size={14} />} variant={picking ? 'primary' : 'secondary'} onClick={() => setPicking(!picking)}>{picking ? 'Click the map…' : 'Pick on map'}</Button>
        </div>
        <p className="sub" role="status">{draft.position ? `${draft.position[0].toFixed(6)}, ${draft.position[1].toFixed(6)}` : 'No location set.'} {msg}</p>
      </div>
      {type === 'photo' && <Field label="Photo"><input className="input" type="file" accept="image/*" capture="environment" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></Field>}
      {type === 'measurement' && (
        <div className="form__grid"><Field label="Value"><input className="input" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} /></Field>
          <Field label="Unit"><select className="select" value={unit} onChange={(e) => setUnit(e.target.value)}><option>ft</option><option>in</option><option>m</option></select></Field></div>
      )}
      <Field label={type === 'discovery' ? 'What was found? *' : 'Notes'} error={err}><textarea className="textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {type === 'discovery' && <p className="notice notice--warn">Discoveries are saved as unverified reports. Stop work and follow your company procedure for unexpected utilities.</p>}
      <Button variant="primary" onClick={submit}>Save record</Button>

      <div>
        <h4 className="panel-h">This session ({captures.length})</h4>
        {captures.length === 0 ? <p className="sub">Nothing captured yet.</p> : (
          <ul className="plain">{captures.map((c) => (
            <li key={c.id}>
              <b>{TYPES.find((t) => t.id === c.type)?.label}</b> · {timeAgo(c.at)} · {c.by} <Badge tone="warning">Session only</Badge>
              {c.measurement && <> · {c.measurement.value} {c.measurement.unit}</>}
              {c.note && <><br /><span className="sub">{c.note}</span></>}
              {c.position && <><br /><button className="link-btn" onClick={() => onFocus(c)}>Show on map</button></>}
            </li>
          ))}</ul>
        )}
      </div>
    </div>
  );
}
