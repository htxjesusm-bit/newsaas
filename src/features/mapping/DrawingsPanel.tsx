/**
 * Drawings: as-builts, plans and permits. Upload to the company's private files, have the AI read what the drawing
 * states (text, scale, coordinate references, utilities, legend), review it, place the drawing on the map with control
 * points a person chooses, then trace records over it with the Draw tool. Every traced record links to the drawing.
 * Nothing here creates a map position by itself: positions come only from the person's control points and tracing.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { FileUp, Loader2, MapPin, PenTool, Trash2 } from 'lucide-react';
import { AiMark } from '@/components/ui/AiMark';
import { Badge } from '@/components/ui/Badge';
import { api } from '@/features/billing/client';
import { storeFile, useFileUrl } from '@/core/files/storage';
import { GeorefError, fitAffine, fitQuality, metersPerPixel } from '@/core/gis/georef';
import type { GisDocument } from '@/core/gis/types';
import type { Project } from '@/core/data/types';

type LatLng = [number, number];
const STATUS: Record<GisDocument['status'], { tone: 'neutral' | 'warning' | 'success' | 'danger'; text: string }> = {
  uploaded: { tone: 'neutral', text: 'Not read yet' }, needs_review: { tone: 'warning', text: 'Read by AI, needs review' },
  reviewed: { tone: 'success', text: 'Reviewed' }, extraction_failed: { tone: 'danger', text: 'Reading failed' },
};
const uid = () => `doc-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const pathOf = (ref: string) => ref.replace(/^sb:\/\/company-files\//, '');

function imageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file); const img = new Image();
    img.onload = () => { res({ width: img.naturalWidth, height: img.naturalHeight }); URL.revokeObjectURL(u); };
    img.onerror = () => { rej(new Error('The image could not be read.')); URL.revokeObjectURL(u); };
    img.src = u;
  });
}

export function DrawingsPanel({ companyId, docs, setDocs, projects, canEdit, aiReady, userName, waitForSave, armMapPick, tracingId, setTracingId, onZoomTo }: {
  companyId: string; docs: GisDocument[]; setDocs: (fn: (d: GisDocument[]) => GisDocument[]) => void; projects: Project[]; canEdit: boolean; aiReady: boolean; userName: string;
  /** Resolves once local changes have reached the server (the server reads the document record). */
  waitForSave: () => Promise<void>;
  /** The next map click goes to this callback instead of the map tools. */
  armMapPick: (cb: ((p: LatLng) => void) | null) => void;
  tracingId: string | null; setTracingId: (id: string | null) => void; onZoomTo: (pts: LatLng[]) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const fileIn = useRef<HTMLInputElement>(null);
  const patch = (id: string, p: Partial<GisDocument>, note?: string) => setDocs((ds) => ds.map((d) => (d.id === id ? { ...d, ...p, ...(p.georef ? { georef: { ...p.georef, by: p.georef.by || userName } } : {}), ...(p.status === 'reviewed' ? { reviewedBy: userName } : {}), history: note ? [...d.history, { at: new Date().toISOString(), by: userName, text: note }].slice(-100) : d.history } : d)));

  const upload = async (file: File) => {
    setErr(''); setBusy('upload');
    try {
      const isImage = /^image\/(png|jpeg|webp)$/.test(file.type);
      if (!isImage && file.type !== 'application/pdf') throw new Error('Use a PDF, PNG, JPEG or WebP drawing.');
      const size = isImage ? await imageSize(file) : null;
      const ref = await storeFile(companyId, 'drawings', file);
      const now = new Date().toISOString();
      const d: GisDocument = {
        id: uid(), title: file.name.replace(/\.[^.]+$/, ''), fileName: file.name, file: ref, path: pathOf(ref), mediaType: file.type, size: file.size,
        uploadedAt: now, uploadedBy: userName, status: 'uploaded', ...(size ? { image: { file: ref, ...size } } : {}), history: [{ at: now, by: userName, text: 'Uploaded.' }],
      };
      setDocs((ds) => [d, ...ds]); setOpen(d.id);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); if (fileIn.current) fileIn.current.value = ''; }
  };

  const extract = async (d: GisDocument) => {
    setErr(''); setBusy(d.id);
    try {
      await waitForSave();
      const r = await api<{ document: GisDocument }>('/api/gis/public', { method: 'POST', body: { action: 'doc_extract', companyId, documentId: d.id } });
      setDocs((ds) => ds.map((x) => (x.id === d.id ? { ...x, ...r.document } : x)));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };

  return (
    <div className="gstack">
      <p className="gsub">Upload as-builts, plans and permits. The AI reads what a drawing states; it never places anything on the map. You place the drawing with control points and trace records over it, and each traced record links back to the drawing.</p>
      {canEdit && <>
        <input ref={fileIn} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
        <button className="btn btn--primary btn--sm" disabled={busy === 'upload'} onClick={() => fileIn.current?.click()}>{busy === 'upload' ? <Loader2 size={14} className="spin" /> : <FileUp size={14} />} Upload drawing</button>
      </>}
      {err && <p className="gwarn" role="alert">{err}</p>}
      {!docs.length && <p className="gsub">No drawings yet.</p>}
      {docs.map((d) => (
        <details key={d.id} className="gcard" open={open === d.id} onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) setOpen(d.id); else if (open === d.id) setOpen(null); }}>
          <summary><strong>{d.title}</strong> <Badge tone={STATUS[d.status].tone}>{STATUS[d.status].text}</Badge>{d.georef && <> <Badge tone="info">On map</Badge></>}</summary>
          {open === d.id && <DocumentDetail d={d} projects={projects} canEdit={canEdit} aiReady={aiReady} busy={busy === d.id} onExtract={() => extract(d)} patch={(p, n) => patch(d.id, p, n)}
            companyId={companyId} armMapPick={armMapPick} tracing={tracingId === d.id} setTracing={(on) => setTracingId(on ? d.id : null)} onZoomTo={onZoomTo}
            onRemove={() => { if (window.confirm('Remove this drawing from the list? Records traced from it keep their link.')) setDocs((ds) => ds.filter((x) => x.id !== d.id)); }} />}
        </details>
      ))}
    </div>
  );
}

