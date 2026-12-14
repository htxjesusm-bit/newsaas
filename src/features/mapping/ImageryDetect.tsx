import { useState } from 'react';
import { Camera, ExternalLink, Loader2 } from 'lucide-react';
import { api } from '@/features/billing/client';
import { toFeature, type RefOrigin, type RefRecord } from '@/core/gis/reference';
import type { GisFeature } from '@/core/gis/types';

/** What the server's imagery_detect action returns (api/_lib/imagery.ts). */
interface DetectResponse { status: 'ok' | 'needs_license' | 'too_large' | 'error' | 'unsupported_provider'; message?: string; records: RefRecord[]; attribution?: { text: string; url: string } }

export const IMAGERY_ORIGIN: RefOrigin = {
  sourceId: 'imagery:mapillary', layerId: 'mapillary-detections', sourceName: 'Objects detected in street-level imagery', provider: 'Mapillary',
  class: 'community', confidence: 'estimated',
  license: 'Mapillary terms of use: commercial use under §12; data shown with Mapillary attribution and link (§11). Imagery is CC BY-SA.',
  accuracy: 'Not stated. Positions are triangulated from crowd-sourced photos.',
  limitations: 'AI-inferred from photos: something like this may be here. Not a location of record, not verified, no owner or network known. Confirm in the field before relying on it.',
  updated: 'First and last seen dates are per object', homepage: 'https://www.mapillary.com/', attribution: 'Mapillary',
};

/** "Detect poles & junction boxes in this view" from licensed street imagery; explains when no license is set up. */
export function ImageryDetect({ companyId, viewBounds, onResult }: {
  companyId: string; viewBounds: () => [number, number, number, number] | null; onResult: (features: GisFeature[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'info' | 'warn'; text: string } | null>(null);
  const [attr, setAttr] = useState<{ text: string; url: string } | null>(null);
  async function run() {
    const bbox = viewBounds();
    if (!bbox) return;
    setBusy(true); setMsg(null);
    try {
      const r = await api<DetectResponse>('/api/gis/public', { method: 'POST', body: { action: 'imagery_detect', companyId, bbox } });
      if (r.status !== 'ok') { setMsg({ tone: r.status === 'needs_license' ? 'info' : 'warn', text: r.message ?? 'Detection is not available.' }); onResult([]); return; }
      const at = new Date().toISOString();
      const fs = r.records.map((x) => toFeature(x, IMAGERY_ORIGIN, at));
      onResult(fs);
      setAttr(r.attribution ?? null);
      setMsg({ tone: 'info', text: fs.length ? `${fs.length} detected object${fs.length === 1 ? '' : 's'} added (dotted: AI-inferred, not verified).` : 'No poles or junction boxes detected in imagery for this view.' });
    } catch (e) {
      setMsg({ tone: 'warn', text: e instanceof Error ? e.message : 'Detection failed.' });
    } finally { setBusy(false); }
  }
  return (
    <section className="gstack grefsec" aria-label="Detect from imagery">
      <h4 className="gh">Detect from street imagery</h4>
      <p className="gsub">Poles and junction boxes found by object detection in street-level photos. Suggestions only, never a location of record.</p>
      <div className="gbtns">
        <button className="btn btn--secondary btn--sm" onClick={run} disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <Camera size={14} />} Detect in this view</button>
      </div>
      {msg && <p className={msg.tone === 'warn' ? 'gwarn' : 'gsub'} role="status" data-testid="imagery-msg">{msg.text}</p>}
      {attr && <a className="gsub" href={attr.url} target="_blank" rel="noreferrer">{attr.text} <ExternalLink size={11} /></a>}
    </section>
  );
}
