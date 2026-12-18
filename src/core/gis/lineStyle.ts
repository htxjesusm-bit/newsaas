import type { GisFeature } from './types';
import { pipeDiameter } from './vertical';

/**
 * How a published utility record is drawn on the flat map.
 *
 * Public records used to inherit the dotted style of "unknown" confidence, so a city's water mains or a pipeline
 * corridor read as dotted lot lines on imagery. A record an agency or utility publishes as a pipe is drawn as a solid
 * pipe: its accuracy and verification are stated in its details, not hidden in a line pattern that looks like a
 * parcel boundary. Only community mapping (OpenStreetMap) stays dashed, and a proposed record stays dashed whatever
 * its source.
 */
export type Dash = 'solid' | 'dash' | 'dot' | 'dashdot' | 'aerial';

export function publicDash(f: Pick<GisFeature, 'reference' | 'confidence'>): Dash | undefined {
  if (!f.reference) return undefined;
  if (f.confidence === 'proposed') return 'dash';
  return f.reference.class === 'community' ? 'dash' : 'solid';
}

const PIPE_LAYERS = new Set(['water', 'sewer', 'storm', 'gas', 'pipeline']);

/** Line width factor from the record's own diameter: service lines thin, mains normal, trunk and transmission wide. Without a stated size: 1. */
export function pipeWidth(f: GisFeature): number {
  if (!PIPE_LAYERS.has(f.layer) || f.geometry.kind !== 'line') return 1;
  const d = pipeDiameter(f);
  if (!d.stated) return 1;
  const inches = d.m / 0.0254;
  if (inches < 3) return 0.7;
  if (inches <= 6) return 0.9;
  if (inches <= 12) return 1.15;
  if (inches <= 24) return 1.45;
  return 1.8;
}
