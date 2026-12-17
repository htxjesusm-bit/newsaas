/**
 * Dense city blocks hold tens of thousands of lines. Laying out a name for each one made the browser tab run out of
 * room and crash (Seattle, 2026-12-17), though the map can show only a few hundred before they collide. Above
 * `MAX_LABELS`, one name is kept per patch of ground: the selected line's, then the topmost layer's, then the longest
 * line's. Only names are left out, never lines; closer in, fewer lines are loaded and every name is back.
 */
export const MAX_LABELS = 2500;
export interface LabelSpot { at: [number, number]; z: number; lengthM: number }

export function thinLabels<T extends LabelSpot>(labels: T[], max = MAX_LABELS): T[] {
  if (labels.length <= max) return labels;
  const ranked = [...labels].sort((a, b) => b.z - a.z || b.lengthM - a.lengthM);
  const mPerLng = 111_320 * Math.cos((ranked[0].at[0] * Math.PI) / 180);
  for (let cell = 10; cell <= 320; cell *= 2) {
    const taken = new Set<string>();
    const kept = ranked.filter((l) => { const k = `${Math.floor((l.at[0] * 110_540) / cell)},${Math.floor((l.at[1] * mPerLng) / cell)}`; return !taken.has(k) && !!taken.add(k); });
    if (kept.length <= max) return kept;
  }
  return ranked.slice(0, max);
}