function DocumentDetail({ d, projects, canEdit, aiReady, busy, onExtract, patch, companyId, armMapPick, tracing, setTracing, onZoomTo, onRemove }: {
  d: GisDocument; projects: Project[]; canEdit: boolean; aiReady: boolean; busy: boolean; onExtract: () => void; patch: (p: Partial<GisDocument>, note?: string) => void;
  companyId: string; armMapPick: (cb: ((p: LatLng) => void) | null) => void; tracing: boolean; setTracing: (on: boolean) => void; onZoomTo: (pts: LatLng[]) => void; onRemove: () => void;
}) {
  const x = (d.extraction ?? null) as null | Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const [pageErr, setPageErr] = useState('');
  const addPageImage = async (file: File) => {
    setPageErr('');
    try {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Use a PNG, JPEG or WebP image of the sheet.');
      const size = await imageSize(file);
      const ref = await storeFile(companyId, 'drawings', file);
      patch({ image: { file: ref, ...size }, controlPoints: [], georef: undefined }, `Sheet image added (${file.name}) for placing on the map.`);
    } catch (e) { setPageErr((e as Error).message); }
  };
  return (
    <div className="gstack">
      <dl className="gfacts">
        <div><dt>File</dt><dd>{d.fileName} · {(d.size / 1048576).toFixed(1)} MB</dd></div>
        <div><dt>Uploaded</dt><dd>{d.uploadedAt.slice(0, 10)} by {d.uploadedBy}</dd></div>
        {projects.length > 0 && (<div><dt>Project</dt><dd>{canEdit ? <select className="select select--sm" value={d.projectId ?? ''} onChange={(e) => patch({ projectId: e.target.value || undefined })}><option value="">No project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select> : projects.find((p) => p.id === d.projectId)?.name ?? '—'}</dd></div>)}
        {!!d.geoPdfMarkers?.length && <div><dt>GeoPDF data</dt><dd>Embedded georeferencing found ({d.geoPdfMarkers.join(', ')}). It is not applied automatically; use it to choose control points.</dd></div>}
      </dl>
      {canEdit && (
        <div className="gbtns">
          <button className="btn btn--secondary btn--sm" disabled={busy || !aiReady} onClick={onExtract} title={aiReady ? undefined : 'Turn Ractify AI back on in Ractify AI → AI setup'}>{busy ? <Loader2 size={14} className="spin" /> : <AiMark size={14} />} {d.extraction ? 'Read again' : 'Read with AI'}</button>
          {d.status === 'needs_review' && <button className="btn btn--secondary btn--sm" onClick={() => patch({ status: 'reviewed', reviewedAt: new Date().toISOString() }, 'Extraction reviewed against the drawing.')}>Mark reviewed</button>}
          <button className="btn btn--ghost btn--sm" onClick={onRemove}><Trash2 size={14} /> Remove</button>
        </div>
      )}
      {!aiReady && !d.extraction && <p className="gsub">Reading drawings uses the AI assistant, which is off for this company.</p>}
      {busy && <p className="gsub" role="status">Reading the drawing. Large sets can take a minute or two.</p>}
      {d.extractionError && <p className="gwarn">{d.extractionError}</p>}
      {x && <Extraction x={x} />}

      <h4 className="gh">Place on the map</h4>
      {!d.image ? (
        <div className="gstack">
          <p className="gsub">A PDF can't be placed directly. Export the sheet that shows the utilities as a PNG or JPEG and add it here.</p>
          {canEdit && <label className="btn btn--secondary btn--sm"><FileUp size={14} /> Add sheet image<input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) void addPageImage(f); }} /></label>}
          {pageErr && <p className="gwarn">{pageErr}</p>}
        </div>
      ) : <Georeferencer d={d} canEdit={canEdit} patch={patch} armMapPick={armMapPick} onZoomTo={onZoomTo} />}
      {d.georef && canEdit && (
        <button className={`btn btn--sm ${tracing ? 'btn--primary' : 'btn--secondary'}`} onClick={() => setTracing(!tracing)}><PenTool size={14} /> {tracing ? 'Tracing from this drawing (records drawn now link to it)' : 'Trace records over this drawing'}</button>
      )}
      {tracing && <p className="gsub">Open Draw, choose “record”, and trace a line or point over the drawing. Saved records are marked digitized from this drawing, with its placement error.</p>}
      <details className="gsrc__why"><summary>History ({d.history.length})</summary><ul className="gsub">{[...d.history].reverse().map((h, i) => <li key={i}>{h.at.slice(0, 16).replace('T', ' ')} · {h.by}: {h.text}</li>)}</ul></details>
    </div>
  );
}

