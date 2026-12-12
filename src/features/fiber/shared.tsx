import { useUploader } from '@/core/files/storage';
import { useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Paperclip } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import type { Cable, NetNode, RecordStatus } from '@/core/fiber/types';
import { FIBER_COLORS, strandColor, tubeColor, tubeOf } from '@/core/fiber/logic';

export const RECORDS_NOTE = 'Records show what your team entered or imported. Test values are recorded as reported and are not certifications.';

export const RECORD: Record<RecordStatus, { label: string; tone: 'success' | 'warning' | 'danger'; help: string }> = {
  verified: { label: 'Verified record', tone: 'success', help: 'A person confirmed this record against the field or source documents.' },
  unconfirmed: { label: 'Unconfirmed', tone: 'warning', help: 'Entered from design or records. Not yet confirmed in the field.' },
  incomplete: { label: 'Incomplete', tone: 'danger', help: 'Key information is missing.' },
};
export const RecordBadge = ({ r }: { r: RecordStatus }) => <span title={RECORD[r].help}><Badge tone={RECORD[r].tone} dot>{RECORD[r].label}</Badge></span>;

export const CABLE_STATUS: Record<Cable['status'], { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' }> = {
  planned: { label: 'Planned', tone: 'neutral' }, installing: { label: 'Installing', tone: 'warning' }, installed: { label: 'Installed', tone: 'info' },
  in_service: { label: 'In service', tone: 'success' }, retired: { label: 'Retired', tone: 'neutral' },
};
export const NODE_STATUS: Record<NetNode['status'], string> = { planned: 'Planned', installed: 'Installed', spliced: 'Spliced', tested: 'Tested', in_service: 'In service' };
export const NODE_KIND: Record<NetNode['kind'], string> = { closure: 'Splice closure', cabinet: 'Cabinet', splitter: 'Splitter', hub: 'Hub / headend' };
export const CableStatusBadge = ({ s }: { s: Cable['status'] }) => <Badge tone={CABLE_STATUS[s].tone}>{CABLE_STATUS[s].label}</Badge>;

export function Swatch({ n, size = 12 }: { n: number; size?: number }) {
  const c = strandColor(n);
  return <span className="fb-swatch" title={`Fiber ${n}: ${c.name}`} style={{ width: size, height: size, background: c.hex }} aria-hidden />;
}
export function TubeSwatch({ n }: { n: number }) {
  const t = tubeColor(tubeOf(n));
  return <span className="fb-swatch fb-swatch--tube" title={`Tube ${tubeOf(n)}: ${t.name}`} style={{ background: t.hex }} aria-hidden />;
}
export function ColorKey() {
  return (
    <ol className="fb-key" aria-label="12-color fiber sequence">
      {FIBER_COLORS.map((c, i) => <li key={c.name}><span className="fb-swatch" style={{ background: c.hex }} aria-hidden />{i + 1} {c.name}</li>)}
    </ol>
  );
}

export const mapLink = (project: string | undefined, names: string[]) =>
  `/mapping?${project ? `project=${project}&` : ''}highlight=${encodeURIComponent(names.join(','))}`;

export function MapLink({ project, names, children }: { project?: string; names: string[]; children: ReactNode }) {
  if (!names.length) return <span className="sub">Not on the map yet</span>;
  return <Link className="link" to={mapLink(project, names)}>{children}</Link>;
}

/** Uploads photos to company file storage and returns their stored references. */
export function PhotoPicker({ onPick, folder = 'photos' }: { onPick: (refs: string[]) => void; folder?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const { upload, busy, error } = useUploader(folder);
  return (
    <>
      <input ref={ref} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void upload(files).then((r) => { if (r.length) onPick(r); }); }} />
      <button type="button" className="btn btn--secondary btn--sm" disabled={busy} onClick={() => ref.current?.click()}><Paperclip size={14} /> {busy ? 'Uploading…' : 'Add photos'}</button>
      {error && <span className="field__error" role="alert">{error}</span>}
    </>
  );
}
