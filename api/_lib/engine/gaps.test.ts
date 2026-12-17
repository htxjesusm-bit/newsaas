import { describe, expect, it } from 'vitest';
import { gapCounties, gapQuery, localServices } from './gaps';

describe('search of land without records', () => {
  it('lists counties worst first, with the box around their squares', () => {
    const grid = [[-1000, 400, 3, '01001', 0], [-1000, 401, 2, '01001', 8], [-900, 300, 5, '02002', 1], [-800, 300, 1, '03003', 0]] as never;
    const c = gapCounties(grid);
    expect(c.map((x) => x.id)).toEqual(['01001', '03003']); // 02002 has water in every square
    expect(c[0]).toMatchObject({ empty: 3, noPipes: 2, bbox: [-100, 40, -99.7, 40.2] });
  });
  it('names the county and its state', () => {
    expect(gapQuery('Esmeralda County', 'Nevada', 'NV')).toMatch(/^\("Esmeralda"\) AND \("Nevada" OR NV\) AND /);
    expect(gapQuery('Lake and Peninsula Borough', 'Alaska', 'AK')).toMatch(/^\("Lake and Peninsula"\)/);
  });
  it('keeps local services not seen before, never statewide or known ones', () => {
    const known = new Set(['https://a.gov/arcgis/rest/services/water/featureserver']);
    const items = [
      { url: 'https://a.gov/arcgis/rest/services/Water/FeatureServer', extent: [[-100, 40], [-99.5, 40.5]] },
      { url: 'https://b.gov/arcgis/rest/services/Sewer/MapServer/', extent: [[-100, 40], [-99.5, 40.5]], title: 'Sewer' },
      { url: 'https://c.gov/arcgis/rest/services/State/FeatureServer', extent: [[-110, 35], [-100, 42]] },
      { url: 'https://d.gov/page.html', extent: [[-100, 40], [-99.5, 40.5]] },
    ];
    expect(localServices(items, known).map((x) => x.url)).toEqual(['https://b.gov/arcgis/rest/services/Sewer/MapServer']);
  });
});
