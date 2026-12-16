/** Splits geocoder labels ("1600 Smith St, Houston, TX, 77002") into the fields a project stores. */
const STATES: Record<string, string> = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA', Colorado: 'CO', Connecticut: 'CT', Delaware: 'DE', 'District of Columbia': 'DC', Florida: 'FL', Georgia: 'GA', Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA', Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME', Maryland: 'MD', Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS', Missouri: 'MO', Montana: 'MT', Nebraska: 'NE', Nevada: 'NV', 'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM', 'New York': 'NY', 'North Carolina': 'NC', 'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK', Oregon: 'OR', Pennsylvania: 'PA', 'Rhode Island': 'RI', 'South Carolina': 'SC', 'South Dakota': 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT', Vermont: 'VT', Virginia: 'VA', Washington: 'WA', 'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY', 'Puerto Rico': 'PR',
};
const CODES = new Set([...Object.values(STATES), 'VI', 'GU', 'AS', 'MP']);
const stateCode = (s: string) => (CODES.has(s.toUpperCase()) ? s.toUpperCase() : Object.entries(STATES).find(([n]) => n.toLowerCase() === s.toLowerCase())?.[1]);

export interface AddressParts { street: string; cityState: string; zip: string }

/** Null when the label has no recognizable US city and state: nothing is guessed. */
export function parseAddressLabel(label: string): AddressParts | null {
  const parts = label.replace(/\s*\([^)]*\)\s*$/, '').split(',').map((p) => p.trim()).filter(Boolean);
  if (/^(usa|united states|us)$/i.test(parts[parts.length - 1] ?? '')) parts.pop();
  let zip = '';
  if (/^\d{5}(-\d{4})?$/.test(parts[parts.length - 1] ?? '')) zip = parts.pop()!;
  const last = /^(.*?)(?:\s+(\d{5}(?:-\d{4})?))?$/.exec(parts.pop() ?? '');
  const state = last ? stateCode(last[1].trim()) : undefined;
  if (last?.[2]) zip = last[2];
  const city = parts.pop();
  if (!state || !city) return null;
  return { street: parts.join(', '), cityState: `${city}, ${state}`, zip };
}
