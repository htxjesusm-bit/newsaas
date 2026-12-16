/**
 * Rules that decide whether a public utility layer found by the nationwide scan may be listed, and with what review
 * state. Pure functions: the scan (scripts/build-us-catalog.mts) applies them and keeps the reasons.
 *
 *   approved  official publisher (city, county, state, utility district), stated terms that allow use, real records
 *   pending   official publisher, but no terms stated: shown as "not reviewed", exactly like layers found live
 *   null      not listed: publisher not shown to be official, terms that forbid or limit use, or a failed check
 *
 * "Approved" is about the publisher and its terms. It never means a location was verified in the field.
 */
import { REUSE_FORBIDDEN } from './engine/discovery.js';

const GOV_HOST = /(\.gov|\.mil|\.(state|co|ci|city|county|town|village|borough|twp)\.[a-z0-9-]+(\.[a-z]{2})?\.us|\.[a-z]{2}\.us)$/i;
const GOV_NAME = /\b(city|town|township|village|borough|county|parish|state|commonwealth|municipal(ity)?|metropolitan|consolidated government|metro government|department of|public works|public utilit(y|ies)|utilit(y|ies) (district|authority|commission|department|board)|water (district|authority|department|utility|utilities|works|board|commission|agency|service)|sewer(age)? (district|authority|board)|sanita(ry|tion) district|drainage district|flood control|conservancy district|council of governments|regional planning|reclamation district|development (district|council)|(water|sewer|wastewater|utility|utilities)( (and|&) \w+)* (commission|district|authority|department|board|services?|utility)|city and county|MUD|PUD|WSD|GIS (department|division|office))\b/i;
/** Private firms, schools and individuals re-post city data: their copies are not the official record. */
const NOT_OFFICIAL = /\b(llc|inc|corp|corporation|ltd|consult(ing|ants?)|engineer(s|ing)|associates|university|college|school|student|esri|demonstration|tutorials?|try ?it|lab|colliers|solutions?|technologies|surveying|architects?|partners|trial|demo|training|sandbox|personal)\b/i;

/** Agencies whose organization names do not say what they are; each was confirmed from its own account and data. */
const KNOWN = /^(geospatialDENVER\b.*|Nashville GIS|MapIT Minneapolis)$/i;
const STATE_NAME = /,\s*(A[LKZR]|C[AOT]|D[EC]|FL|GA|HI|I[DLNA]|K[SY]|LA|M[EDAINSOT]|N[EVHJMYCD]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[TA]|W[AVIY]|Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New (Hampshire|Jersey|Mexico|York)|North (Carolina|Dakota)|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South (Carolina|Dakota)|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)\b/;
/** The account's email domain: government, or a city / county / utility's own. */
const GOV_MAIL = /@([\w-]+\.)*(([\w-]+\.)?gov|[a-z]{2}\.us|(cityof|townof|villageof|countyof|ci\.|co\.)[\w.-]+)(_|$)/i;
const GOV_ACCOUNT = /(^|[^a-z])(city|town|village|county|borough|township|parish)[ _-]?(and[ _-]?county[ _-]?)?of[ _-]?[a-z]{3}|[a-z]{3,}[ _-]?(county|township|borough|public[ _-]?works|water[ _-]?(district|dept|authority)|waterdept|utilities|sanitary|sewerdistrict)([ _-]?(gis|[a-z]{2}))?([^a-z]|$)|^(AGOL_Content_OKC|CoSAGIS_Opendata)$/i;
const ACCOUNT_NOT_OFFICIAL = /\.edu|univ|college|student|school|_IU$|consult|engineer|llc|_inc\b|esri|demo|tryit|colliers|hdr|jacobs|aecom|wsp|stantec|kimley/i;

export interface Publisher { host: string; orgName?: string | null; account?: string | null }
/**
 * Whether the publisher is shown to be a government body or public utility, and by what. `strong` (web address,
 * organization name or government email) can be approved; an account name alone can only be listed as not reviewed.
 */
export function officialPublisher(p: Publisher): { official: boolean; strong: boolean; by: string } {
  const yes = (by: string, strong = true) => ({ official: true, strong, by });
  if (GOV_HOST.test(p.host)) return yes(`government web address (${p.host})`);
  const org = (p.orgName ?? '').trim(), account = (p.account ?? '').trim();
  if (org && NOT_OFFICIAL.test(org)) return { official: false, strong: false, by: `organization “${org}” is not a public agency` };
  if (org && (GOV_NAME.test(org) || STATE_NAME.test(org) || KNOWN.test(org))) return yes(`ArcGIS organization “${org}”`);
  if (account && !ACCOUNT_NOT_OFFICIAL.test(account)) {
    if (GOV_MAIL.test(account)) return yes('account with a government email address');
    if (GOV_ACCOUNT.test(account)) return yes(`account name “${account}”`, false);
  }
  return { official: false, strong: false, by: org ? `organization “${org}” is not shown to be a public agency` : 'the publisher is not identified' };
}

