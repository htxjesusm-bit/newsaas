/**
 * Role-based permission model. This is the client-side contract only: it drives
 * what the UI shows. It is NOT a security boundary. Real enforcement must happen
 * on the server once a backend exists.
 */
export type Role = 'owner' | 'admin' | 'project_manager' | 'engineer' | 'foreman' | 'crew' | 'viewer';

export type Permission =
  | 'dashboard.view'
  | 'finance.view'
  | 'approvals.decide'
  | 'projects.manage'
  | 'company.settings'
  | 'field.submit';

const ALL: Permission[] = ['dashboard.view', 'finance.view', 'approvals.decide', 'projects.manage', 'company.settings', 'field.submit'];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  owner: ALL,
  admin: ALL,
  project_manager: ['dashboard.view', 'finance.view', 'approvals.decide', 'projects.manage', 'field.submit'],
  engineer: ['dashboard.view', 'field.submit'],
  foreman: ['dashboard.view', 'projects.manage', 'field.submit'],
  crew: ['dashboard.view', 'field.submit'],
  viewer: ['dashboard.view'],
};

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Owner', admin: 'Administrator', project_manager: 'Project Manager', engineer: 'Engineer',
  foreman: 'Foreman', crew: 'Field Employee', viewer: 'Viewer',
};

export const can = (role: Role, permission: Permission) => ROLE_PERMISSIONS[role].includes(permission);

export const ROLES: Role[] = ['owner', 'admin', 'project_manager', 'engineer', 'foreman', 'crew', 'viewer'];
