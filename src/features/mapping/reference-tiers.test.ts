import { describe, expect, it } from 'vitest';
import { tierOf } from './useReferenceData';
import { toFeature, type RefOrigin } from '@/core/gis/reference';

describe('which public records load at each zoom', () => {
  const city = { minZoom: 15.5, tileZoom: 16, overviewZoom: 14 };
  it('street level: full records; neighborhood: simplified lines; further out: nothing new', () => {
    expect(tierOf(city, 17)).toEqual({ z: 16, ov: false });
    expect(tierOf(city, 15.5)).toEqual({ z: 16, ov: false });
    expect(tierOf(city, 15)).toEqual({ z: 14, ov: true });
    expect(tierOf(city, 14)).toEqual({ z: 14, ov: true });
    expect(tierOf(city, 13.9)).toBeNull();
    expect(tierOf({ minZoom: 15.5, tileZoom: 16 }, 15)).toBeNull(); // points: street level only
  });
  it('a simplified route says what it is and keeps its source', () => {
    const o = { sourceId: 'coh-water', layerId: 'coh-water-main', sourceName: 'Houston Water', provider: 'City of Houston', class: 'official_record', confidence: 'recorded', license: 'L', accuracy: 'A', limitations: 'Lim', updated: 'u' } as RefOrigin;
    const f = toFeature({ id: 'coh-water-main:o14/1/2:0', layer: 'water', noun: 'Water main', name: '', g: { t: 'l', c: [[-95.37, 29.76], [-95.36, 29.76]] }, a: { n: '12' }, s: 1 }, o, '2026-12-13T00:00:00Z');
    expect(f.reference).toMatchObject({ simplified: true, provider: 'City of Houston', class: 'official_record' });
    expect(f.name).toBe('Water main route (simplified)');
    expect(f.label).toBe('12 water main records joined for this zoom');
  });
});
