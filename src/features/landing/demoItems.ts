export type DemoKind = 'storm' | 'water' | 'gas' | 'fiber' | 'structure';
export type DemoView = 'surface' | 'both' | 'underground';
/** What the 3D street section shows. Illustrative, with typical depths; the colors are the map's (core/gis/utilityKind.ts). */
export const DEMO_ITEMS: { id: DemoKind; label: string; depth: string; color: string; /** What it is and what it connects to, shown when picked. */ about: string }[] = [
  { id: 'storm', label: 'Storm sewer', depth: 'about 10 ft down', color: '#16a34a', about: 'A large concrete pipe, the deepest here. The curb inlet and the manhole both drain into it.' },
  { id: 'water', label: 'Water main', depth: 'about 5 ft down', color: '#2563eb', about: 'A large pressurized pipe with joints and a valve. One branch crosses to the fire hydrant.' },
  { id: 'gas', label: 'Gas line', depth: 'about 5 ft down', color: '#eab308', about: 'Runs along the far side of the street, with a small service line to a property.' },
  { id: 'fiber', label: 'Fiber in conduit', depth: 'about 3 ft down', color: '#dc2626', about: 'Six conduits carrying fiber-optic cable between a vault and a handhole. One crosses under the road.' },
  { id: 'structure', label: 'Vault and manhole', depth: 'reach the surface', color: '#c9c5bd', about: 'Access points: a vault and handholes for fiber, and a manhole down to the storm sewer.' },
];
