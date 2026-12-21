import { useEffect, useRef, useState } from 'react';
import { Camera, LocateFixed, MapPin, Mic, Square, Trash2, Video } from 'lucide-react';
import { useUploader } from '@/core/files/storage';
import { CONSTRUCTION, CONSTRUCTION_ORDER, LAYERS } from '@/core/gis/meta';
import type { CaptureType, ConstructionStatus, FieldCapture, GisFeature, LatLng, LayerId } from '@/core/gis/types';
import type { Project } from '@/core/data/types';
import { timeAgo } from '@/core/format';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

export const CAPTURE_TYPES: { id: CaptureType; label: string; hint: string }[] = [
  { id: 'progress', label: 'Construction progress', hint: 'Report status and the installed path for a route or bore.' },
  { id: 'asset', label: 'Asset location', hint: 'A handhole, vault, pole or other structure found or placed.' },
  { id: 'depth', label: 'Depth', hint: 'Depth to top of an asset or utility.' },
  { id: 'photo', label: 'Photo', hint: 'Photo of work, an asset or site condition.' },
  { id: 'video', label: 'Video', hint: 'Short video clip.' },
  { id: 'voice', label: 'Voice note', hint: 'Record a spoken note.' },
  { id: 'discovery', label: 'Unexpected underground discovery', hint: 'A utility or structure not shown on the records.' },
  { id: 'damage', label: 'Damage', hint: 'Damage to an asset or utility.' },
  { id: 'asbuilt', label: 'As-built change', hint: 'Installed path differs from the plan.' },
  { id: 'measurement', label: 'Measurement', hint: 'Any measured value.' },
  { id: 'gps', label: 'GPS point', hint: 'Record your current position.' },
  { id: 'note', label: 'Written observation', hint: 'A note about the site.' },
];
export const captureLabel = (t: CaptureType) => CAPTURE_TYPES.find((x) => x.id === t)?.label ?? t;

export interface CaptureDraft { projectId?: string; featureId?: string; position?: LatLng; positionSource?: FieldCapture['positionSource']; path?: LatLng[] }

type Pick = false | 'point' | 'path';

