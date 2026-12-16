export type DemoKind = 'storm' | 'water' | 'gas' | 'fiber' | 'structure';
export type DemoView = 'surface' | 'both' | 'underground';
/** What the 3D street section shows. Illustrative, with typical depths; the colors are the map's (core/gis/utilityKind.ts). */
export const DEMO_ITEMS: { id: DemoKind; label: string; depth: string; color: string }[] = [
  { id: 'storm', label: 'Storm sewer', depth: 'about 10 ft down', color: '#16a34a' },
  { id: 'water', label: 'Water main', depth: 'about 5 ft down', color: '#2563eb' },
  { id: 'gas', label: 'Gas line', depth: 'about 5 ft down', color: '#eab308' },
  { id: 'fiber', label: 'Fiber in conduit', depth: 'about 3 ft down', color: '#dc2626' },
  { id: 'structure', label: 'Vault and manhole', depth: 'reach the surface', color: '#c9c5bd' },
];
