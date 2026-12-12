import type { Company, DashboardData, Membership, User } from './types';
import type { Repository } from './repository';
import type { Role } from '@/core/auth/permissions';
import { sb } from '@/core/auth/supabase';

/** A new company starts with no records. Business data tables are a later phase; nothing here is sample data. */
export const emptyDashboard = (): DashboardData => ({
  projects: [], plans: {},
  gis: { features: [], captures: [] },
  fiber: { cables: [], nodes: [], splices: [], strands: [], tests: [] },
  ops: { workOrders: [], reports: [], issues: [], logs: [] },
  resources: { employees: [], crews: [], shifts: [], equipment: [], vehicles: [], materials: [], requests: [] },
  ai: { reviews: [], rules: [], activity: [] },
  staff: [], deadlines: [], crews: [], tasks: [], alerts: [], shortages: [], approvals: [], performance: [],
  backlogUsd: 0, receivablesUsd: 0,
});

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';

/**
 * Reads the signed-in user's profile and memberships. Row-level security guarantees a user only
 * ever receives companies they belong to; companyId is still passed explicitly for defense in depth.
 */
export const supabaseRepository: Repository = {
  isDemo: false,
  async getCurrentUser(): Promise<User> {
    const { data, error } = await sb().auth.getUser();
    if (error || !data.user) throw new Error('Your session has expired. Please sign in again.');
    const { data: p } = await sb().from('profiles').select('first_name,last_name').eq('user_id', data.user.id).maybeSingle();
    const name = [p?.first_name, p?.last_name].filter(Boolean).join(' ') || data.user.email || 'User';
    return { id: data.user.id, name, email: data.user.email ?? '' };
  },
  async listMemberships(userId) {
    const { data, error } = await sb().from('company_members').select('company_id, role, companies(id, name, logo_url, settings)').eq('user_id', userId);
    if (error) throw new Error('Could not load your companies.');
    return (data ?? []).flatMap((row) => {
      const c = (Array.isArray(row.companies) ? row.companies[0] : row.companies) as { id: string; name: string; logo_url: string | null; settings: { location?: string } | null } | null;
      if (!c) return [];
      const company: Company = { id: c.id, name: c.name, logoUrl: c.logo_url ?? undefined, location: c.settings?.location ?? '', accentInitials: initials(c.name) };
      const m: Membership = { userId, companyId: c.id, role: row.role as Role };
      return [{ ...m, company }];
    });
  },
  async getDashboard() {
    return emptyDashboard();
  },
};
