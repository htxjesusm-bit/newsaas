import { authConfigured, sb } from '@/core/auth/supabase';
import type { MapFilters } from '@/core/gis/filters';
import type { LayerId } from '@/core/gis/types';
import type { BaseMapId } from '@/config/map';

/**
 * A user's map choices for one company: layers on, filters and basemap. Kept with the user's account (Supabase Auth
 * user metadata, per company id), so they follow the user to every device and survive sign-out; a copy in this
 * browser makes the map open with them before the account answers. Without sign-in (local test mode) only the
 * browser copy exists.
 */
export interface MapPrefs { v: 1; layers?: LayerId[]; filters?: MapFilters; base?: BaseMapId; at: string }

const localKey = (companyId: string, userId: string) => `gis.prefs.${userId}.${companyId}`;

export function localMapPrefs(companyId: string, userId: string): MapPrefs | null {
  try { const p = JSON.parse(localStorage.getItem(localKey(companyId, userId)) ?? 'null'); return p?.v === 1 ? p : null; } catch { return null; }
}

/** The account copy (or null when none is saved or the account cannot be reached). */
export async function accountMapPrefs(companyId: string): Promise<MapPrefs | null> {
  if (!authConfigured) return null;
  const { data, error } = await sb().auth.getUser();
  if (error || !data.user) return null;
  const p = (data.user.user_metadata?.mapPrefs as Record<string, MapPrefs> | undefined)?.[companyId];
  return p?.v === 1 ? p : null;
}

let timer: ReturnType<typeof setTimeout> | undefined;
let queued: { companyId: string; prefs: MapPrefs } | null = null;

async function flush() {
  const q = queued; queued = null;
  if (!q || !authConfigured) return;
  const { data } = await sb().auth.getUser();
  if (!data.user) return;
  const all = { ...((data.user.user_metadata?.mapPrefs as Record<string, MapPrefs> | undefined) ?? {}), [q.companyId]: q.prefs };
  const { error } = await sb().auth.updateUser({ data: { mapPrefs: all } });
  if (error) console.warn('[map-prefs] not saved to the account:', error.message);
}

/** Saves now to this browser and, a moment later (batched), to the account. */
export function saveMapPrefs(companyId: string, userId: string, prefs: Omit<MapPrefs, 'v' | 'at'>) {
  const p: MapPrefs = { v: 1, ...prefs, at: new Date().toISOString() };
  try { localStorage.setItem(localKey(companyId, userId), JSON.stringify(p)); } catch { /* storage blocked */ }
  queued = { companyId, prefs: p };
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), 1500);
}

/** Sends a pending save right away (page hide / sign-out). */
export function flushMapPrefs() { clearTimeout(timer); return flush(); }
