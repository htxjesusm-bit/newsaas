import { describe, expect, it } from 'vitest';
import { emptyDashboard } from './supabaseRepository';
import { CASE_RULES, normalizeChanged } from './normalize';
import { COLLECTIONS } from './collections';
import type { DashboardData, Project } from './types';

const project = (id: string, over: Partial<Project> = {}): Project => ({
  id, companyId: 'c', name: 'downtown ftth build', client: 'american communications llc', location: 'houston, tx', workType: 'underground' as Project['workType'],
  status: 'active' as Project['status'], stage: 'construction' as Project['stage'], progress: 0, startDate: '2026-01-01', dueDate: '2026-02-01',
  address: '1200 n main st', scope: 'install conduit. pull fiber.', contractValueUsd: 1, ...over,
});

describe('normalizeChanged', () => {
  it('capitalizes a new record on save', () => {
    const prev = emptyDashboard();
    const next: DashboardData = { ...prev, projects: [project('p1')] };
    const p = normalizeChanged(prev, next).projects[0];
    expect(p).toMatchObject({ name: 'Downtown FTTH Build', client: 'American Communications LLC', location: 'Houston, TX', address: '1200 N Main St', scope: 'Install conduit. Pull fiber.' });
  });

  it('never rewrites records the change did not touch', () => {
    const legacy = project('old');
    const prev: DashboardData = { ...emptyDashboard(), projects: [legacy] };
    const next: DashboardData = { ...prev, projects: [legacy, project('p2')] };
    const out = normalizeChanged(prev, next);
    expect(out.projects[0]).toBe(legacy); // same object: not re-saved
    expect(out.projects[1].name).toBe('Downtown FTTH Build');
  });

  it('returns the same data when nothing needs changing', () => {
    const prev = emptyDashboard();
    const next: DashboardData = { ...prev, projects: [project('p', { name: 'Ring 4', client: 'AT&T', location: 'Austin, TX', address: '', scope: 'Done.' })] };
    expect(normalizeChanged(prev, next)).toBe(next);
  });

  it('leaves technical identifiers exactly as typed', () => {
    const prev = emptyDashboard();
    const next: DashboardData = {
      ...prev,
      resources: { ...prev.resources, materials: [{ id: 'm', companyId: 'c', sku: 'sku-12a', name: 'fiber drop cable', category: 'Fiber cable', unit: 'ft', onHand: 0, reorderPoint: 0, location: 'yard 2', allocations: {}, used: 0 }] },
    };
    const m = normalizeChanged(prev, next).resources.materials[0];
    expect(m).toMatchObject({ sku: 'sku-12a', unit: 'ft', name: 'Fiber Drop Cable', location: 'Yard 2' });
  });

  it('every rule names a real stored collection', () => {
    const names = new Set(COLLECTIONS.map((c) => c.name));
    for (const k of Object.keys(CASE_RULES)) expect(names.has(k)).toBe(true);
  });
});