const RESTRICTED = /(non-?commercial|not (be )?(used )?for (any )?commercial|commercial (use|purposes?|resale)[^.]{0,40}(prohibited|not (allowed|permitted|authorized)|forbidden)|no commercial use|(may|shall|must|can) ?not be (re-?distributed|re-?produced|copied|shared|published|disseminated|transmitted|transferred|sold)|(prior|express|written)( written)? (consent|permission|approval|authorization)|(internal|official|staff|employee|city|county) use only|not (intended )?for public (use|release|distribution)|confidential|(is|are) (strictly )?prohibited|\bCC[- ]BY[- ]NC|-ND\b|licen[cs]e agreement (is )?required|security sensitive|critical infrastructure information)/i;
/** Text that tells users how the data may be used: an open license, or an "as is / general reference" notice. */
const USE_TERMS = /(creative commons|\bCC[- ]?(BY|0)\b|public domain|open (data|database|government) licen[cs]e|\bODbL\b|\bPDDL\b|no (restrictions|access and use|use limitations?)|as[- ]is|general (reference|information)|reference (only|purposes?)|informational? (use|purposes?)|planning purposes|no warrant(y|ies)|without (any )?warrant(y|ies)|not (warrant|guarantee)|makes no (warrant|claim|representation|guarantee)|disclaim|not (a )?(legal|survey|substitute)|free(ly)? (to use|available)|user assumes|at (your|their|the user.?s) own risk|not (be )?(held )?(liable|responsible))/i;

