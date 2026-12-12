/**
 * Data-access boundary. UI code talks to this interface only; it never imports demo
 * data directly. Replace `demoRepository` with an API-backed implementation when a
 * backend exists. Every method is scoped by companyId to enforce tenant isolation.
 */
import type { Company, DashboardData, Membership, User } from './types';
import { DEMO_COMPANIES, DEMO_DASHBOARDS, DEMO_MEMBERSHIPS, DEMO_USER } from './demoData';

export interface Repository {
  isDemo: boolean;
  getCurrentUser(): Promise<User>;
  listMemberships(userId: string): Promise<Array<Membership & { company: Company }>>;
  getDashboard(companyId: string): Promise<DashboardData>;
}

const clone = <T,>(v: T): T => structuredClone(v);

export const demoRepository: Repository = {
  isDemo: true,
  async getCurrentUser() {
    return clone(DEMO_USER);
  },
  async listMemberships(userId) {
    return DEMO_MEMBERSHIPS.filter((m) => m.userId === userId).map((m) => ({
      ...m,
      company: clone(DEMO_COMPANIES.find((c) => c.id === m.companyId)!),
    }));
  },
  async getDashboard(companyId) {
    const data = DEMO_DASHBOARDS[companyId];
    if (!data) throw new Error(`Unknown company: ${companyId}`);
    return clone(data);
  },
};
