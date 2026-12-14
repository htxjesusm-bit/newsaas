import { describe, expect, it } from 'vitest';
import { checkAgainstRoads, pointSegmentM, type LonLat } from './roadCheck';

const road: LonLat[] = [[-111.9, 41.0], [-111.9, 41.01]]; // north–south street
const osmBody = { elements: [{ geometry: road.map(([lon, lat]) => ({ lon, lat })) }] };
const tigerBody = { features: [{ geometry: { paths: [road] } }] };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

describe('road position check', () => {
  it('measures meters to a segment', () => {
    const d = pointSegmentM([-111.8999, 41.005], road[0], road[1]); // ~8.4 m east of the street
    expect(d).toBeGreaterThan(7.5); expect(d).toBeLessThan(9.5);
  });
  it('uses OpenStreetMap when Overpass answers', async () => {
    const logs: string[] = [];
    const r = await checkAgainstRoads([[-111.8999, 41.005]], { fetch: (async () => json(osmBody)) as typeof fetch, log: (m) => logs.push(m) });
    expect(r.source).toBe('osm_overpass'); expect(r.fallbackReason).toBeUndefined();
    expect(logs.join('\n')).toMatch(/OpenStreetMap/);
  });
  it.each([
    ['banned', () => json({ error: 'Your queries are permanently banned' })],
    ['rate-limited', () => json({}, 429)],
    ['server error', () => json({}, 504)],
    ['unreachable', () => { throw new TypeError('fetch failed'); }],
  ])('falls back to Census TIGER when Overpass is %s, and logs it', async (_n, overpass) => {
    const logs: string[] = [];
    const f = (async (url: string) => (String(url).includes('overpass') ? overpass() : json(tigerBody))) as unknown as typeof fetch;
    const r = await checkAgainstRoads([[-111.8999, 41.005]], { fetch: f, log: (m) => logs.push(m) });
    expect(r.source).toBe('census_tiger');
    expect(r.fallbackReason).toBeTruthy();
    expect(r.medianM!).toBeLessThan(10);
    expect(logs.join('\n')).toMatch(/Overpass unavailable[\s\S]*Census TIGER/);
  });
});
