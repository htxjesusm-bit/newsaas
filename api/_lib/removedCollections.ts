/**
 * Collections of features removed from Ractify on 2026-12-14 (finance including change-order, purchase-order, timesheet
 * and permit-fee approvals; quality and safety; people, crews roster and schedules; equipment and fleet). Their rows stay in company_records untouched (no destructive migration), but
 * no server feature reads them: the AI assistant and the AI search skip them.
 */
const REMOVED = new Set(['approvals', 'resources.employees', 'resources.crews', 'resources.shifts', 'resources.equipment', 'resources.vehicles']);
export const isRemovedCollection = (c: string) => REMOVED.has(c) || c.startsWith('finance.') || c.startsWith('quality.');