function useRecorder() {
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState('');
  const chunks = useRef<Blob[]>([]);
  useEffect(() => { if (!rec) return; const t = setInterval(() => setSecs((s) => s + 1), 1000); return () => clearInterval(t); }, [rec]);
  const mime = typeof MediaRecorder !== 'undefined' ? ['audio/mp4', 'audio/mp4;codecs=mp4a.40.2'].find((m) => MediaRecorder.isTypeSupported(m)) : undefined;
  const start = async () => {
    setErr('');
    if (!mime) { setErr('This browser cannot record MP4 audio. Use a current version of Chrome, Edge or Safari, or attach a video instead.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream, { mimeType: mime });
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => { setBlob(new Blob(chunks.current, { type: 'audio/mp4' })); stream.getTracks().forEach((t) => t.stop()); setRec(null); };
      r.start(); setSecs(0); setRec(r); setBlob(null);
    } catch { setErr('Microphone permission was denied or no microphone is available.'); }
  };
  const stop = () => rec?.stop();
  useEffect(() => { if (secs >= 180) rec?.stop(); }, [secs, rec]);
  return { recording: !!rec, blob, secs, err, start, stop, clear: () => setBlob(null) };
}

/** Why the current user may not remove a field record, or null when they may. Mirrors the database rule (migration 0007). */
export function removeBlock(c: FieldCapture, me: { id: string; isManager: boolean }): string | null {
  if (me.isManager) return null;
  if ((c.review ?? 'pending') === 'approved') return 'Approved field records are evidence for the map. Only a manager can remove them.';
  if (c.byUserId !== me.id) return 'You can remove only field records you captured.';
  return null;
}

/** A Remove button with a confirmation that names the record. */
export function RemoveCapture({ c, me, onRemove }: { c: FieldCapture; me: { id: string; isManager: boolean }; onRemove: (c: FieldCapture) => void }) {
  const [ask, setAsk] = useState(false);
  const block = removeBlock(c, me);
  if (block) return null;
  const files = [c.photoUrl, c.videoUrl, c.audioUrl].filter(Boolean).length;
  if (!ask) return <button className="gcap__rm" onClick={() => setAsk(true)} aria-label={`Remove ${captureLabel(c.type)} by ${c.by}, ${new Date(c.at).toLocaleString()}`}><Trash2 size={13} /> Remove</button>;
  return (
    <div className="gcap__confirm" role="alertdialog" aria-label="Confirm removal">
      <p><b>Remove this field record?</b> {captureLabel(c.type)} by {c.by}, {new Date(c.at).toLocaleString()}{c.note ? `: “${c.note.slice(0, 80)}${c.note.length > 80 ? '…' : ''}”` : ''}.</p>
      {c.review === 'approved' && <p className="gwarn">It was approved and changed a map record. That record keeps the evidence and its history notes the removal.</p>}
      {files > 0 && <p className="gsub">{me.isManager ? `Its ${files === 1 ? 'attachment is' : `${files} attachments are`} deleted too.` : 'Its attachment stays stored until a manager cleans it up.'}</p>}
      <p className="gsub">This cannot be undone.</p>
      <div className="gbtns"><Button size="sm" variant="danger" onClick={() => { setAsk(false); onRemove(c); }}>Remove field record</Button><Button size="sm" onClick={() => setAsk(false)}>Keep</Button></div>
    </div>
  );
}

export function CapturePanel({ projects, features, captures, draft, setDraft, picking, setPicking, onSubmit, onFocus, canReview, me, onRemove }: {
  projects: Project[]; features: GisFeature[]; captures: FieldCapture[]; draft: CaptureDraft; setDraft: (d: CaptureDraft) => void;
  picking: Pick; setPicking: (p: Pick) => void; canReview: boolean;
  onSubmit: (c: Omit<FieldCapture, 'id' | 'companyId' | 'at' | 'by' | 'sync'>) => void; onFocus: (c: FieldCapture) => void;
  me: { id: string; isManager: boolean }; onRemove: (c: FieldCapture) => void;
}) {
  const [type, setType] = useState<CaptureType>('progress');
  const [note, setNote] = useState('');
  const [val, setVal] = useState(''); const [unit, setUnit] = useState('ft');
  const [depth, setDepth] = useState(''); const [depthUnit, setDepthUnit] = useState<'ft' | 'in' | 'm'>('ft'); const [depthMethod, setDepthMethod] = useState<'exposed' | 'locator' | 'probe'>('exposed');
  const [file, setFile] = useState<File | null>(null);
  const [acc, setAcc] = useState<number | undefined>();
  const [assetLayer, setAssetLayer] = useState<LayerId>('handhole'); const [assetName, setAssetName] = useState('');
  const [status, setStatus] = useState<ConstructionStatus | ''>('');
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const voice = useRecorder();
  const uploader = useUploader('captures');
  const linked = features.find((f) => f.id === draft.featureId);
  const needsFeature = ['progress', 'asbuilt', 'damage'].includes(type);
  const wantsPath = type === 'progress' || type === 'asbuilt';

  const locate = (addToPath = false) => {
    if (!navigator.geolocation) { setMsg('This device cannot provide GPS.'); return; }
    setMsg('Getting your position…');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const pos: LatLng = [p.coords.latitude, p.coords.longitude];
        setAcc(p.coords.accuracy);
        if (addToPath) setDraft({ ...draft, path: [...(draft.path ?? []), pos], positionSource: 'device_gps' });
        else setDraft({ ...draft, position: pos, positionSource: 'device_gps' });
        setMsg(`Position recorded (accuracy about ${Math.round(p.coords.accuracy)} m${p.coords.accuracy > 10 ? ': low accuracy, consider waiting for a better fix' : ''}).`);
      },
      (e) => setMsg(e.code === 1 ? 'Location permission was denied. Pick the point on the map instead.' : 'Could not get a position. Pick the point on the map instead.'),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  };

  const toM = (v: string, u: string) => (u === 'ft' ? Number(v) / 3.2808 : u === 'in' ? Number(v) / 39.37 : Number(v));
  const reset = () => { setNote(''); setVal(''); setDepth(''); setFile(null); setAssetName(''); setStatus(''); voice.clear(); setErr(''); setDraft({ projectId: draft.projectId }); };

  const submit = async () => {
    setErr('');
    if (needsFeature && !draft.featureId) return setErr('Choose the route, bore or asset this is about.');
    if (type === 'progress' && !status && !(draft.path?.length)) return setErr('Report a status or record the installed path.');
    if (type === 'asbuilt' && (draft.path?.length ?? 0) < 2) return setErr('Record at least two points of the as-built path.');
    if ((type === 'photo' || type === 'video') && !file) return setErr(`Choose a ${type}.`);
    if (type === 'voice' && !voice.blob) return setErr('Record a voice note first.');
    if (type === 'measurement' && !(parseFloat(val) >= 0)) return setErr('Enter a measurement value.');
    if (type === 'depth' && !(parseFloat(depth) >= 0)) return setErr('Enter the depth.');
    if (type === 'depth' && !draft.featureId && !draft.position) return setErr('Link the depth to an asset, or set its location.');
    if (['note', 'discovery', 'damage'].includes(type) && !note.trim()) return setErr('Describe what you found or observed.');
    if (['gps', 'discovery', 'asset'].includes(type) && !draft.position) return setErr('Set the location first (GPS or pick on the map).');
    let photoUrl: string | undefined, videoUrl: string | undefined, audioUrl: string | undefined;
    if (file) { const [u] = await uploader.upload([file]); if (!u) return; if (type === 'video') videoUrl = u; else photoUrl = u; }
    if (voice.blob) { const [u] = await uploader.upload([new File([voice.blob], `voice-${Date.now()}.mp4`, { type: 'video/mp4' })]); if (!u) return; audioUrl = u; }
    onSubmit({
      type, projectId: draft.projectId, featureId: draft.featureId, position: draft.position ?? (draft.path?.length ? draft.path[draft.path.length - 1] : undefined),
      positionSource: draft.positionSource, accuracyM: draft.positionSource === 'device_gps' ? acc : undefined, note: note.trim(),
      measurement: type === 'measurement' ? { value: parseFloat(val), unit } : undefined,
      depthM: type === 'depth' || ((type === 'discovery' || type === 'asset') && depth) ? toM(depth, depthUnit) : undefined,
      depthMethod: type === 'depth' || depth ? depthMethod : undefined,
      path: wantsPath ? draft.path : undefined,
      photoUrl, photoName: type === 'photo' ? file?.name : undefined, videoUrl, audioUrl,
      assetLayer: type === 'asset' || type === 'discovery' ? assetLayer : undefined, assetName: type === 'asset' ? assetName.trim() || undefined : undefined,
      reportedStatus: type === 'progress' && status ? status : undefined,
    });
    reset(); setMsg(canReview ? 'Saved. It is waiting in the review queue.' : 'Saved. A reviewer will approve it before the map records change.');
  };

  const mine = captures.slice(0, 15);
  return (
    <div className="gstack gcap">
      <label className="gfield">What are you recording?
        <select className="select gcap__type" value={type} onChange={(e) => { setType(e.target.value as CaptureType); setErr(''); }}>{CAPTURE_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
        <span className="gsub">{CAPTURE_TYPES.find((t) => t.id === type)!.hint}</span>
      </label>
      {projects.length > 0 && (<label className="gfield">Project<select className="select" value={draft.projectId ?? ''} onChange={(e) => setDraft({ ...draft, projectId: e.target.value || undefined })}><option value="">No project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>)}
      {type !== 'asset' && type !== 'discovery' && (
        <label className="gfield">About {needsFeature ? '*' : '(optional)'}
          <select className="select" value={draft.featureId ?? ''} onChange={(e) => setDraft({ ...draft, featureId: e.target.value || undefined })}>
            <option value="">{needsFeature ? 'Choose a route, bore or asset' : 'Not linked to a record'}</option>
            {features.filter((f) => !draft.projectId || f.projectId === draft.projectId).filter((f) => !wantsPath || f.geometry.kind === 'line').slice(0, 500).map((f) => <option key={f.id} value={f.id}>{f.name} · {f.label}</option>)}
          </select>
          {linked && <span className="gsub">Linked to {linked.name}. Tip: select a record on the map and choose “Add field record”.</span>}
        </label>
      )}

      {(type === 'asset' || type === 'discovery') && (
        <div className="gform__row">
          <label className="gfield">{type === 'asset' ? 'Asset type' : 'What was found'}<select className="select" value={assetLayer} onChange={(e) => setAssetLayer(e.target.value as LayerId)}>{LAYERS.filter((l) => (type === 'asset' ? l.geometry === 'point' && !l.thirdParty && l.id !== 'captures' : l.thirdParty)).map((l) => <option key={l.id} value={l.id}>{l.noun}</option>)}</select></label>
          {type === 'asset' && <label className="gfield">Asset ID (optional)<input className="input" value={assetName} onChange={(e) => setAssetName(e.target.value)} placeholder="e.g. HH-0142" /></label>}
        </div>
      )}

      {type === 'progress' && (
        <label className="gfield">Status you are reporting
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value as ConstructionStatus)}><option value="">No status change</option>{CONSTRUCTION_ORDER.filter((s) => s !== 'field_verified').map((s) => <option key={s} value={s}>{CONSTRUCTION[s].label}</option>)}</select>
          <span className="gsub">A reviewer approves it before the map changes. Field verified is set by a reviewer only.</span>
        </label>
      )}

      {wantsPath ? (
        <div>
          <p className="gfield__l">{type === 'asbuilt' ? 'As-built path' : 'Installed path (optional)'}</p>
          <div className="gbtns">
            <Button size="sm" icon={<LocateFixed size={14} />} onClick={() => locate(true)}>Add my GPS position</Button>
            <Button size="sm" icon={<MapPin size={14} />} variant={picking === 'path' ? 'primary' : 'secondary'} onClick={() => setPicking(picking === 'path' ? false : 'path')}>{picking === 'path' ? 'Tap the map… (done)' : 'Tap points on map'}</Button>
            {(draft.path?.length ?? 0) > 0 && <Button size="sm" icon={<Trash2 size={14} />} onClick={() => setDraft({ ...draft, path: [] })}>Clear</Button>}
          </div>
          <p className="gsub" role="status">{draft.path?.length ? `${draft.path.length} point${draft.path.length > 1 ? 's' : ''} recorded.` : 'No points yet.'} {msg}</p>
        </div>
      ) : (
        <div>
          <p className="gfield__l">Location {draft.featureId && !draft.position && <Badge>uses the linked record</Badge>}</p>
          <div className="gbtns">
            <Button size="sm" icon={<LocateFixed size={14} />} onClick={() => locate(false)}>Use my GPS</Button>
            <Button size="sm" icon={<MapPin size={14} />} variant={picking === 'point' ? 'primary' : 'secondary'} onClick={() => setPicking(picking === 'point' ? false : 'point')}>{picking === 'point' ? 'Tap the map…' : 'Pick on map'}</Button>
          </div>
          <p className="gsub" role="status">{draft.position ? `${draft.position[0].toFixed(6)}, ${draft.position[1].toFixed(6)}${draft.positionSource === 'map_pick' ? ' (picked on map)' : typeof acc === 'number' ? ` (±${Math.round(acc)} m)` : ''}` : 'No location set.'} {msg}</p>
        </div>
      )}

      {(type === 'depth' || type === 'discovery' || type === 'asset') && (
        <div className="gform__row">
          <label className="gfield">Depth to top{type === 'depth' ? ' *' : ''}<input className="input" inputMode="decimal" value={depth} onChange={(e) => setDepth(e.target.value)} /></label>
          <label className="gfield">Unit<select className="select" value={depthUnit} onChange={(e) => setDepthUnit(e.target.value as 'ft')}><option value="ft">ft</option><option value="in">in</option><option value="m">m</option></select></label>
          <label className="gfield">How measured<select className="select" value={depthMethod} onChange={(e) => setDepthMethod(e.target.value as 'exposed')}><option value="exposed">At exposure (tape)</option><option value="locator">Locator reading</option><option value="probe">Probe</option></select></label>
        </div>
      )}
      {type === 'measurement' && (
        <div className="gform__row"><label className="gfield">Value<input className="input" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} /></label>
          <label className="gfield">Unit<select className="select" value={unit} onChange={(e) => setUnit(e.target.value)}><option>ft</option><option>in</option><option>m</option><option>dB</option><option>psi</option></select></label></div>
      )}
      {type === 'photo' && <label className="gfile"><Camera size={18} /> {file ? file.name : 'Take or choose a photo'}<input type="file" accept="image/*" capture="environment" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>}
      {type === 'video' && <label className="gfile"><Video size={18} /> {file ? file.name : 'Record or choose a video (MP4/MOV, up to 25 MB)'}<input type="file" accept="video/mp4,video/quicktime" capture="environment" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>}
      {type === 'voice' && (
        <div className="gvoice">
          {voice.recording ? <Button variant="danger" icon={<Square size={14} />} onClick={voice.stop}>Stop ({voice.secs}s)</Button> : <Button icon={<Mic size={14} />} onClick={voice.start}>{voice.blob ? 'Record again' : 'Record voice note'}</Button>}
          {voice.blob && <audio controls src={URL.createObjectURL(voice.blob)} />}
          {voice.err && <p className="gerr" role="alert">{voice.err}</p>}
          <span className="gsub">Up to 3 minutes.</span>
        </div>
      )}
      <label className="gfield">{['discovery', 'damage'].includes(type) ? 'What happened? *' : type === 'note' ? 'Observation *' : 'Notes'}<textarea className="textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {type === 'discovery' && <p className="gwarn">Stop work near the discovery and follow your company procedure for unexpected utilities. This report is saved as unverified until a reviewer approves it.</p>}
      {err && <p className="gerr" role="alert">{err}</p>}
      {uploader.error && <p className="gerr" role="alert">{uploader.error}</p>}
      <Button variant="primary" className="gcap__save" disabled={uploader.busy} onClick={submit}>{uploader.busy ? 'Uploading…' : 'Save field record'}</Button>
      <p className="gsub">Saved with your name and the time, and queued if you are offline. Photos, video and voice notes need a connection to upload.</p>

      <div>
        <h4 className="gh">Recent field records</h4>
        {mine.length === 0 ? <p className="gsub">Nothing captured yet.</p> : (
          <ul className="gplain">{mine.map((c) => (
            <li key={c.id}>
              <b>{captureLabel(c.type)}</b> · {c.by} · {timeAgo(c.at)} <Badge tone={c.review === 'approved' ? 'success' : c.review === 'rejected' ? 'neutral' : 'warning'}>{c.review ?? 'pending'}</Badge>
              {c.note && <span className="gsub block">{c.note}</span>}
              <span className="grow-row">{(c.position || c.path?.length) && <button className="glink" onClick={() => onFocus(c)}>Show on map</button>}<RemoveCapture c={c} me={me} onRemove={onRemove} /></span>
            </li>
          ))}</ul>
        )}
      </div>
    </div>
  );
}
