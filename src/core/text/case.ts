/**
 * Smart capitalization, shared by the whole app (input blur, saving records, headings).
 *
 * Safety rule: only words typed entirely in lowercase letters are changed. Anything with a capital letter
 * (iPhone, McAllen, ExxonMobil, AT&T), a digit (F-102, 3B, I-45), an @, a slash or a dot inside it (emails,
 * URLs, file names) is left exactly as typed. Running a formatter twice gives the same result.
 */
export type TextCase = 'person' | 'company' | 'place' | 'title' | 'sentence';

/** Short words kept lowercase inside titles, company names and places (never as the first or last word). */
const MINOR = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'so', 'yet', 'as', 'at', 'by', 'in', 'of', 'off', 'on', 'per', 'to', 'up', 'via', 'vs', 'with', 'from', 'into', 'over']);
/** Written in capitals when typed in lowercase. Kept to unambiguous business and fiber-industry terms. */
const ACRONYMS = new Set([
  'llc', 'llp', 'lp', 'pllc', 'usa', 'at&t', 'b&o',
  'ftth', 'fttp', 'fttx', 'ftta', 'gpon', 'xgs-pon', 'olt', 'ont', 'onu', 'fdh', 'fdc', 'mst', 'otdr', 'opgw', 'adss', 'hdd',
  'isp', 'ilec', 'clec', 'hvac', 'gis', 'osp', 'noc', 'cpe', 'dsl', 'nid', 'pon', 'rf', 'ac', 'dc',
]);
const NAME_PARTICLES = new Set(['van', 'von', 'der', 'den', 'de', 'del', 'della', 'di', 'da', 'du', 'la', 'le', 'dos', 'das', 'bin', 'ibn']);
const NAME_SUFFIXES: Record<string, string> = { jr: 'Jr', sr: 'Sr', ii: 'II', iii: 'III', iv: 'IV', md: 'MD', phd: 'PhD', pe: 'PE', cpa: 'CPA' };
const STATES = new Set(('al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc pr vi gu').split(' '));
const DIRECTIONS = new Set(['ne', 'nw', 'se', 'sw']);
/** Road prefixes written in capitals before a number: "fm 1960" → "FM 1960", "us 59" → "US 59". */
const ROAD_PREFIXES = new Set(['fm', 'cr', 'sh', 'us', 'rm', 'sr', 'hwy']);