export type TermsState = 'allowed' | 'not_stated' | 'restricted';
export function termsOf(...texts: (string | null | undefined)[]): { state: TermsState; quote?: string } {
  const t = texts.filter(Boolean).join(' . ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\s+/g, ' ').trim();
  const bad = REUSE_FORBIDDEN.exec(t) ?? RESTRICTED.exec(t);
  if (bad) return { state: 'restricted', quote: bad[0].slice(0, 160) };
  const ok = USE_TERMS.exec(t);
  return ok ? { state: 'allowed', quote: t.slice(0, 240) } : { state: 'not_stated' };
}

/** Old, trial or derived copies that sit beside the live layer. */
export const STALE_COPY = /\b(old|backup|bak|archive[ds]?|supersed\w*|deprecated|do not use|temp|tmp|draft|test\w*|copy|export(ed)?|clip(ped)?|select(ion|ed)|dissolve[d]?|joined?|merge[d]?|view only|(19|20)\d\d)\b|_(old|bak|copy|test|temp|tmp|export|clip|\d{6,8})\b/i;

/** Open water and surface drainage: real assets, but not buried pipes, so they are never drawn as a main. */
export const NOT_A_PIPE = /\b(channel|ditch|swale|stream|creek|river|canal|bayou|flow ?(line|path|direction)|drainage (line|path|way)|centerline|virtual|connector|casing|right.of.way|route|trail|kayak|canoe|tour|paving|street|road)s?\b/i;

export function decide(p: { publisher: Publisher; terms: TermsState; title: string; service: string; hasAssetFields: boolean; records: number | null }): { review: 'approved' | 'pending' | null; reason: string } {
  if (p.terms === 'restricted') return { review: null, reason: 'terms forbid or limit use' };
  const o = officialPublisher(p.publisher);
  if (!o.official) return { review: null, reason: 'publisher not shown to be official' };
  if (STALE_COPY.test(p.title) || STALE_COPY.test(p.service)) return { review: null, reason: 'old, test or derived copy' };
  if (NOT_A_PIPE.test(p.title.replace(/_/g, ' '))) return { review: null, reason: 'open channel or drawing aid, not a utility pipe' };
  if (!p.records) return { review: null, reason: 'no record count' };
  if (!o.strong) return { review: 'pending', reason: 'publisher known by account name only' };
  if (p.terms === 'not_stated') return { review: 'pending', reason: 'terms not stated' };
  if (!p.hasAssetFields) return { review: 'pending', reason: 'no asset fields' };
  return { review: 'approved', reason: o.by };
}

const words = (s: string) => ` ${s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[^A-Za-z0-9]+/g, ' ').toLowerCase()} `;
/** Work logs and events recorded at a place, not the asset itself. */
const WORK_LOG = / (clean\w*|repairs?|repaired|inspect\w*|history|historical|flush\w*|smoke|cctv|rehab\w*|work ?orders?|incidents?|maint\w*|collected|sampl\w*|testing|monitor\w*|violations?|blockages?|overflows?|sso|locates?|markers?|replace\w*|priority|condition|assessment|status|needs?|missing|edits?|notes?|lined|lining|opportunit\w*|pollution|spills?|photos?|painting|out of service|inactive|retired|removed) /;
/** Drawing aids, surface features and filtered subsets of a network that is listed in full. */
const NOT_ASSET = / (arrows?|direction|open ?channels?|water ?courses?|permeable|pavement|pavers?|no new|presumed|restrictions?|extensions?|proposed|planned|future|projects?|ponds?|basin boundar\w*|outfall areas?|rain gardens?|bio ?retention|swales?) /;
const SEWER = / (ss|san|sanitary|sewer|sewers|wastewater|waste water|ww|sanmain|sswr) /, STORM = / (storm|stormwater|stormsewer|sd|sw|stm|drain|drains|drainage|culverts?|inlets?|catch ?basins?|cb) /, WATER = / (water|potable|hydrants?|wtr|watermain|reclaimed) /;

/**
 * Corrects or drops a layer whose name contradicts the automatic class. The layer's own name decides first and its
 * service name second; a layer neither of them explains is dropped rather than guessed.
 */
export function refineClass(l: { title: string; service: string; layer: string; noun: string; geometry: 'line' | 'point' }): { layer: string; noun: string } | null {
  const t = words(l.title), s = words(l.service);
  if (WORK_LOG.test(t) || WORK_LOG.test(s) || NOT_ASSET.test(t)) return null;
  const kind = (x: string) => (STORM.test(x) ? 'storm' : SEWER.test(x) ? 'sewer' : WATER.test(x) && !/ (ground|surface|rain) water /.test(x) ? 'water' : null);
  const own = kind(t), net = own ?? kind(s);
  if (l.geometry === 'line') {
    if (/ (trails?|kayak|canoe|routes?) /.test(t)) return null;
    // House connections are kept apart from mains.
    if (net && own !== 'storm' && / (laterals?|services?) /.test(t) && !/ (mains?|service area) /.test(t)) {
      if (net === 'water') return { layer: 'water', noun: 'Water service line (lateral)' };
      if (net === 'sewer') return { layer: 'sewer', noun: 'Sewer service lateral' };
    }
    if (!['water', 'sewer', 'storm'].includes(l.layer)) return own && own !== l.layer ? null : { layer: l.layer, noun: l.noun };
    if (!net) return null;
    if (net === l.layer) return { layer: l.layer, noun: l.noun };
    return own ? { layer: own, noun: own === 'water' ? 'Water main' : own === 'sewer' ? 'Sewer main' : 'Storm sewer' } : null;
  }
  if (/ hydrants? /.test(t)) return { layer: 'water', noun: 'Fire hydrant' };
  if (/ (valves?|curb stops?) /.test(t)) return net === 'water' || (!own && l.layer === 'water') ? { layer: 'water', noun: 'Water valve' } : null;
  if (/ (inlets?|catch ?basins?|cb) /.test(t)) return { layer: 'storm', noun: 'Storm inlet' };
  if (/ (pump|lift) ?stations? /.test(t)) return net === 'sewer' ? { layer: 'sewer', noun: 'Sewer lift station' } : net === 'storm' ? { layer: 'storm', noun: 'Storm pump station' } : net === 'water' ? { layer: 'water', noun: 'Water pump station' } : null;
  if (/ (man ?holes?|mh) /.test(t)) return net === 'sewer' ? { layer: 'sewer', noun: 'Sewer manhole' } : net === 'storm' ? { layer: 'storm', noun: 'Storm manhole' } : null;
  if (/ (poles?) /.test(t) && l.layer === 'pole') return { layer: 'pole', noun: l.noun };
  return null;
}

type Area = [number, number, number, number];
export interface Dup { owner: string; host: string; layer: string; noun: string; geometry: string; n: number; extent: Area; review: string; lastEdit?: string }
const overlap = (a: Area, b: Area) => {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  const size = (x: Area) => Math.max(1e-9, (x[2] - x[0]) * (x[3] - x[1]));
  return (w * h) / Math.min(size(a), size(b));
};
/**
 * One copy of each network: publishers often serve the same layer from several services. Same publisher, same asset,
 * same area and a similar record count (within 15%) is one network; the approved, then newest, then fullest copy stays.
 * An identical record count in the same area is the same data even under another publisher's name.
 */
export function dropCopies<T extends Dup>(list: T[]): T[] {
  const best = [...list].sort((a, b) => Number(b.review === 'approved') - Number(a.review === 'approved') || (b.lastEdit ?? '').localeCompare(a.lastEdit ?? '') || b.n - a.n);
  const kept = new Map<string, T[]>();
  for (const x of best) {
    const k = `${x.layer}|${x.noun}|${x.geometry}`;
    const same = (kept.get(k) ?? []).some((y) => overlap(x.extent, y.extent) > 0.8
      && ((x.n === y.n && x.n > 20) || ((x.owner === y.owner || x.host === y.host) && Math.abs(x.n - y.n) <= 0.15 * Math.max(x.n, y.n))));
    if (!same) kept.set(k, [...(kept.get(k) ?? []), x]);
  }
  return [...kept.values()].flat();
}
