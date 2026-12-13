import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { sb } from '@/core/auth/supabase';
import { useSession } from '@/core/company/SessionProvider';

/**
 * Company files live in the private `company-files` bucket under `<companyId>/<folder>/…` (storage RLS
 * limits access to members of that company). Records keep a reference `sb://company-files/<path>`, never
 * a public URL; viewing a file asks for a short-lived signed URL.
 * In the local test workspace files become browser-only object URLs.
 */
const BUCKET = 'company-files';
const PREFIX = `sb://${BUCKET}/`;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
const ALLOWED = /^(image\/(png|jpeg|webp|heic|heif)|application\/pdf|text\/(csv|plain)|video\/(mp4|quicktime)|application\/(zip|json|geo\+json|octet-stream|msword|vnd\.ms-excel|vnd\.openxmlformats-officedocument\.(spreadsheetml\.sheet|wordprocessingml\.document)|vnd\.google-earth\.(kml\+xml|kmz)))$/;
const BY_EXT: Record<string, string> = { sor: 'application/octet-stream', kml: 'application/vnd.google-earth.kml+xml', kmz: 'application/vnd.google-earth.kmz', geojson: 'application/geo+json', csv: 'text/csv', heic: 'image/heic' };

export const isStoredRef = (v?: string) => !!v && v.startsWith(PREFIX);

/** Content type to store, or null if the file type is not accepted. Some field formats (.sor, .kml) arrive without a type. */
export function contentTypeFor(file: { name: string; type: string }): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const type = file.type || BY_EXT[ext] || '';
  return ALLOWED.test(type) ? type : null;
}

export function checkFile(file: File): string | null {
  if (file.size > MAX_FILE_BYTES) return `${file.name} is larger than 25 MB.`;
  if (!contentTypeFor(file)) return `${file.name}: this file type is not accepted. Use photos, PDF, Office, CSV, KML/KMZ, GeoJSON, OTDR (.sor) or MP4.`;
  return null;
}

const safeName = (name: string) => name.normalize('NFKD').replace(/[^\w.-]+/g, '_').replace(/_+/g, '_').slice(-80) || 'file';

export async function storeFile(companyId: string, folder: string, file: File): Promise<string> {
  const problem = checkFile(file);
  if (problem) throw new Error(problem);
  const path = `${companyId}/${folder.replace(/[^a-z0-9-]/gi, '')}/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const { error } = await sb().storage.from(BUCKET).upload(path, file, { contentType: contentTypeFor(file)!, upsert: false });
  if (error) throw new Error(/row-level|policy|403/i.test(error.message) ? 'Your role cannot upload files here, or the subscription is inactive.' : `Upload failed: ${error.message}`);
  return PREFIX + path;
}

/** Deletes a stored company file. Resolves false when the role may not delete files (storage policy) or it failed. */
export async function removeStoredFile(ref: string): Promise<boolean> {
  if (!isStoredRef(ref)) return false;
  try {
    const { data, error } = await sb().storage.from(BUCKET).remove([ref.slice(PREFIX.length)]);
    cache.delete(ref);
    return !error && (data?.length ?? 0) > 0;
  } catch { return false; }
}

const cache = new Map<string, { url: string; exp: number }>();

export async function signedUrl(ref: string): Promise<string> {
  if (!isStoredRef(ref)) return ref;
  const hit = cache.get(ref);
  if (hit && hit.exp > Date.now()) return hit.url;
  const { data, error } = await sb().storage.from(BUCKET).createSignedUrl(ref.slice(PREFIX.length), 3600);
  if (error || !data) throw new Error('File unavailable.');
  cache.set(ref, { url: data.signedUrl, exp: Date.now() + 50 * 60_000 });
  return data.signedUrl;
}

export function useFileUrl(ref?: string): { url?: string; failed: boolean } {
  const [state, setState] = useState<{ url?: string; failed: boolean }>(() => ({ url: ref && !isStoredRef(ref) ? ref : undefined, failed: false }));
  useEffect(() => {
    if (!ref) return;
    if (!isStoredRef(ref)) { setState({ url: ref, failed: false }); return; }
    let live = true;
    signedUrl(ref).then((url) => live && setState({ url, failed: false }), () => live && setState({ failed: true }));
    return () => { live = false; };
  }, [ref]);
  return state;
}

export function StoredImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const { url, failed } = useFileUrl(src);
  if (failed) return <span className="sub">Image unavailable</span>;
  return url ? <img src={url} alt={alt} className={className} loading="lazy" /> : <span className="sub" role="status">Loading…</span>;
}

/** Opens a stored file. The signed URL is requested on click so it is always fresh. */
export function FileLink({ src, children, className = 'link', download }: { src: string; children: ReactNode; className?: string; download?: string }) {
  const [err, setErr] = useState(false);
  if (!isStoredRef(src)) return <a className={className} href={src} target="_blank" rel="noreferrer" download={download}>{children}</a>;
  return (
    <a className={className} href="#" onClick={(e) => {
      e.preventDefault();
      const w = window.open('', '_blank');
      signedUrl(src).then((u) => { if (w) { w.opener = null; w.location.href = u; } else window.location.href = u; }, () => { w?.close(); setErr(true); });
    }}>{children}{err && <span className="sub"> (unavailable)</span>}</a>
  );
}

/** Uploads files for the active company. The local test workspace keeps browser-only URLs. */
export function useUploader(folder: string) {
  const { company, isLocal } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upload = useCallback(async (files: File[]): Promise<string[]> => {
    setError(null);
    const bad = files.map(checkFile).find(Boolean);
    if (bad) { setError(bad); return []; }
    if (isLocal) return files.map((f) => URL.createObjectURL(f));
    setBusy(true);
    try { return await Promise.all(files.map((f) => storeFile(company.id, folder, f))); }
    catch (e) { setError(e instanceof Error ? e.message : 'Upload failed.'); return []; }
    finally { setBusy(false); }
  }, [company.id, isLocal, folder]);
  return { upload, busy, error, isLocal };
}
