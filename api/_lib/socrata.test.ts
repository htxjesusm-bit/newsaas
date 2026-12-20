import { describe, expect, it } from 'vitest';
import { normalizeArcGIS } from './gisFetch';
import { inside, isSocrata, parsePublicLayer } from './socrata';

describe('Socrata portals', () => {
  it('accepts a dataset address, and refuses anything else', () => {
    const ok = 'https://data.lacity.org/resource/5sak-hbiy?geom=the_geom';
    expect(parsePublicLayer(ok).toString()).toBe(ok);
    for (const bad of ['http://data.lacity.org/resource/5sak-hbiy?geom=the_geom', 'https://127.0.0.1/resource/5sak-hbiy?geom=the_geom', 'https://localhost/resource/5sak-hbiy?geom=the_geom', 'https://x.internal/resource/5sak-hbiy?geom=the_geom', 'https://a:b@data.lacity.org/resource/5sak-hbiy?geom=the_geom', 'https://data.lacity.org/resource/5sak-hbiy?geom=1) or (1', 'https://data.lacity.org/resource/5sak-hbiy?geom=g&$where=1']) {
      expect(isSocrata(bad) && new URL(bad).hostname === 'data.lacity.org' && !new URL(bad).username, bad).toBe(false);
      expect(() => parsePublicLayer(bad), bad).toThrow();
    }
  });
});

describe('area queries', () => {
  it('asks older "location" columns in the only form they answer', () => {
    expect(inside('the_geom', [-72, 41, -71, 42])).toMatch(/^intersects\(the_geom,'POLYGON/);
    expect(inside('location', [-72, 41, -71, 42])).toBe('within_box(location,42,-72,41,-71)');
  });
});

describe('customer details', () => {
  const rec = (noun: string, attributes: Record<string, unknown>) => Object.keys(normalizeArcGIS({ id: 'x', layer: 'water', noun }, [{ attributes: { OBJECTID: 1, ...attributes }, geometry: { x: -97, y: 30 } }])[0].a);
  it('shows a water meter as a device, never whose it is or what it read', () => {
    expect(rec('Water meter', { METERSIZE: '5/8', METERTYPE: 'Disc', INSTALLDATE: '2011', ADDRESS: '1 Main St', ACCOUNTID: '77', CUSTOMERNAME: 'A', UMS_LAST_BILL_AMT: 40, REGISTER_READ: 912, NOTES: 'dog' })).toEqual(['METERSIZE', 'METERTYPE', 'INSTALLDATE']);
  });
  it('drops account and billing columns on every layer', () => {
    expect(rec('Water main', { DIAMETER: 8, ACCOUNT_NUMBER: '5', ACCOUNTNUM: '5', UTB_ACCOUNT: '5', CUSTTYPE: 'R', MATERIAL: 'PVC' })).toEqual(['DIAMETER', 'MATERIAL']);
  });
});
