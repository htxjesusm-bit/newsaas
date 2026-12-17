import { describe, expect, it } from 'vitest';
import { classifyLayer } from './gisFetch.js';
import { refineClass } from './usApproval.js';

const both = (title: string, service: string, geometry: 'line' | 'point' = 'point') => { const c = classifyLayer(title, service, geometry); return c && refineClass({ title, service, geometry, ...c }); };
describe('vaults, cabinets, splice closures, handholes and duct banks', () => {
  it.each([
    ['Electric Vaults', 'Electric', 'vault'], ['Fiber_Vault', 'City Fiber', 'vault'], ['FiberSplicePoint', 'Fiber Network', 'splice_closure'], ['Splice_Closure', 'Fiber', 'splice_closure'],
    ['Traffic Signal Cabinets', 'Traffic', 'cabinet'], ['Fiber Cabinets', 'ITS', 'cabinet'], ['Electric Pedestals', 'Electric', 'cabinet'], ['Pull Boxes', 'Traffic Signals', 'handhole'],
  ])('%s in %s is %s', (t, s, layer) => expect(both(t, s)?.layer).toBe(layer));
  it.each([['Water Meter Vaults', 'Water'], ['Burial Vaults', 'Cemetery'], ['Vault Toilets', 'Parks'], ['PRV Vault', 'Water'], ['Stormwater Vaults', 'Storm'], ['RV Pedestals Electric', 'Campground']])('%s is not one of them', (t, s) => expect(['vault', 'cabinet']).not.toContain(both(t, s)?.layer));
  it('a duct bank is telecom or electric as its name says', () => { expect(both('Fiber Duct Bank', 'Fiber', 'line')).toMatchObject({ layer: 'telecom' }); expect(both('Electric Duct Bank', 'Electric', 'line')).toMatchObject({ layer: 'electric' }); });
});
