/**
 * Which system a publisher's own word for a pipe or manhole means. Used when a table holds storm drains and sewage together
 * (scripts/check-us-mixed.mts finds them, scripts/build-us-catalog.mts lists each half under its own name).
 * Combined sewers carry both and stay with the sewers, and so do their overflow pipes: words for them mean neither here.
 */
export type System = 'storm' | 'sewer' | '';
const COMBINED = /comb|cso|both|overflow|storm.*(\bsan|sewage|waste)|(\bsan|sewage|waste).*storm/i;
const STORM = /^(storm|strom|stm|strm|swr?m|sw|sd|ms4|drainage|surface ?water)([ _/,.-]|$)|^storm ?(water|drain|sewer)/i;
const SEWER = /^(sanit\w*|sanatary|san|ss|sewage|sewer|waste ?water|ww|foul)([ _/,.-]|$)/i;
/** A sewer by name only, "Sewer Main": it says nothing about the system when the table's other values say "Storm sewer". */
export const systemOf = (word: string): System => {
  const w = word.trim().replace(/^(private|public|city|county|town)[ _-]+(?=\w)/i, ''); // Bowling Green, Ohio: "Private Storm"
  return !w || COMBINED.test(w) ? '' : STORM.test(w) ? 'storm' : SEWER.test(w) ? 'sewer' : '';
};
