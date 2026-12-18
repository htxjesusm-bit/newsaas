import { describe, expect, it } from 'vitest';
import { areaStatus, areaStatusText, systemName } from './areaStatus';
import type { GisFeature } from './types';

const B: [number, number, number, number] = [-95.41, 29.69, -95.39, 29.71];
const f = (layer: GisFeature['layer'], kind: 'line' | 'point', noun = '', at: [number, number] = [29.7, -95.4]): GisFeature => ({
  id: Math.random().toString(36), companyId: 'public', layer, label: '', name: noun, confidence: 'unknown', source: '', status: '', connectedTo: [], documents: [], history: [], details: {},
  geometry: kind === 'line' ? { kind: 'line', path: [at, [at[0] + 0.0005, at[1]]] } : { kind: 'point', at },
  reference: { noun } as GisFeature['reference'],
});

describe('area status', () => {
  it('counts actual mains and storm pipes in view, service lines apart', () => {
    const s = areaStatus([f('water', 'line', 'Water main'), f('water', 'line', 'Water service line'), f('water', 'point', 'Hydrant'), f('storm', 'line', 'Storm pipe'), f('storm', 'point', 'Inlet'), f('water', 'line', 'Water main', [40, -80])], B, null, false);
    expect(s.water).toMatchObject({ state: 'mapped', mains: 1, services: 1, structures: 1 });
    expect(s.storm).toMatchObject({ state: 'mapped', pipes: 1, structures: 1 });
  });
  it('a service area without pipes is "served, pipes not published", never mapped', () => {
    const s = areaStatus([f('water', 'line', 'Water service line')], B, [{ name: 'City of Bellville' }], false);
    expect(s.water.state).toBe('territory');
    expect(areaStatusText(s).waterTip).toMatch(/City of Bellville.*not published/);
  });
  it('nothing on record is unknown, and loading is not unknown', () => {
    expect(areaStatus([], B, [], false).water.state).toBe('unknown');
    expect(areaStatusText(areaStatus([], B, [], false)).waterTip).toMatch(/wells/);
    expect(areaStatus([], B, null, true).storm.state).toBe('loading');
    expect(areaStatus([f('water', 'line', 'Reclaimed water main')], B, null, false).water.state).toBe('unknown');
  });
  it("writes EPA's capitalized names the way people read them", () => {
    expect(systemName('GILBERT, TOWN OF')).toBe('Town of Gilbert');
    expect(systemName('CITY OF BELLVILLE')).toBe('City of Bellville');
    expect(systemName('CINCO MUD 12')).toBe('Cinco MUD 12');
    expect(systemName('Aqua Texas')).toBe('Aqua Texas');
  });
});
