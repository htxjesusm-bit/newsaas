/**
 * Data-access boundary. UI code talks to this interface only. `supabaseRepository` is the only
 * implementation used by real deployments. `localTestRepository` is an EMPTY in-browser workspace used
 * solely by automated browser tests in development builds (see config/runtime.ts); it contains no sample data.
 */
import type { Company, DashboardData, Membership, User } from './types';
import { emptyDashboard } from './supabaseRepository';

export interface Repository {
  /** True only for the local automated-test workspace: nothing is saved to a server. */
  isLocal: boolean;
  getCurrentUser(): Promise<User>;
  listMemberships(userId: string): Promise<Array<Membership & { company: Company }>>;
  getDashboard(companyId: string): Promise<DashboardData>;
}

const TEST_USER: User = { id: 'local-user', name: 'Test Owner', email: 'owner@test.invalid' };
const TEST_COMPANY: Company = { id: 'local-company', name: 'Test Workspace', location: '', accentInitials: 'TW' };

export const localTestRepository: Repository = {
  isLocal: true,
  async getCurrentUser() { return structuredClone(TEST_USER); },
  async listMemberships(userId) {
    return [{ userId, companyId: TEST_COMPANY.id, role: 'owner', company: structuredClone(TEST_COMPANY) }];
  },
  async getDashboard() { return emptyDashboard(); },
};
