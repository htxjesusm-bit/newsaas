/**
 * Map service layers: images drawn over the basemap from a WMS, a WMTS / XYZ tile service, or an ArcGIS
 * MapServer. They are pictures of someone else's data (no attributes, no analysis), shown for reference.
 * The browser fetches them directly, so the service must allow cross-origin requests (CORS), and URLs that carry
 * keys or tokens are refused: licensed services with private credentials must go through the server.
 */

export type OverlayKind = 'wms' | 'xyz' | 'arcgis';
export interface MapOverlay {
  id: string;
  kind: OverlayKind;
  title: string;
  /** Base URL (WMS endpoint, ArcGIS MapServer) or tile template with {z}/{x}/{y} (WMTS REST / XYZ). */
  url: string;
  /** WMS layer names (comma separated) or ArcGIS layer ids ("show:28,27"); unused for tiles. */
  layers?: string;
  visible: boolean;
  opacity: number;
  attribution?: string;
  addedAt: string;
}

export class OverlayError extends Error {}

const SECRET = /(^|[?&])(api[_-]?key|apikey|key|token|access[_-]?token|auth|password|passwd|signature|sig|secret|client[_-]?secret)=/i;

/** Checks a service URL and returns it normalized, or throws with a reason a contractor can act on. */
export function checkServiceUrl(raw: string, kind: OverlayKind): string {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new OverlayError('That is not a web address. Paste the full address starting with https://'); }
  if (u.protocol !== 'https:') throw new OverlayError('Only https:// services can be added (the map is served over https).');
  if (u.username || u.password || SECRET.test(u.search)) throw new OverlayError('This address contains a key, token or password. Private credentials are never put in the browser: ask an administrator to connect licensed services on the server.');
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[)/i.test(u.hostname) || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) throw new OverlayError('Use the service’s public host name, not a local or IP address.');
  if (kind === 'xyz') {
    const t = decodeURIComponent(u.href);
    if (!/\{z\}/.test(t) || !/\{x\}/.test(t) || !/\{y\}/.test(t)) throw new OverlayError('A tile address needs {z}, {x} and {y} in it, e.g. https://…/tile/{z}/{y}/{x}. For a WMTS service, use its REST tile template.');
    return t;
  }
  // Keep only the service endpoint: request parameters are rebuilt per tile.
  const keep = [...u.searchParams.entries()].filter(([k]) => !/^(service|request|version|layers|styles|format|transparent|crs|srs|bbox|width|height|f)$/i.test(k));
  u.search = keep.length ? `?${new URLSearchParams(keep)}` : '';
  if (kind === 'arcgis') {
    const m = u.pathname.match(/^(.*\/MapServer)(\/\d+)?\/?$/i);
    if (!m) throw new OverlayError('An ArcGIS map service address ends in /MapServer (for example …/rest/services/public/NFHL/MapServer).');
    u.pathname = m[1];
  }
  return u.href.replace(/\?$/, '');
}

/** The tile URL template MapLibre requests (Web Mercator, 256 px). */
export function tileTemplate(o: Pick<MapOverlay, 'kind' | 'url' | 'layers'>): string {
  if (o.kind === 'xyz') return o.url;
  const join = o.url.includes('?') ? '&' : '?';
  if (o.kind === 'wms') {
    return `${o.url}${join}SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${encodeURIComponent(o.layers ?? '')}&STYLES=&FORMAT=image%2Fpng&TRANSPARENT=TRUE&CRS=EPSG%3A3857&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}`;
  }
  const layers = o.layers?.trim() ? `&layers=${encodeURIComponent(o.layers.trim().startsWith('show:') ? o.layers.trim() : `show:${o.layers.trim()}`)}` : '';
  return `${o.url}/export${join}bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&dpi=96${layers}&f=image`;
}

export interface ServiceLayer { name: string; title: string }

/** Layer names and titles from a WMS GetCapabilities document (named layers only). */
export function parseWmsCapabilities(xml: string): { title: string; layers: ServiceLayer[]; crs3857: boolean } {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new OverlayError('The service did not return a readable capabilities document.');
  const ex = doc.getElementsByTagName('ServiceException')[0];
  if (ex) throw new OverlayError(`The service reported an error: ${ex.textContent?.trim().slice(0, 200)}`);
  const text = (el: Element | null | undefined, tag: string) => [...(el?.children ?? [])].find((c) => c.localName === tag)?.textContent?.trim() ?? '';
  const service = [...doc.getElementsByTagName('*')].find((e) => e.localName === 'Service');
  const layers: ServiceLayer[] = [];
  for (const l of [...doc.getElementsByTagName('*')].filter((e) => e.localName === 'Layer')) {
    const name = text(l, 'Name');
    if (name) layers.push({ name, title: text(l, 'Title') || name });
  }
  const crs3857 = /EPSG:(3857|900913|102100)/.test(xml);
  return { title: text(service, 'Title'), layers, crs3857 };
}

/** Reads a WMS's layer list from the browser. Explains a CORS refusal instead of failing silently. */
export async function fetchWmsLayers(url: string): Promise<{ title: string; layers: ServiceLayer[]; crs3857: boolean }> {
  const join = url.includes('?') ? '&' : '?';
  let res: Response;
  try { res = await fetch(`${url}${join}SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities`, { signal: AbortSignal.timeout(20_000) }); }
  catch { throw new OverlayError('The service could not be reached from the browser. It is down, or it does not allow other websites to use it (CORS). Ask the provider to allow ractify.vercel.app, or import its data instead.'); }
  if (!res.ok) throw new OverlayError(`The service answered with error ${res.status}.`);
  return parseWmsCapabilities(await res.text());
}
