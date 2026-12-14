/**
 * What a fiber or telecom record says about itself: placement (aerial / underground / submarine), network tier
 * (long-haul, middle-mile, last-mile, drop), status (existing / proposed / abandoned), owner and fiber count.
 *
 * Read only from the record's own attributes. Coded values the publisher does not explain (e.g. InstallMethod = 2)
 * are ignored, never guessed. Each fact keeps the field it came from, so the map can show "as stated in <field>".
 * Nothing here is derived from the line's shape, location or the layer's title.
 */
export interface FiberFacts {
  place?: 'aerial' | 'underground' | 'submarine';
  tier?: 'long_haul' | 'middle_mile' | 'last_mile' | 'drop';
  status?: 'existing' | 'proposed' | 'abandoned';
  owner?: string;
  fibers?: number;
  /** Field each fact was read from: { place: 'Aerial_or_Underground', … }. */
  from: Partial<Record<'place' | 'tier' | 'status' | 'owner' | 'fibers', string>>;
}

const PLACE_KEY = /placement|aerial|underground|install.?(method|type)|plant|^type$|^pwtype$|line.?type|cable.?type|type_of_pipe|^mode$|^location$|^construction$|^ug_?oh$|^facility.?type$|^subtype/i;
const TIER_KEY = /tier|class|category|network|^type$|purpose|designat|span.?type|cable.?(name|type|class)|^route|usage|function|^level$/i;
const STATUS_KEY = /status|lifecycle|phase|^built$|install.?status|^existing$|^condition$|^state$|^stage$/i;
const OWNER_KEY = /^(owner|owned.?by|fiber.?owner|cable.?owner|provider|carrier|operator|company|owner.?name)$/i;
const FIBERS_KEY = /fiber.?count|number.?of.?fibers|^total.?number.?of.?fibers$|^strands?$|strand.?count|fo_strand|^fibers$|^count_?fiber/i;

const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function placeOf(v: string): FiberFacts['place'] | undefined {
  if (/\b(aerial|overhead|ohd?|pole|strand ?mount|lashed)\b/i.test(v)) return /\bunderground\b/i.test(v) ? undefined : 'aerial';
  if (/\b(underground|buried|direct.?bur\w*|ug|conduit|duct|bore\w*|trench\w*|plow\w*|vault)\b/i.test(v)) return 'underground';
  if (/\b(submarine|undersea|marine|subsea)\b/i.test(v)) return 'submarine';
  return undefined;
}
function tierOf(v: string): FiberFacts['tier'] | undefined {
  if (/long.?haul|backbone|inter.?city|intercity|core\b|national/i.test(v)) return 'long_haul';
  if (/middle.?mile|transport|regional|ring\b/i.test(v)) return 'middle_mile';
  if (/\bdrops?\b|service.?(line|drop)/i.test(v)) return 'drop';
  if (/last.?mile|distribution|feeder|lateral|access|ftt[hxp]|local/i.test(v)) return 'last_mile';
  return undefined;
}
function statusOf(v: string): FiberFacts['status'] | undefined {
  if (/propos|plann|design|future|pending|permit|planned/i.test(v)) return 'proposed';
  if (/abandon|retired|inactive|removed|dead|out of service|decommission/i.test(v)) return 'abandoned';
  if (/^(active|in.?service|existing|installed|constructed|built|yes|complete[d]?|operational|live)$/i.test(v)) return 'existing';
  return undefined;
}

export function fiberFacts(attrs: Record<string, unknown>): FiberFacts | undefined {
  const out: FiberFacts = { from: {} };
  for (const [k, raw] of Object.entries(attrs)) {
    const v = s(raw);
    if (!out.place && v && PLACE_KEY.test(k)) { const p = placeOf(v); if (p) { out.place = p; out.from.place = k; } }
    if (!out.tier && v && TIER_KEY.test(k)) { const t = tierOf(v); if (t) { out.tier = t; out.from.tier = k; } }
    if (!out.status && v && STATUS_KEY.test(k)) { const st = statusOf(v); if (st) { out.status = st; out.from.status = k; } }
    if (!out.owner && v && OWNER_KEY.test(k) && !/^\d+$/.test(v) && !/^(unknown|n\/?a|none|null|other)$/i.test(v)) { out.owner = v.slice(0, 80); out.from.owner = k; }
    if (out.fibers === undefined && FIBERS_KEY.test(k)) {
      const n = typeof raw === 'number' ? raw : /^\d{1,4}$/.test(v) ? Number(v) : NaN;
      if (Number.isInteger(n) && n > 0 && n <= 6912) { out.fibers = n; out.from.fibers = k; }
    }
  }
  // A drop-ID field (FIBERDROP-00016) states that the record is a service drop.
  if (!out.tier) { const k = Object.keys(attrs).find((x) => /^drop_?id$/i.test(x) && s(attrs[x])); if (k) { out.tier = 'drop'; out.from.tier = k; } }
  return Object.keys(out.from).length ? out : undefined;
}
