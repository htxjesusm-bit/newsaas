import { Link } from 'react-router-dom';
import { useState } from 'react';
import { Copy, ExternalLink, Map } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button, ButtonLink } from '@/components/ui/Button';
import type { TabProps } from '../shared';

export function MapTab({ project }: TabProps) {
  const [copied, setCopied] = useState('');
  const g = project.gps;
  const coords = g ? `${g.lat.toFixed(6)}, ${g.lng.toFixed(6)}` : '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(coords); setCopied('Copied'); } catch { setCopied('Copy is not available in this browser'); }
    setTimeout(() => setCopied(''), 2000);
  };
  const d = 0.01;
  return (
    <div className="grid grid--two">
      <Card title="Project location" subtitle={project.address}>
        {g ? (
          <>
            <dl className="facts"><div><dt>GPS (WGS 84)</dt><dd>{coords}</dd></div><div><dt>Area</dt><dd>{project.location}</dd></div></dl>
            <div className="btn-row">
              <ButtonLink to={`/mapping?project=${project.id}`} size="sm" variant="primary" icon={<Map size={14} />}>Open project map</ButtonLink>
              <Button size="sm" icon={<Copy size={14} />} onClick={copy}>Copy coordinates</Button>
              <a className="btn btn--secondary btn--sm" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lng}#map=16/${g.lat}/${g.lng}`}><ExternalLink size={14} /> Open in OpenStreetMap</a>
              <span className="sub" role="status">{copied}</span>
            </div>
          </>
        ) : <p className="empty">No GPS location recorded. Add coordinates in Settings.</p>}
      </Card>
      <Card title="Map preview" subtitle="OpenStreetMap, shown for orientation only" action={<Link className="link" to={`/mapping?project=${project.id}`}>Open in Mapping →</Link>}>
        {g ? (
          <iframe className="map-frame" title={`Map near ${project.address}`} loading="lazy" src={`https://www.openstreetmap.org/export/embed.html?bbox=${g.lng - d}%2C${g.lat - d}%2C${g.lng + d}%2C${g.lat + d}&layer=mapnik&marker=${g.lat}%2C${g.lng}`} />
        ) : <p className="empty">Add GPS coordinates to see a preview.</p>}
        <p className="note">This is a general-purpose public map. Routes, utilities and as-built data are not shown. Use the project map for routes and recorded infrastructure. Maps never replace 811 locates.</p>
      </Card>
    </div>
  );
}
