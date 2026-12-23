/**
 * Private septic systems (2026-12-23). Health departments and state agencies publish them as permits, tanks or a mark on
 * the property: one record says that a building treats its own sewage. Nearly all are placed on the parcel or address,
 * not on the tank, and the label says so. Agencies call them septic, POWTS (Wisconsin), SSTS (Minnesota), OSTDS (Florida),
 * OSSF (Texas), OWTS, OSS or on-site sewage.
 */
export const SEPTIC_RECORD = 'Septic system (property record)', SEPTIC_TANK = 'Septic tank', SEPTIC_LINE = 'Septic system line';
export const isSeptic = (noun: string): boolean => /^septic /i.test(noun);

const plain = (t: string) => ` ${t.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/[^A-Za-z0-9]+/g, ' ').toLowerCase()} `;
const SAYS = / (septics?|powts|ostds|owts|ssts|ossfs?|osds|cesspools?|leach ?fields?|septic\w*|(private )?on ?site (sewage|wastewater|sanitary|septic)|(subsurface|private|individual) (sewage|wastewater) (disposal|treatment)?|sewage disposal systems?|oss (systems?|permits?|records?|tanks?|locations?|sites?)) /;
// Studies, programs, haulers and areas about septic systems; systems that are gone, failing or only applied for.
const ABOUT = / (pump\w*|haulers?|hauling|receiv\w+|dump\w*|spread\w*|septage|suitab\w*|soils?|perc|percolation|setbacks?|buffers?|abandon\w*|remov\w*|fail\w*|complaints?|violations?|projects?|proposed|planned|contractors?|installers?|density|counts?|per|priority|risk|vulnerab\w*|eligib\w*|grants?|loans?|conversions?|convert\w*|to sewer|areas?|zones?|zoning|district|boundar\w*|tests?|demo|sample|heat|hot ?spots?|no septic|not septic|non septic|applications?|denied|expired|load\w*|nitrogen|model\w*|study|survey\w*|responses?|vacant|sewered|business\w*|licensed|possible|repair\w*|needs|replac\w*|bedrock|geolog\w*|proximity|near|within|census|heatmap|decommission\w*|wells?|label\w*|annotation|assessment|potential\w*|estimated|summary|tracker|request\w*|training|template) /;
/** Names that say nothing themselves: the service must then be about septic systems, and nothing else may be named. */
const PLAIN = /^ ((sde|gis|dbo|public|view|all|active|existing|current|county|health|eh|merged|systems?|permits?|permitted|records?|tanks?|points?|locations?|sites?|components?|lines?|pipes?|laterals?|drain|fields?|distribution|collection|inventory|properties|features|layer|\d+) )+$/;

/** What a layer of septic systems is called, or null when it holds something else. A plain name ("Permits") counts under a service about septic systems only. */
export function septicNoun(title: string, service: string, geometry: 'line' | 'point'): string | null {
  const t = plain(title), s = plain(service.split(' / ').pop() ?? '');
  if (ABOUT.test(t) || !(SAYS.test(t) || (SAYS.test(s) && PLAIN.test(t)))) return null;
  if (!SAYS.test(t) && ABOUT.test(s)) return null;
  if (geometry === 'line') return / (lines?|pipes?|laterals?|components?|fields?) /.test(t) || / (lines?|pipes?) /.test(s) ? SEPTIC_LINE : null;
  return / tanks? /.test(t) && !/ holding /.test(t) ? SEPTIC_TANK : SEPTIC_RECORD;
}
