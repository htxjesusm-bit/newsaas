import { isCompanyType } from '@/core/gis/companyType';
import type { Company, DashboardData, Membership, User } from './types';
import { companyCase, personCase, placeCase } from '@/core/text/case';
import type { Repository } from './repository';
import type { Role } from '@/core/auth/permissions';
import { sb } from '@/core/auth/supabase';
import { fromRows, type Row } from './collections';
import { RejectedError, type Transport } from './sync';

/** A new company starts with no records. */
export const emptyDashboard = (): DashboardData => ({
  projects: [], plans: {},
  gis: { features: [], captures: [], views: [], imports: [] },
  fiber: { cables: [], nodes: [], splices: [], strands: [], tests: [] },
  ops: { workOrders: [], reports: [], issues: [], logs: [] },
  resources: { materials: [], requests: [] },
  ai: { reviews: [], rules: [], activity: [] },
  staff: [], deadlines: [], crews: [], tasks: [], alerts: [], shortages: [], approvals: [],
});

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';

/** The signed-in user as the saved session names them. The database checks the session itself on every read. */
async function sessionUser() {
  const { data } = await sb().auth.getSession();
  if (!data.session?.user) throw new Error('Your session has expired. Please sign in again.');
  return data.session.user;
}
/** A slow server is named as such, so nobody looks for the fault in their own connection. */
const reason = (message: string, otherwise: string) => (/abort|time(d )?-?out/i.test(message) ? 'Ractify is taking too long to answer. Please try again in a minute.' : otherwise);

/**
 * Reads the signed-in user's profile and memberships. Row-level security guarantees a user only
 * ever receives companies they belong to; companyId is still passed explicitly for defense in depth.
 */
export const supabaseRepository: Repository = {
  isLocal: false,
  async currentUserId() { return (await sessionUser()).id; },
  async getCurrentUser(): Promise<User> {
    const user = await sessionUser();
    const { data: p } = await sb().from('profiles').select('first_name,last_name').eq('user_id', user.id).maybeSingle();
    // Displayed (and stamped on records) with smart capitalization; the stored profile is not rewritten.
    const name = personCase([p?.first_name, p?.last_name].filter(Boolean).join(' ')) || user.email || 'User';
    return { id: user.id, name, email: user.email ?? '' };
  },
  async listMemberships(userId) {
    const { data, error } = await sb().from('company_members').select('company_id, role, companies(id, name, logo_url, settings)').eq('user_id', userId);
    if (error) throw new Error(reason(error.message, 'Could not load your companies.'));
    return (data ?? []).flatMap((row) => {
      const c = (Array.isArray(row.companies) ? row.companies[0] : row.companies) as { id: string; name: string; logo_url: string | null; settings: { location?: string; companyType?: string } | null } | null;
      if (!c) return [];
      // Shown with smart capitalization (new names are already saved that way); the stored row is not rewritten.
      const name = companyCase(c.name);
      const company: Company = { id: c.id, name, logoUrl: c.logo_url ?? undefined, location: placeCase(c.settings?.location ?? ''), accentInitials: initials(name), companyType: isCompanyType(c.settings?.companyType) ? c.settings.companyType : undefined };
      const m: Membership = { userId, companyId: c.id, role: row.role as Role };
      return [{ ...m, company }];
    });
  },
  /** Loads every record the user may read for this company (RLS filters by tenant, role and subscription). */
  async getDashboard(companyId) {
    const rows: Row[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb().from('company_records').select('collection, id, data').eq('company_id', companyId)
        .order('collection').order('id').range(from, from + PAGE - 1);
      if (error) throw new Error(reason(error.message, 'Could not load company records. Check your connection and try again.'));
      rows.push(...(data as Row[]));
      if (!data || data.length < PAGE) break;
    }
    return fromRows(emptyDashboard(), rows);
  },
};

const PAGE = 1000;

/** Postgres error codes mean the server refused the change; anything else is treated as a connectivity problem and retried. */
function classify(e: { code?: string; message: string }): Error {
  if (!e.code) return new Error(e.message);
  if (e.code === '42501') return new RejectedError(e.message.includes('row-level security') ? 'Your role does not allow this change, or the subscription is inactive.' : e.message);
  return new RejectedError(`The server rejected a change: ${e.message}`);
}

/** Writes rows to company_records for one company. */
export function supabaseTransport(companyId: string): Transport {
  return {
    async upsert(rows) {
      const { error } = await sb().from('company_records')
        .upsert(rows.map((r) => ({ company_id: companyId, collection: r.collection, id: r.id, data: r.data })), { onConflict: 'company_id,collection,id' });
      if (error) throw classify(error);
    },
    async remove(collection, ids) {
      const { error } = await sb().from('company_records').delete().eq('company_id', companyId).eq('collection', collection).in('id', ids);
      if (error) throw classify(error);
    },
  };
}
