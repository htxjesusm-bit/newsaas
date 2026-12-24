/** One street is written many ways: "N MAIN ST" in an address, "North Main Street" on the map, "TX 16" on a sign. */
const DIR: Record<string, string> = { N: 'N', NORTH: 'N', S: 'S', SOUTH: 'S', E: 'E', EAST: 'E', W: 'W', WEST: 'W', NE: 'NE', NORTHEAST: 'NE', NW: 'NW', NORTHWEST: 'NW', SE: 'SE', SOUTHEAST: 'SE', SW: 'SW', SOUTHWEST: 'SW' };
/** Street types and their postal abbreviations (USPS Publication 28, the common ones). */
const TYPE: Record<string, string> = Object.fromEntries(('ALLEY ALY,AVENUE AVE AV,BEND BND,BOULEVARD BLVD,BRANCH BR,CIRCLE CIR,COURT CT,COVE CV,CREEK CRK,CRESCENT CRES,CROSSING XING,DRIVE DR,EXPRESSWAY EXPY,EXTENSION EXT,GLEN GLN,GROVE GRV,HEIGHTS HTS,HIGHWAY HWY,HILL HL,HOLLOW HOLW,LANDING LNDG,LANE LN,LOOP,MANOR MNR,PARKWAY PKWY PKY,PASS,PATH,PIKE,PLACE PL,PLAZA PLZ,POINT PT,RIDGE RDG,ROAD RD,ROUTE RTE,ROW,RUN,SQUARE SQ,STREET ST STR,TERRACE TER TERR,TRACE TRCE,TRAIL TRL TR,TURNPIKE TPKE,VIEW VW,WALK,WAY WY').split(',').flatMap((l) => { const w = l.split(' '); return w.map((x) => [x, w[0]]); }));
const ORDINAL: Record<string, string> = { FIRST: '1ST', SECOND: '2ND', THIRD: '3RD', FOURTH: '4TH', FIFTH: '5TH', SIXTH: '6TH', SEVENTH: '7TH', EIGHTH: '8TH', NINTH: '9TH', TENTH: '10TH' };
/** A numbered highway or county road: only its number is compared, since each source calls its class something else. */
const NUMBERED = /^(?:(?:US|U S|STATE|ST|COUNTY|CO|OLD|FARM TO MARKET|RANCH TO MARKET|TOWNSHIP|[A-Z]{2}) )?(?:HIGHWAY|HWY|ROUTE|RTE|ROAD|RD|CR|SR|SH|FM|RM|TR|US|SPUR|LOOP|[A-Z]{2}) (\d+[A-Z]?)$/;

interface Name { core: string; type: string; dirs: string; whole: string }
const seen = new Map<string, Name | null>();
function parse(s: string): Name | null {
  const had = seen.get(s); if (had !== undefined) return had;
  let t = s.toUpperCase().replace(/['’.]/g, '').replace(/[^A-Z0-9]+/g, ' ').trim(); const dirs: string[] = []; let type = '';
  const w = t.split(' ').filter(Boolean).map((x) => (ORDINAL[x] ?? x).replace(/^(\d+)(ST|ND|RD|TH)$/, '$1')); // "68 Street" is 68th Street
  if (w.length === 2 && /^\d+[A-Z]?$/.test(w[0]) && /^(HWY|HIGHWAY)$/.test(w[1])) w.reverse();
  const words = [...w];
  const number = (x: string[]) => NUMBERED.exec(x.join(' '))?.[1];
  let n = number(w);
  if (!n && w.length > 1) {
    while (w.length > 1 && DIR[w[w.length - 1]]) dirs.push(DIR[w.pop()!]);
    if (w.length > 1 && TYPE[w[w.length - 1]]) type = TYPE[w.pop()!];
    while (w.length > 1 && DIR[w[0]]) dirs.push(DIR[w.shift()!]);
    n = number(type ? [...w, type] : w);
  }
  t = n ? `#${n}` : w.join('');
  const out = t ? { core: DIR[t] ?? t, type: n ? '' : type, dirs: dirs.sort().join(), whole: n ? t : (type && words.length > 1 && TYPE[words[words.length - 1]] ? words.slice(0, -1) : words).join('') } : null;
  if (seen.size > 20_000) seen.clear();
  seen.set(s, out); return out;
}
/** Whether two names mean one street. A type or direction that only one of them gives does not tell them apart. */
export function sameStreet(a: string, b: string): boolean {
  const x = parse(a), y = parse(b);
  return !!x && !!y && x.core === y.core && (!x.type || !y.type || x.type === y.type) && (!x.dirs || !y.dirs || x.dirs === y.dirs);
}
/** One letter added, dropped or changed. */
function nearly(a: string, b: string): boolean {
  if (a === b) return true; if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 5) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++; let j = 0; while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}
/**
 * Whether two names are likely one street spelled two ways: "Forest Hill" and "Forest Hills", "East Ridge" and "Eastridge", or
 * another type ("Raymond Drive", "Raymond Street"). Only for a street that is on the map under no name of its own. Never for
 * numbered streets: 274th Street and 274th Place are two streets.
 */
export function likeStreet(a: string, b: string): boolean {
  const x = parse(a), y = parse(b); if (!x || !y || /\d/.test(x.core + y.core)) return false;
  return (nearly(x.core, y.core) && (!x.dirs || !y.dirs || x.dirs === y.dirs)) || x.whole === y.whole;
}
