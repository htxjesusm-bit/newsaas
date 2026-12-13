import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { FileLink, StoredImage } from '@/core/files/storage';
import { approvalEffect } from '@/core/gis/review';
import type { FieldCapture, GisFeature } from '@/core/gis/types';
import { timeAgo } from '@/core/format';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { captureLabel } from './CapturePanel';

export function ReviewPanel({ captures, features, canReview, reviewer, onApprove, onReject, onFocus }: {
  captures: FieldCapture[]; features: GisFeature[]; canReview: boolean; reviewer: string;
  onApprove: (c: FieldCapture, note: string) => void; onReject: (c: FieldCapture, note: string) => void; onFocus: (c: FieldCapture) => void;
}) {
  const [tab, setTab] = useState<'pending' | 'done'>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const pending = captures.filter((c) => (c.review ?? 'pending') === 'pending');
  const done = captures.filter((c) => c.review && c.review !== 'pending');
  const list = tab === 'pending' ? pending : done;
  return (
    <div className="gstack">
      <div className="gseg" role="group" aria-label="Review queue">
        <button className={tab === 'pending' ? 'is-on' : ''} aria-pressed={tab === 'pending'} onClick={() => setTab('pending')}>Waiting ({pending.length})</button>
        <button className={tab === 'done' ? 'is-on' : ''} aria-pressed={tab === 'done'} onClick={() => setTab('done')}>Reviewed ({done.length})</button>
      </div>
      {!canReview && <p className="gnote">Project managers, admins and owners approve field records. You can see the queue but not approve.</p>}
      {list.length === 0 ? <p className="gempty">{tab === 'pending' ? 'Nothing waiting for review.' : 'No reviewed field records yet.'}</p> : (
        <ul className="greview">{list.map((c) => {
          const f = features.find((x) => x.id === c.featureId);
          const eff = approvalEffect(c, f, reviewer, new Date().toISOString());
          return (
            <li key={c.id} className="greview__i">
              <div className="ghead-row"><b>{captureLabel(c.type)}</b><Badge tone={c.review === 'approved' ? 'success' : c.review === 'rejected' ? 'neutral' : 'warning'}>{c.review ?? 'pending'}</Badge></div>
              <p className="gsub">{c.by} · {timeAgo(c.at)}{f ? ` · ${f.name}` : ''}{typeof c.accuracyM === 'number' ? ` · GPS ±${Math.round(c.accuracyM)} m` : c.positionSource === 'map_pick' ? ' · picked on map' : ''}</p>
              {c.note && <p>{c.note}</p>}
              {c.reportedStatus && <p className="gsub">Reported status: <b>{c.reportedStatus.replace('_', ' ')}</b></p>}
              {typeof c.depthM === 'number' && <p className="gsub">Depth {(c.depthM * 3.2808).toFixed(2)} ft ({c.depthMethod ?? 'method not stated'})</p>}
              {c.measurement && <p className="gsub">Measurement {c.measurement.value} {c.measurement.unit}</p>}
              <div className="gthumbs">
                {c.photoUrl && <FileLink src={c.photoUrl} className=""><StoredImage src={c.photoUrl} alt={c.photoName ?? 'Field photo'} /></FileLink>}
                {c.videoUrl && <FileLink src={c.videoUrl} className="gthumb-file">Video</FileLink>}
                {c.audioUrl && <FileLink src={c.audioUrl} className="gthumb-file">Voice note</FileLink>}
              </div>
              {(c.position || c.path?.length) && <button className="glink" onClick={() => onFocus(c)}>Show on map</button>}
              {(c.review ?? 'pending') === 'pending' ? (
                <>
                  <div className="gcard"><p className="gsub"><b>If approved:</b></p><ul className="gplain">{eff.summary.map((s, i) => <li key={i}>{s}</li>)}</ul></div>
                  {canReview && (
                    <>
                      <input className="input" placeholder="Review note (required to reject)" value={notes[c.id] ?? ''} onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })} aria-label="Review note" />
                      <div className="gbtns">
                        <Button size="sm" variant="primary" icon={<Check size={14} />} onClick={() => onApprove(c, notes[c.id] ?? '')}>Approve</Button>
                        <Button size="sm" icon={<X size={14} />} disabled={!(notes[c.id] ?? '').trim()} onClick={() => onReject(c, notes[c.id]!)}>Reject</Button>
                      </div>
                    </>
                  )}
                </>
              ) : <p className="gsub">{c.review === 'approved' ? 'Approved' : 'Rejected'} by {c.reviewedBy} {c.reviewedAt ? timeAgo(c.reviewedAt) : ''}{c.reviewNote ? `: ${c.reviewNote}` : ''}</p>}
            </li>
          );
        })}</ul>
      )}
    </div>
  );
}