function Extraction({ x }: { x: Record<string, any> }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const cr = x.coordinate_references ?? {};
  return (
    <div className="gstack">
      <p className="gnote">Read by AI from the drawing. Check every value against the drawing before relying on it.</p>
      <dl className="gfacts">
        <div><dt>Type</dt><dd>{String(x.document_type ?? '').replace(/_/g, ' ')}</dd></div>
        {x.title && <div><dt>Title</dt><dd>{x.title}</dd></div>}
        {x.owner_or_agency && <div><dt>Owner / agency</dt><dd>{x.owner_or_agency}</dd></div>}
        {x.engineer_or_surveyor && <div><dt>Engineer / surveyor</dt><dd>{x.engineer_or_surveyor}</dd></div>}
        {(x.drawing_date || x.as_built_date) && <div><dt>Dates</dt><dd>{[x.drawing_date && `drawn ${x.drawing_date}`, x.as_built_date && `as-built ${x.as_built_date}`].filter(Boolean).join(' · ')}</dd></div>}
        <div><dt>Scale</dt><dd>{x.scale?.not_to_scale ? 'Not to scale' : x.scale?.stated ?? 'Not stated'}{x.scale?.graphic_scale_bar ? ' · scale bar shown' : ''}</dd></div>
        <div><dt>Coordinate system</dt><dd>{[...(cr.coordinate_systems ?? []), ...(cr.datums ?? [])].join(', ') || 'Not stated'}</dd></div>
        <div><dt>Can be placed</dt><dd>{x.georeferencing?.feasible} — {x.georeferencing?.reasons}</dd></div>
      </dl>
      {!!x.utilities?.length && <><h4 className="gh">Utilities shown ({x.utilities.length})</h4>
        <ul className="gsub">{x.utilities.map((u: any, i: number) => <li key={i}><strong>{u.utility_type}</strong> ({u.status}) {u.description}{u.size ? `, ${u.size}` : ''}{u.material ? `, ${u.material}` : ''}{u.depth_or_cover_as_written ? `, depth “${u.depth_or_cover_as_written}”` : ''}</li>)}</ul></>} {/* eslint-disable-line @typescript-eslint/no-explicit-any */}
      {!!x.georeferencing?.candidate_control_points?.length && <><h4 className="gh">Candidate control points</h4>
        <ul className="gsub">{x.georeferencing.candidate_control_points.map((c: any, i: number) => <li key={i}>{c.description}{c.coordinate_text ? ` (“${c.coordinate_text}”)` : ''}{c.page ? `, page ${c.page}` : ''}</li>)}</ul></>} {/* eslint-disable-line @typescript-eslint/no-explicit-any */}
      {!!cr.grid_coordinates?.length && <details className="gsrc__why"><summary>Coordinates as written ({cr.grid_coordinates.length})</summary><ul className="gsub">{cr.grid_coordinates.map((g: any, i: number) => <li key={i}>“{g.quoted_text}”{g.page ? `, page ${g.page}` : ''}</li>)}</ul></details>} {/* eslint-disable-line @typescript-eslint/no-explicit-any */}
      {!!x.uncertainties?.length && <p className="gwarn">Unclear: {x.uncertainties.join('; ')}</p>}
    </div>
  );
}

