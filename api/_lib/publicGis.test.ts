import { describe, expect, it } from 'vitest';
import { esriToGeoJSON, geojsonInBox, isPrivateAddress, osmKind, overpassToGeoJSON, parseBBox, parseLayerUrl } from './publicGis';

describe('public GIS requests', () => {
  it('accepts only small WGS 84 areas', () => {
    expect(parseBBox([-95.4, 29.7, -95.3, 29.8], 'osm')).toEqual([-95.4, 29.7, -95.3, 29.8]);
    expect(() => parseBBox([-96, 29, -95, 30], 'osm')).toThrow(/too large/);
    expect(() => parseBBox([-95.3, 29.7, -95.4, 29.8], 'arcgis')).toThrow(/outside/);
    expect(() => parseBBox('x', 'eia_gas')).toThrow(/bbox/);
  });

  it('accepts public ArcGIS layer URLs and refuses everything else', () => {
    expect(parseLayerUrl('https://gis.example.gov/arcgis/rest/services/Utilities/Water/MapServer/3').toString()).toBe('https://gis.example.gov/arcgis/rest/services/Utilities/Water/MapServer/3');
    expect(parseLayerUrl('https://services1.arcgis.com/abc/arcgis/rest/services/Storm/FeatureServer/0/?f=pjson').toString()).toBe('https://services1.arcgis.com/abc/arcgis/rest/services/Storm/FeatureServer/0');
    for (const bad of ['http://gis.example.gov/arcgis/rest/services/W/MapServer/1', 'https://127.0.0.1/arcgis/rest/services/W/MapServer/1', 'https://169.254.169.254/rest/services/a/MapServer/0',
      'https://u:p@gis.example.gov/arcgis/rest/services/W/MapServer/1', 'https://gis.example.gov/arcgis/rest/services/W/MapServer/1?token=abc', 'https://gis.example.gov/arcgis/rest/services/W/MapServer',
      'https://localhost/rest/services/W/MapServer/1', 'https://gis.example.gov:8443/arcgis/rest/services/W/MapServer/1', 'file:///etc/passwd']) {
      expect(() => parseLayerUrl(bad), bad).toThrow();
    }
  });

  it('recognizes private and internal addresses', () => {
    for (const ip of ['10.0.0.1', '127.0.0.1', '169.254.169.254', '172.16.5.4', '192.168.1.1', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:10.1.1.1', '0.0.0.0']) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ['8.8.8.8', '52.1.2.3', '2606:4700::1111']) expect(isPrivateAddress(ip), ip).toBe(false);
  });

  it('converts ArcGIS geometry to GeoJSON', () => {
    expect(esriToGeoJSON({ x: -95.37, y: 29.76 })).toEqual({ type: 'Point', coordinates: [-95.37, 29.76] });
    expect(esriToGeoJSON({ paths: [[[-95.37, 29.76], [-95.36, 29.77]]] })?.type).toBe('LineString');
    expect(esriToGeoJSON({ paths: [[[0, 0], [1, 1]], [[2, 2], [3, 3]]] })?.type).toBe('MultiLineString');
    expect(esriToGeoJSON({ rings: [[[0, 0], [1, 0], [1, 1], [0, 0]]] })?.type).toBe('Polygon');
    expect(esriToGeoJSON(null)).toBeNull();
  });

  it('passes on no names of staff or property owners from a layer connected by link', () => {
    const at = (properties: Record<string, unknown>) => geojsonInBox({ type: 'FeatureCollection', features: [{ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [-97.7, 30.3] } }] }, [-97.8, 30.2, -97.6, 30.4]).features[0].properties;
    expect(at({ DIAMETER: 8, OWNEDBY: 'City', LASTEDITOR: 'jane', INSPECTOR: 'Jane Roe' })).toEqual({ DIAMETER: '8', OWNEDBY: 'City' });
    expect(at({ MATERIAL: 'PVC', OWNER: 'Jane Roe', OWNER_ADDRESS: '1 Main St' })).toEqual({ MATERIAL: 'PVC' });
  });
  it('describes OpenStreetMap ways honestly (overhead vs underground)', () => {
    expect(osmKind({ power: 'line' })).toBe('Power line (overhead)');
    expect(osmKind({ power: 'cable', location: 'underground' })).toBe('Power cable (underground)');
    expect(osmKind({ man_made: 'pipeline', substance: 'gas' })).toBe('Gas pipeline');
    expect(osmKind({ man_made: 'pipeline' })).toBe('Pipeline (substance not stated)');
    const fs = overpassToGeoJSON({ elements: [{ type: 'way', id: 5, tags: { power: 'line', operator: 'Utility Co' }, geometry: [{ lat: 29.7, lon: -95.4 }, { lat: 29.71, lon: -95.41 }] }, { type: 'way', id: 6, geometry: [{ lat: 1, lon: 1 }] }] });
    expect(fs).toHaveLength(1);
    expect(fs[0].properties).toMatchObject({ name: 'OSM way 5', kind: 'Power line (overhead)', operator: 'Utility Co', osm_id: 'way/5' });
  });
});