/** A word we may change: lowercase letters, optionally joined by ' ’ - or &. */
const PLAIN = /^[a-z]+(?:['’&-][a-z]+)*$/;
/** A name word with only its first letter capitalized, as typing or a phone keyboard leaves it. */
const STARTED_NAME = /^[A-Z][a-z]*(?:['’-][a-z]+)*$/;

const cap = (w: string) => (w ? w[0].toUpperCase() + w.slice(1) : w);
const capParts = (w: string, each: (p: string, i: number) => string) => w.split('-').map(each).join('-');

function capApostrophe(w: string) {
  // o'neil → O'Neil, d'angelo → D'Angelo; longer prefixes keep a plain possessive: "rick's" → "Rick's".
  const m = /^([a-z])(['’])([a-z]+)$/.exec(w);
  return m ? `${m[1].toUpperCase()}${m[2]}${cap(m[3])}` : cap(w);
}

function personWord(w: string, i: number): string {
  if (i > 0 && (w === 'and' || w === '&')) return w; // lists of names: "john and sara"
  if (NAME_SUFFIXES[w.replace(/\./g, '')] && i > 0) return NAME_SUFFIXES[w.replace(/\./g, '')];
  if (i > 0 && NAME_PARTICLES.has(w)) return w;
  return capParts(w, (p) => (/^mc[a-z]{2,}$/.test(p) ? `Mc${cap(p.slice(2))}` : capApostrophe(p)));
}

function titleWord(w: string, i: number, last: boolean): string {
  if (ACRONYMS.has(w)) return w.toUpperCase();
  if (i > 0 && !last && MINOR.has(w)) return w;
  return capParts(w, (p) => (ACRONYMS.has(p) ? p.toUpperCase() : capApostrophe(p)));
}

interface Tok { lead: string; core: string; trail: string; sep: string }

function tokenize(s: string): Tok[] {
  const out: Tok[] = [];
  const re = /(\S+)(\s*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const [, word, sep] = m;
    const lm = /^[("'“‘[]*/.exec(word)![0];
    const rest = word.slice(lm.length);
    const tm = /[)"'”’\],.;:!?]*$/.exec(rest)![0];
    out.push({ lead: lm, core: rest.slice(0, rest.length - tm.length), trail: tm, sep });
  }
  return out;
}

const join = (toks: Tok[], leading: string) => leading + toks.map((t) => t.lead + t.core + t.trail + t.sep).join('');

function words(value: string, kind: Exclude<TextCase, 'sentence'>): string {
  const leading = /^\s*/.exec(value)![0];
  const toks = tokenize(value.slice(leading.length));
  const n = toks.length;
  toks.forEach((t, i) => {
    const w = t.core;
    if (kind === 'person' && STARTED_NAME.test(w) && !PLAIN.test(w)) {
      // "Mcdonald", "O'neil", "Mary-jane" (first letter capitalized while typing): finish the name pattern only.
      t.core = capParts(w, (p) => (/^Mc[a-z]{2,}$/.test(p) ? `Mc${cap(p.slice(2))}` : /^[A-Z]['’][a-z]+$/.test(p) ? p.slice(0, 2) + cap(p.slice(2)) : cap(p)));
      return;
    }
    if (!PLAIN.test(w)) return;
    const next = toks[i + 1]?.core ?? '';
    const prev = toks[i - 1];
    const last = i === n - 1 || /[,:;]/.test(t.trail);
    if (kind === 'person') { t.core = personWord(w, i); return; }
    if (kind === 'place') {
      const afterComma = Boolean(prev && /,$/.test(prev.trail));
      if (STATES.has(w) && (afterComma || i === n - 1 || /^\d{5}/.test(next))) { t.core = w.toUpperCase(); return; }
      if (DIRECTIONS.has(w)) { t.core = w.toUpperCase(); return; }
      if (ROAD_PREFIXES.has(w) && /^\d/.test(next)) { t.core = w === 'hwy' ? 'Hwy' : w.toUpperCase(); return; }
      if (w === 'po' && /^box$/i.test(next)) { t.core = 'PO'; return; }
    }
    t.core = titleWord(w, i, last);
  });
  return join(toks, leading);
}

/** Sentence case for descriptions and notes: capitalizes the start of each sentence and the word "i". Nothing else. */
function sentence(value: string): string {
  return value
    .replace(/(^\s*|[.!?]\s+|\n\s*)([("'“]?)([a-z]+)(?=[\s,.;:!?)'"’”-]|$)/g, (_all: string, pre: string, q: string, w: string) => `${pre}${q}${cap(w)}`)
    .replace(/(^|\s)i(?=['’]|\s|[,.;:!?]|$)/g, '$1I');
}

/** Formats text for display or storage. Empty and non-string values are returned unchanged. */
export function smartCase<T>(value: T, kind: TextCase): T {
  if (typeof value !== 'string' || !/[a-z]/.test(value)) return value;
  return (kind === 'sentence' ? sentence(value) : words(value, kind)) as T;
}

export const personCase = (v: string) => smartCase(v, 'person');
export const companyCase = (v: string) => smartCase(v, 'company');
export const placeCase = (v: string) => smartCase(v, 'place');
export const titleCase = (v: string) => smartCase(v, 'title');
export const sentenceCase = (v: string) => smartCase(v, 'sentence');

/**
 * Title case for headings and navigation labels (Card, Modal, TabBar, section and sign-in headings).
 * Plain strings only: a heading that is already a React element is left as the page built it.
 */
export function headingCase<T>(v: T): T {
  return typeof v === 'string' ? smartCase(v, 'title') : v;
}

/**
 * Which formatter a form field uses, from its label. Only unambiguous labels are mapped: a bare "Name" or "Owner"
 * could be a person, a product or a technical identifier, so those are left to the per-record rules in
 * core/data/normalize.ts. Emails, passwords, codes, numbers and IDs never match.
 */
const LABEL_RULES: Array<[RegExp, TextCase]> = [
  [/^(first name|last name|full name|your name|contact name|foreman|technician|inspector|emergency contact|customer representative|person|assigned to|crew members on site)$/, 'person'],
  [/^(company name|business name|customer|client|vendor \/ payee|vendor|manufacturer)$/, 'company'],
  [/^(location|city, state|city|state|street address|address|headquarters|work locations)$/, 'place'],
  [/^(project name|crew name|job title|title|document name|certification name|task|item|milestone|phase name)$/, 'title'],
  [/^(description|details|notes?|scope of work|instructions|what happened\??|what is wrong|what is required\??|what did you check\??|reason|root cause|immediate actions taken|delays|obstacles|safety observations|work completed|weather|materials used|message|technician’s statement|people \/ equipment involved)$/, 'sentence'],
];

export function caseForLabel(label: string): TextCase | null {
  const l = label.toLowerCase().replace(/\s*\*$/, '').replace(/\s*\((optional)\)$/, '').trim();
  for (const [re, kind] of LABEL_RULES) if (re.test(l)) return kind;
  return null;
}
