import { ESTIMATE_NOTE, isHomeLine, isPossible } from '@/core/gis/estimatedPipes';
import { pathLengthM } from '@/core/gis/geo';
import type { GisFeature } from '@/core/gis/types';

/** What an estimated pipe is and is not. It has no publisher, size, material or depth, so none is shown. */
export function EstimateDetail({ f, onZoom }: { f: GisFeature; onZoom: (f: GisFeature) => void }) {
  const service = isHomeLine(f), own = /private/i.test(f.name), possible = isPossible(f), ft = f.geometry.kind === 'line' ? Math.round(pathLengthM(f.geometry.path) * 3.28084) : 0;
  return (
    <div className="gstack" data-testid="estimate-detail">
      <h3 className="gh">{f.name}</h3>
      <p className="gwarn" role="note">{ESTIMATE_NOTE}</p>
      <p className="gsub">{own
        ? `No public ${f.layer} main is known near this building, so it probably has its own ${f.layer === 'water' ? 'well' : 'septic system'}. This short line only says that. Where it lies on the property is unknown.`
        : service && f.layer === 'storm'
        ? 'This line may well not exist. Most homes send rain from the roof and yard over the ground to the street, not through a pipe. The line only shows where a connection to the storm drain would run if there is one.'
        : possible && f.layer === 'storm'
        ? 'No public storm drain system is known here, so this pipe may well not exist. Roads in such places mostly drain into ditches beside them. The line only shows where a storm drain would run if there is one.'
        : possible
        ? `No public ${f.layer} system is known here, so this pipe may well not exist. Buildings in such places mostly have their own ${f.layer === 'water' ? 'well' : 'septic system'}. The line only shows where a ${service ? 'connection' : 'main'} would run if there is one.`
        : service
        ? 'No published record shows how this building is connected. The line runs straight from the building to the nearest main, and the real one may be somewhere else.'
        : `No published record shows a ${f.layer === 'storm' ? 'storm drain' : `${f.layer} main`} along this street. The line follows the street, and the real pipe may be on the other side, on another street, or not there at all.${f.layer === 'storm' ? ' Storm drains are the least certain: where real ones are published, only about half of these estimates have one nearby.' : ''}`}</p>
      <dl className="gfacts"><div><dt>Drawn length</dt><dd>{ft.toLocaleString('en-US')} ft</dd></div><div><dt>Size, material, depth</dt><dd>Unknown</dd></div><div><dt>Laid out from</dt><dd>US Census streets, FEMA buildings and federal address points, {own || possible ? 'areas without a known public system' : f.layer === 'water' ? 'EPA water service areas, Census urban areas and towns' : 'Census urban areas and towns'}</dd></div></dl>
      <div className="gbtns"><button className="btn btn--secondary btn--sm" onClick={() => onZoom(f)}>Zoom to it</button></div>
    </div>
  );
}
