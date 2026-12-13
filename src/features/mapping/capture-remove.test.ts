import { describe, expect, it } from 'vitest';
import { removeBlock } from './CapturePanel';
import type { FieldCapture } from '@/core/gis/types';

const c = (o: Partial<FieldCapture>): FieldCapture => ({ id: 'c', companyId: 'x', type: 'note', at: '2026-12-13T10:00:00Z', by: 'A', byUserId: 'u1', note: '', review: 'pending', ...o });
describe('who may remove a field record (same rule as the database)', () => {
  it('crew: own unapproved records only; managers: any', () => {
    expect(removeBlock(c({}), { id: 'u1', isManager: false })).toBeNull();
    expect(removeBlock(c({ byUserId: 'u2' }), { id: 'u1', isManager: false })).toMatch(/only field records you captured/);
    expect(removeBlock(c({ review: 'approved' }), { id: 'u1', isManager: false })).toMatch(/Only a manager/);
    expect(removeBlock(c({ review: 'approved', byUserId: 'u2' }), { id: 'u9', isManager: true })).toBeNull();
  });
});
