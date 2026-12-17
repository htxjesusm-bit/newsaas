import type { RefLayerId } from './gisRegistry.js';

/** Handholes, vaults, cabinets and splice closures of power, signal and telecom networks. Pipe vaults and burial vaults are not. */
export function osp(text: string): { layer: RefLayerId; noun: string } | null {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  // Lowercased names run together ("fibersplicepoint"), so the words that matter need no space before them.
  const fiber = /fiber|fibre|telecom/.test(t) || / (fib(er|re)s?|fiberoptics?|ftth|telecom\w*|tele(com|phone)|comms?|communications?|its|broadband|osp) /.test(t), power = /electric|signal/.test(t) || / (electric\w*|power|primary|secondary|transformers?|switch|lighting|street ?lights?|signals?|traffic|utility) /.test(t);
  if (/splices? |splice ?(closure|case|enclosure|point|can|box|location)/.test(t) && (fiber || /splice ?(closure|case|enclosure|point|can)/.test(t)) && !/ (water|sewer|gas|storm) /.test(t)) return { layer: 'splice_closure', noun: fiber ? 'Fiber splice closure' : power ? 'Electric splice' : 'Splice closure' };
  if (/hand ?holes? |pull ?box(es)? | pull ?cans? /.test(t)) return { layer: 'handhole', noun: fiber ? 'Fiber handhole or pull box' : power ? 'Electric handhole or pull box' : 'Handhole or pull box' };
  if (/vaults? /.test(t) && (fiber || power) && !/ (water|sewer|storm\w*|gas|meters?|valves?|burial|cemeter\w*|toilets?|treatment|prv|septic|drain\w*) /.test(t)) return { layer: 'vault', noun: fiber ? 'Telecom vault' : 'Electric vault' };
  if (/(cabinets?|pedestals?) | (fdhs?|fiber hubs?) /.test(t) && (fiber || power || / fdhs? /.test(t)) && !/ (water|sewer|charg\w*|marina|campground|rv) /.test(t)) return { layer: 'cabinet', noun: fiber ? 'Fiber or telecom cabinet' : / (signals?|traffic) /.test(t) ? 'Traffic signal cabinet' : 'Electric cabinet or pedestal' };
  return null;
}
