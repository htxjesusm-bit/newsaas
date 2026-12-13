import { describe, expect, it } from 'vitest';
import { checkServiceUrl, tileTemplate } from './overlays';

describe('map service layers', () => {
  it('builds WMS, ArcGIS and tile requests in Web Mercator from a cleaned service address', () => {
    const wms = checkServiceUrl('https://basemap.nationalmap.gov/arcgis/services/USGSHydroCached/MapServer/WMSServer?SERVICE=WMS&REQUEST=GetCapabilities', 'wms');
    expect(wms).toBe('https://basemap.nationalmap.gov/arcgis/services/USGSHydroCached/MapServer/WMSServer');
    expect(tileTemplate({ kind: 'wms', url: wms, layers: '0' })).toBe(`${wms}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=0&STYLES=&FORMAT=image%2Fpng&TRANSPARENT=TRUE&CRS=EPSG%3A3857&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}`);
    const ags = checkServiceUrl('https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28', 'arcgis');
    expect(ags).toBe('https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer');
    expect(tileTemplate({ kind: 'arcgis', url: ags, layers: '28,27' })).toContain('/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&dpi=96&layers=show%3A28%2C27&f=image');
    expect(checkServiceUrl('https://basemap.nationalmap.gov/arcgis/rest/services/USGSHydroCached/MapServer/tile/{z}/{y}/{x}', 'xyz')).toContain('/tile/{z}/{y}/{x}');
  });
  it('refuses keys and tokens, plain http, local addresses and malformed services', () => {
    expect(() => checkServiceUrl('https://maps.example.com/wms?apikey=abc', 'wms')).toThrow(/key, token or password/);
    expect(() => checkServiceUrl('https://maps.example.com/MapServer?token=abc', 'arcgis')).toThrow(/key, token or password/);
    expect(() => checkServiceUrl('https://user:pw@maps.example.com/wms', 'wms')).toThrow(/key, token or password/);
    expect(() => checkServiceUrl('http://maps.example.com/wms', 'wms')).toThrow(/https/);
    expect(() => checkServiceUrl('https://192.168.1.5/wms', 'wms')).toThrow(/public host name/);
    expect(() => checkServiceUrl('https://maps.example.com/tiles/{z}/{x}.png', 'xyz')).toThrow(/\{z\}, \{x\} and \{y\}/);
    expect(() => checkServiceUrl('https://maps.example.com/rest/services/x/FeatureServer/0', 'arcgis')).toThrow(/MapServer/);
  });
});
