import { sb } from '@/core/auth/supabase';

export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const checkLogo = (f: File) => (!LOGO_TYPES.includes(f.type) ? 'Logo must be a PNG, JPEG or WebP image.' : f.size > 2_000_000 ? 'Logo must be under 2 MB.' : null);

/** Uploads to the company's own folder; storage policy only permits owners/admins of that company. */
export async function uploadLogo(companyId: string, file: File): Promise<string> {
  const path = `${companyId}/logo-${Date.now()}.${file.type.split('/')[1]}`;
  const up = await sb().storage.from('company-logos').upload(path, file, { contentType: file.type, upsert: true });
  if (up.error) throw new Error('Logo upload failed. Check that the company-logos storage bucket exists.');
  const url = sb().storage.from('company-logos').getPublicUrl(path).data.publicUrl;
  const { error } = await sb().from('companies').update({ logo_url: url }).eq('id', companyId);
  if (error) throw new Error('Could not save the logo.');
  return url;
}
