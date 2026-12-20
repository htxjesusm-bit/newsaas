import { describe, expect, it } from 'vitest';
import { isHeld, tileZoomFor } from './useReferenceData';
import { toFeature, type RefOrigin } from '@/core/gis/reference';

describe('which public records load at each zoom', () => {
  it('street level: full records; farther out: nothing is requested', () => {
    expect(tileZoomFor({ tileZoom: 16 }, { street: true })).toBe(16);
    expect(tileZoomFor({ tileZoom: 10 }, { street: true })).toBe(10); // pipelines: larger tiles, same rule
    expect(tileZoomFor({ tileZoom: 10 }, { street: false })).toBeNull();
  });
  it('a tile whose source failed is asked for again after a moment; one that answered is kept', () => {
    expect(isHeld(undefined, 0)).toBe(false);
    expect(isHeld({ r: {}, at: 0 }, 9e9)).toBe(true);
    expect(isHeld({ r: { error: 'busy' }, at: 1000 }, 5000)).toBe(true);
    expect(isHeld({ r: { error: 'busy' }, at: 1000 }, 60_000)).toBe(false);
  });
  it('a simplified route says what it is and keeps its source', () => {
    const o = { sourceId: 'coh-water', layerId: 'coh-water-main', sourceName: 'Houston Water', provider: 'City of Houston', class: 'official_record', confidence: 'recorded', license: 'L', accuracy: 'A', limitations: 'Lim', updated: 'u' } as RefOrigin;
    const f = toFeature({ id: 'coh-water-main:o14/1/2:0', layer: 'water', noun: 'Water main', name: '', g: { t: 'l', c: [[-95.37, 29.76], [-95.36, 29.76]] }, a: { n: '12' }, s: 1 }, o, '2026-12-13T00:00:00Z');
    expect(f.reference).toMatchObject({ simplified: true, provider: 'City of Houston', class: 'official_record' });
    expect(f.name).toBe('Water main route (simplified)');
    expect(f.label).toBe('12 water main records joined for this zoom');
  });
});
