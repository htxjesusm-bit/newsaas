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
  it('reports inventory points and wells without promising a main or hiding a source failure', () => {
    const sites = [f('water', 'point', 'Domestic water well'), f('water', 'point', 'Water service line (inventory record)')];
    const a = areaStatus(sites, B, [], false);
    expect(a.water).toMatchObject({ mains: 0, wells: 1, inventory: 1, structures: 0, services: 0, state: 'unknown' });
    expect(areaStatusText(a).water).toMatch(/1 well record, 1 service inventory point, no main/);
    expect(areaStatusText(a).waterTip).toMatch(/do not show pipe routes/);
    const bad = areaStatus(sites, B, null, false, [{ layer: 'water', line: true, title: 'Mains', state: 'error' }]);
    expect(areaStatusText(bad).water).toMatch(/did not load/);
    expect(areaStatusText(bad).waterTip).toMatch(/1 well record/);
  });
  it('counts actual mains and storm pipes in view, service lines apart', () => {
    const s = areaStatus([f('water', 'line', 'Water main'), f('water', 'line', 'Water service line'), f('water', 'point', 'Hydrant'), f('storm', 'line', 'Storm pipe'), f('storm', 'point', 'Inlet'), f('water', 'line', 'Water main', [40, -80])], B, null, false);
    expect(s.water).toMatchObject({ state: 'mapped', mains: 1, services: 1, structures: 1 });
    expect(s.storm).toMatchObject({ state: 'mapped', pipes: 1, structures: 1 });
  });
  it('a service area without pipes names the utility whose records are not available, never mapped', () => {
    const s = areaStatus([f('water', 'line', 'Water service line')], B, [{ name: 'City of Bellville' }], false);
    expect(s.water.state).toBe('territory');
    expect(areaStatusText(s).waterTip).toMatch(/City of Bellville.*no public source.*call 811/);
    expect(areaStatusText(s).water).toBe('Water mains: records not available from City of Bellville');
  });
  it('nothing on record is unknown, and loading is not unknown', () => {
    expect(areaStatus([], B, [], false).water.state).toBe('unknown');
    expect(areaStatusText(areaStatus([], B, [], false)).waterTip).toMatch(/wells/);
    expect(areaStatus([], B, null, true).storm.state).toBe('loading');
    expect(areaStatus([f('water', 'line', 'Reclaimed water main')], B, null, false).water.state).toBe('unknown');
  });
  it('a main crossing the screen counts even when both its ends are outside', () => {
    const long: GisFeature = { ...f('water', 'line', 'Water main'), geometry: { kind: 'line', path: [[29.7, -95.5], [29.7, -95.3]] } };
    const past: GisFeature = { ...f('water', 'line', 'Water main'), geometry: { kind: 'line', path: [[29.72, -95.5], [29.72, -95.3]] } };
    expect(areaStatus([long], B, [{ name: 'X' }], false).water).toMatchObject({ state: 'mapped', mains: 1 });
    expect(areaStatus([past], B, [{ name: 'X' }], false).water.state).toBe('territory'); // over a mile away: says nothing here
  });
  it('a source that failed, waits for zoom or is turned off is never reported as missing records', () => {
    const st = (state: string, title = 'Water Mains', layer = 'water', line = true) => ({ layer, state, title, line });
    const failed = areaStatus([], B, [{ name: 'CITY OF HAYS' }], false, [st('error')]);
    expect(failed.water.state).toBe('failed');
    expect(areaStatusText(failed).water).toMatch(/did not load/);
    expect(areaStatusText(areaStatus([], B, [{ name: 'X' }], false, [st('zoom')])).water).toMatch(/zoom in/);
    expect(areaStatusText(areaStatus([], B, [{ name: 'X' }], false, [st('off')])).water).toMatch(/turned off/);
    // A hydrant layer that failed says nothing about the mains; a layer outside the view was not asked.
    expect(areaStatus([], B, [{ name: 'X' }], false, [st('error', 'Hydrants', 'water', false), st('outside')]).water.state).toBe('territory');
    expect(areaStatus([], B, null, false, [st('error', 'Storm Drains', 'storm')]).storm.state).toBe('failed');
  });
  it('a main just outside a small street-level view is "nearest", never "not available"', () => {
    const at: [number, number] = [29.7125, -95.4]; // 0.0125 degrees north of the centre: about 0.9 mi
    const s = areaStatus([f('water', 'line', 'Water main', at), f('storm', 'line', 'Storm pipe', at)], B, [{ name: 'CITY OF HAYS', search: { on: '2026-12-18', mains: 0, layers: 0 } }], false);
    expect(s).toMatchObject({ water: { state: 'nearby', mains: 0 }, storm: { state: 'nearby' } });
    expect(areaStatusText(s).water).toBe('Water mains: none recorded in view, nearest 0.9 mi away');
    expect(areaStatusText(s).storm).toMatch(/nearest 0.9 mi away/);
    // A service line or an aqueduct outside the view is not a nearby main.
    expect(areaStatus([f('water', 'line', 'Water service line', at), f('water', 'line', 'Aqueduct', at)], B, [], false).water.state).toBe('unknown');
    // Still loading, or a failed source: nothing is claimed yet.
    expect(areaStatus([f('water', 'line', 'Water main', at)], B, null, true).water.state).toBe('loading');
  });
  it('no wording says pipes are absent or "not published"', () => {
    for (const systems of [null, [], [{ name: 'X' }]]) { const t = areaStatusText(areaStatus([], B, systems, false)); expect(Object.values(t).join(' ')).not.toMatch(/not published|unknown|no pipes here/i); expect(`${t.waterTip} ${t.stormTip}`).toMatch(/does not mean|are in the ground/); }
  });
  it('says what was found and what was checked when the mains are missing', () => {
    const s = areaStatus([f('water', 'point', 'Hydrant')], B, [{ name: 'CITY OF HAYS', search: { on: '2026-12-18', mains: 0, layers: 0 } }], false, [{ layer: 'water', state: 'ok', title: 'Hydrants', line: false }]);
    const t = areaStatusText(s);
    expect(t.water).toBe('Water: 1 structure mapped, main records not available');
    expect(t.waterTip).toMatch(/Checked: 1 public water layer here.*December 18, 2026/);
    const elsewhere = areaStatusText(areaStatus([], B, [{ name: 'CITY OF HAYS', search: { on: '2026-12-18', mains: 1200, layers: 1 } }], false));
    expect(elsewhere.water).toBe('Water mains: none recorded in this view');
    expect(elsewhere.waterTip).toMatch(/1,200 main records elsewhere/);
  });
  it('supply pipes and aqueducts are counted apart from street mains', () => {
    const s = areaStatus([f('water', 'line', 'Aqueduct or supply pipe')], B, [{ name: 'X' }], false);
    expect(s.water).toMatchObject({ state: 'territory', mains: 0, supply: 1 });
  });
  it("writes EPA's capitalized names the way people read them", () => {
    expect(systemName('GILBERT, TOWN OF')).toBe('Town of Gilbert');
    expect(systemName('CITY OF BELLVILLE')).toBe('City of Bellville');
    expect(systemName('CINCO MUD 12')).toBe('Cinco MUD 12');
    expect(systemName('Aqua Texas')).toBe('Aqua Texas');
  });
  it('names the real utilities serving a spot where nothing is mapped, and claims no pipe', () => {
    const served = [{ kind: 'sewer' as const, name: 'RIO GRANDE WWTP' }, { kind: 'electric' as const, name: 'EL PASO ELECTRIC CO' }];
    const t = areaStatusText(areaStatus([], B, [], false), served);
    expect(t.water).toBe('Water: no community system here, may use wells');
    expect(t.storm).toBe('Storm drains: locations not available here');
    expect(t.waterTip).toMatch(/Also serving this spot: Rio Grande WWTP \(sewer\), El Paso Electric Co \(electric\)\./);
    expect(t.stormTip).toMatch(/does not mean there are no drains.*Ask the city, county or road agency.*call 811/);
    expect(areaStatusText(areaStatus([], B, null, false)).water).toBe('Water mains: locations not available here');
    for (const x of [t, areaStatusText(areaStatus([], B, null, false))]) expect(Object.values(x).join(' ')).not.toMatch(/no public records found/i);
  });
});
