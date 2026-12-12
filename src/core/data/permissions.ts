import type { Role } from '@/core/auth/permissions';

/**
 * Client mirror of the database function `collection_roles` (supabase/migrations/*_records_security.sql).
 * The database is the authority; this copy lets the UI explain a rejected save. Parity is tested in
 * supabase/tests/rls.test.ts, so change both together.
 */
const ALL: Role[] = ['owner', 'admin', 'project_manager', 'engineer', 'foreman', 'crew', 'viewer'];
const MANAGERS: Role[] = ['owner', 'admin', 'project_manager'];
const FIELD: Role[] = ['owner', 'admin', 'project_manager', 'engineer', 'foreman', 'crew'];
const FIELD_COLLECTIONS = ['ops.reports', 'ops.issues', 'ops.logs', 'ops.workOrders', 'gis.captures', 'plans', 'tasks', 'alerts', 'ai.reviews', 'ai.activity'];

export function collectionRoles(collection: string, write: boolean): Role[] {
  if (collection.startsWith('finance.')) return MANAGERS;
  if (!write) return ALL;
  if (['approvals', 'ai.rules', 'staff'].includes(collection)) return MANAGERS;
  if (collection.startsWith('fiber.') || collection.startsWith('quality.') || FIELD_COLLECTIONS.includes(collection)) return FIELD;
  return ['owner', 'admin', 'project_manager', 'foreman'];
}

export const canWriteCollection = (role: Role, collection: string) => collectionRoles(collection, true).includes(role);
export const canReadCollection = (role: Role, collection: string) => collectionRoles(collection, false).includes(role);