function Georeferencer({ d, canEdit, patch, armMapPick, onZoomTo }: { d: GisDocument; canEdit: boolean; patch: (p: Partial<GisDocument>, note?: string) => void; armMapPick: (cb: ((p: LatLng) => void) | null) => void; onZoomTo: (pts: LatLng[]) => void }) {
  const { url } = useFileUrl(d.image!.file);
  const [pending, setPending] = useState<[number, number] | null>(null);
  const pts = useMemo(() => d.controlPoints ?? [], [d.controlPoints]);
  const fit = useMemo(() => { try { return pts.length >= 3 ? fitAffine(pts) : null; } catch (e) { return e instanceof GeorefError ? e : null; } }, [pts]);
  useEffect(() => () => armMapPick(null), [armMapPick]);
  const img = d.image!;
  const clickImage = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!canEdit) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px: [number, number] = [Math.round(((e.clientX - r.left) / r.width) * img.width), Math.round(((e.clientY - r.top) / r.height) * img.height)];
    setPending(px);
    armMapPick((at) => {
      patch({ controlPoints: [...pts, { id: `cp${Date.now().toString(36)}`, px, at }], georef: undefined });
      setPending(null); armMapPick(null);
    });
  };
  const save = () => {
    if (!fit || fit instanceof Error) return;
    patch({ georef: { m: fit.m, rmseM: fit.rmseM, points: fit.points, at: new Date().toISOString(), by: '' } }, `Placed on the map with ${fit.points} control points${fit.rmseM === null ? ' (error not checkable)' : `, RMSE ${fit.rmseM.toFixed(2)} m`}.`);
    onZoomTo(pts.map((p) => p.at));
  };
  return (
    <div className="gstack">
      <p className="gsub">Click a spot on the drawing you can also find on the map (a surveyed corner, monument, curb return, manhole), then click the same spot on the map. Add at least four, spread toward the corners.</p>
      <div className="gdoc">
        {url ? <img src={url} alt={`Drawing ${d.title}`} onClick={clickImage} style={{ cursor: canEdit ? 'crosshair' : 'default' }} /> : <p className="gsub">Loading…</p>}
        {pts.map((p, i) => <span key={p.id} className="gdoc__pt" style={{ left: `${(p.px[0] / img.width) * 100}%`, top: `${(p.px[1] / img.height) * 100}%` }}>{i + 1}</span>)}
        {pending && <span className="gdoc__pt gdoc__pt--pending" style={{ left: `${(pending[0] / img.width) * 100}%`, top: `${(pending[1] / img.height) * 100}%` }}>?</span>}
      </div>
      {pending && <p className="gnote"><MapPin size={13} /> Now click the same spot on the map. <button className="btn btn--ghost btn--sm" onClick={() => { setPending(null); armMapPick(null); }}>Cancel</button></p>}
      {!!pts.length && (
        <ol className="gsub">{pts.map((p, i) => (
          <li key={p.id}>Point {i + 1}: {p.at[0].toFixed(6)}, {p.at[1].toFixed(6)}{fit && !(fit instanceof Error) && fit.rmseM !== null ? ` · off by ${fit.residualsM[i].toFixed(2)} m` : ''}
            {canEdit && <button className="btn btn--ghost btn--sm" onClick={() => patch({ controlPoints: pts.filter((x) => x.id !== p.id), georef: undefined })} aria-label={`Remove point ${i + 1}`}><Trash2 size={12} /></button>}</li>
        ))}</ol>
      )}
      {fit instanceof Error && <p className="gwarn">{fit.message}</p>}
      {fit && !(fit instanceof Error) && <>
        <p className={fitQuality(fit).tone === 'danger' ? 'gwarn' : 'gnote'}>{fitQuality(fit).text} Scale: {metersPerPixel(fit, pts[0].at).toFixed(3)} m per drawing pixel.</p>
        {canEdit && <button className="btn btn--primary btn--sm" onClick={save}>{d.georef ? 'Update placement' : 'Place on the map'}</button>}
      </>}
      {d.georef && <p className="gsub">Placed {d.georef.at.slice(0, 10)} with {d.georef.points} points{d.georef.rmseM !== null ? `, RMSE ${d.georef.rmseM.toFixed(2)} m` : ''}. This is how well the chosen points agree, not a survey accuracy.</p>}
    </div>
  );
}
