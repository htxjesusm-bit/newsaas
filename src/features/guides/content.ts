/**
 * Public guides for contractors who search for utility maps. Each one answers a real question on its own, with rules
 * quoted from the official source it links to. Keep every number true to that source, and never say here how many
 * records Ractify holds or where it reads them (owner's decision: only the landing page gives totals).
 */
export interface GuideTable { caption: string; head: string[]; rows: string[][] }
export interface GuideSection { h: string; p?: string[]; steps?: string[]; list?: string[]; table?: GuideTable }
export interface Guide {
  path: string; label: string; tab: string; title: string; description: string;
  /** The short answer, first on the page. */
  lede: string; sections: GuideSection[]; faq: { q: string; a: string }[]; sources: { name: string; url: string }[]; updated: string;
}

const UPDATED = '2026-12-28';
const OSHA = { name: 'OSHA 29 CFR 1926.651, Specific excavation requirements', url: 'https://www.ecfr.gov/current/title-29/section-1926.651' };
const COVER = { name: '49 CFR 192.327, Cover', url: 'https://www.ecfr.gov/current/title-49/section-192.327' };
const SERVICE = { name: '49 CFR 192.361, Service lines: installation', url: 'https://www.ecfr.gov/current/title-49/section-192.361' };
const MARKERS = { name: '49 CFR 192.707, Line markers', url: 'https://www.ecfr.gov/current/title-49/section-192.707' };
const CGA = { name: 'Common Ground Alliance, 811 in your state', url: 'https://811beforeyoudig.com/811-in-your-state/' };
const CROSSBORE = { name: 'PHMSA, review of cross bore practices (2014)', url: 'https://www.phmsa.dot.gov/sites/phmsa.dot.gov/files/docs/technical-resources/pipeline/gas-distribution-integrity-management/66016/metaanalysiscrossborepractices07102014-final-r3.pdf' };

export const GUIDES: Guide[] = [
  {
    path: '/utility-maps', label: 'Utility maps', updated: UPDATED,
    tab: 'Underground Utility Maps for Construction | Ractify',
    title: 'Underground utility maps for construction',
    description: 'What underground utility maps show, how to look one up by address, how accurate they are and what to check before you dig. A plain guide for contractors.',
    lede: 'An underground utility map shows where water, sewer, storm drain, gas, electric and communication lines are recorded. Ractify puts those records on one map, so a contractor can type an address and see what is on record before the crew mobilizes.',
    sections: [
      { h: 'What each utility map shows', table: { caption: 'Utilities, their paint color and who holds the records', head: ['Utility', 'Marking color', 'Usually on record', 'Who to ask for the rest'], rows: [
        ['Water', 'Blue', 'Mains, valves, hydrants, sizes and materials', 'City, county or water district'],
        ['Sewer', 'Green', 'Gravity mains, force mains, manholes and their depths', 'City, county or sewer district'],
        ['Storm drain', 'Green', 'Pipes, inlets, manholes, culverts and outfalls', 'Public works or the road owner'],
        ['Gas and petroleum', 'Yellow', 'Large transmission pipelines; local gas mains only in some places', 'The gas company or pipeline operator'],
        ['Electric', 'Red', 'Circuits, transmission lines, poles; buried cable in some places', 'The electric company'],
        ['Phone, cable and fiber', 'Orange', 'City-owned conduit and fiber; private routes are rarely published', 'Each phone, cable and fiber company'],
        ['Reclaimed water and irrigation', 'Purple', 'Reclaimed mains in some cities', 'The water provider or property owner'],
      ] } },
      { h: 'How to look up utilities at an address', steps: [
        'Search the street address and look at the whole block, not only the lot. Mains usually run in the street or the easement behind the houses.',
        'Go through the utilities one by one: water, sewer, storm drain, gas, electric, then phone, cable and fiber.',
        'Open each line and read who published it, when, and its size, material and depth. A record without a date deserves less trust.',
        'Write down which utilities have no record. That is a question for the owner, not a sign that the ground is clear.',
        'Request 811 locates in time for your state, and ask private owners about lines past the meter.',
        'Expose the lines you will cross. Only a test hole shows the true position and depth.',
      ] },
      { h: 'How accurate is a utility map?', p: ['It depends on how the line got onto the map. Engineers sort utility information into four quality levels, set out in the ASCE 38 standard.'], table: { caption: 'Utility quality levels', head: ['Level', 'Where the position comes from', 'What it is good for'], rows: [
        ['D', 'Old drawings, records and memory', 'Early planning'],
        ['C', 'Records matched to what is visible, such as valves and manholes', 'Choosing a route'],
        ['B', 'Lines found from the surface with locating equipment', 'Design'],
        ['A', 'Lines exposed and measured, for example by potholing', 'Digging and drilling close by'],
      ] } },
      { h: 'What no map can promise', list: ['Private lines past the meter: yard gas, propane, well and irrigation pipe, lighting and power to outbuildings.', 'Abandoned lines, which may still be in the ground and may still be live.', 'Depth after the street was regraded or repaved.', 'Anything installed since the record was last updated.'], p: ['OSHA requires the estimated location of underground installations to be determined before an excavation is opened, and the exact location to be found by safe and acceptable means as digging gets close. A map helps with the first part. It never replaces the second.'] },
    ],
    faq: [
      { q: 'Are underground utility maps public?', a: 'Partly. Many cities, counties and utility districts publish their water, sewer and storm drain maps. Local gas, buried electric and private fiber routes are often held back for security or business reasons, so you have to ask the owner.' },
      { q: 'Can I use a utility map instead of calling 811?', a: 'No. A map shows what is recorded. An 811 request makes the utility owners mark their lines at your site, and state law requires it before most digging.' },
      { q: 'How do I find utility lines on my job site?', a: 'Look up the address on a utility map such as Ractify, note every line on record, request 811 locates, hire a private locator for lines past the meter, and expose each line you will cross.' },
      { q: 'What do the utility paint colors mean?', a: 'Red is electric, yellow is gas and petroleum, orange is phone, cable and fiber, blue is drinking water, green is sewer and storm drain, purple is reclaimed water and irrigation, pink is survey marks and white is the area you plan to dig.' },
      { q: 'What does Ractify do with utility maps?', a: 'Ractify shows published utility records by address in 2D and 3D, says who published each one and how far to trust it, flags what a planned bore or trench would cross, and answers questions with numbered sources.' },
    ],
    sources: [OSHA, CGA],
  },
  {
    path: '/utility-maps/water-lines', label: 'Water line maps', updated: UPDATED,
    tab: 'Water Line Maps by Address for Contractors | Ractify',
    title: 'Water line maps: find mains and service lines',
    description: 'How to find water mains, valves, hydrants and service lines at an address, what the map can miss and how to check it before you dig or bore.',
    lede: 'Water line maps show the public mains in the street, with their valves and hydrants, and sometimes the service line to each building. Start with the city, county or water district that serves the address. Ractify brings published water records together so you can search them by address.',
    sections: [
      { h: 'What a water map tells you', list: ['Mains: position, diameter, material and often the year they were installed.', 'Valves: which ones shut off your block if a main is hit.', 'Hydrants: each one stands on a short branch from a main, so the branch crosses the space between the hydrant and that main.', 'Service lines: in many cities, the material of the line into each building, because water systems had to prepare an inventory of service line materials by October 16, 2024.'] },
      { h: 'Read the clues on site', list: ['Valve boxes in a row show which side of the street the main is on.', 'Meter boxes near the curb line up with the service lines.', 'A hydrant and the nearest valve usually point at the main.', 'A long, straight patch in the pavement can be an old main or a replaced one.'] },
      { h: 'How deep are water lines?', p: ['Deep enough not to freeze, so depth follows climate. In warm states a main may have about 3 ft of cover, and in the coldest places 7 ft or more. Service lines are often shallower on private property. Use the depth on the record when there is one, and expose the pipe before you cross it.', 'Water mains are also kept apart from sewers. State rules commonly ask for 10 ft side to side and 18 in up and down, so one line can hint at where the other is not.'] },
      { h: 'What water maps often miss', list: ['Private mains inside apartment, school, hospital and factory sites.', 'Irrigation pipe, wells and lines to outbuildings.', 'Old mains left in place when a new one was laid beside them.', 'Plastic pipe without tracer wire, which a locator may not find.'] },
    ],
    faq: [
      { q: 'Who owns the water line to a house?', a: 'It varies by city. Often the utility owns the main and the part of the service line up to the meter or property line, and the owner of the building owns the rest. The part you own is usually not marked by 811.' },
      { q: 'How can I find out what a water service line is made of?', a: 'Look up the address in the water system’s service line inventory. Many cities publish it as a map. It lists the public side and the customer side as lead, galvanized, non-lead or unknown.' },
      { q: 'Can I see water lines on Ractify?', a: 'Yes. Ractify shows published water mains, valves, hydrants and service lines where the owner has made them public, and says so when a detail such as depth is not on record.' },
    ],
    sources: [{ name: 'EPA, Lead and Copper Rule Revisions and service line inventories', url: 'https://www.epa.gov/ground-water-and-drinking-water/revised-lead-and-copper-rule' }, { name: 'Minnesota Department of Health, water main separation', url: 'https://www.health.state.mn.us/communities/environment/water/planreview/watermains.html' }, { name: 'Utah R309-550-7, Separation of water mains from sewers', url: 'https://www.law.cornell.edu/regulations/utah/Utah-Admin-Code-R309-550-7' }],
  },
  {
    path: '/utility-maps/sewer-lines', label: 'Sewer line maps', updated: UPDATED,
    tab: 'Sewer Line Maps: Mains, Manholes and Laterals | Ractify',
    title: 'Sewer line maps: mains, manholes and laterals',
    description: 'How to read a sewer map, work out how deep a sewer is from its manholes, and avoid drilling through a lateral that nobody marked.',
    lede: 'A sewer map shows gravity mains running from manhole to manhole, force mains from pump stations, and the depth at each manhole. Sewers run downhill, so they are the one utility whose depth you can often work out from the record.',
    sections: [
      { h: 'How to work out the depth of a sewer', steps: ['Find the manholes on each side of your crossing.', 'Read the rim elevation (the cover) and the invert elevation (the bottom of the pipe) of each one.', 'Rim minus invert is the depth to the bottom of the pipe at that manhole.', 'Gravity sewers run straight and on an even slope between manholes, so the pipe’s elevation at your crossing lies in proportion between the two inverts.', 'Compare it with the ground elevation at your crossing, then confirm it in the field.'] },
      { h: 'Laterals: the line that gets drilled through', p: ['The lateral connects a building to the main. It usually belongs to the property owner, often has no record, and is not marked in many states. When a new gas or fiber line is bored through a lateral it is called a cross bore. The damage can stay hidden until a plumber clears the blockage with a cutter. With a gas line inside, that can be deadly.', 'A review of cross bore practices by federal and state pipeline safety officials recommends a camera inspection right after the line is installed. Do the same for any bore that passes buildings with a sewer connection.'] },
      { h: 'What a sewer map tells you', list: ['Direction of flow, which also points downhill toward the deeper pipe.', 'Diameter and material: clay, concrete, plastic, ductile iron or a lined older pipe.', 'Force mains, which are under pressure, run shallower than gravity sewers and can turn between manholes.', 'Whether the area has a public sewer at all. If not, expect septic tanks and drain fields on the lots.'] },
    ],
    faq: [
      { q: 'How deep are sewer lines?', a: 'A lateral may be 2 to 6 ft deep at a house. Mains in the street are often 6 to 12 ft deep and can go past 20 ft, because the pipe must keep falling toward the treatment plant. Use the manhole elevations for the real figure.' },
      { q: 'Does 811 mark sewer laterals?', a: 'Not everywhere. Some states require sewer owners to mark laterals or share their records, and many do not. Ask the sewer owner and use a camera with a locating beacon when you must know.' },
      { q: 'Can I see sewer lines on Ractify?', a: 'Yes. Ractify shows published sewer mains, manholes and laterals, with recorded depths in 3D where the owner has published them.' },
    ],
    sources: [CROSSBORE, CGA],
  },
  {
    path: '/utility-maps/storm-drains', label: 'Storm drain maps', updated: UPDATED,
    tab: 'Storm Drain Maps for Construction | Ractify',
    title: 'Storm drain maps: pipes, inlets and outfalls',
    description: 'Where storm drain maps come from, what they show, and why storm pipe is so often missed in 811 locates.',
    lede: 'Storm drain maps show inlets, pipes, manholes, culverts, ditches and the outfalls where water leaves the system. Many cities and counties have one because their federal stormwater permit requires a map of their storm sewer system.',
    sections: [
      { h: 'Why storm drain records are easier to find', p: ['Federal stormwater rules for small city systems call for a storm sewer map that shows every outfall and the waters it drains to. Many cities went further and mapped the inlets and pipes as well, and publish them.'] },
      { h: 'What to look for on the map', list: ['Pipes from one inlet to the next, and the crossing under the street between them.', 'Large trunk lines, which may be box culverts wider than your trench.', 'Shallow pipe. Storm lines follow the street and can sit just below the road base.', 'Outfalls and culverts where your route crosses a ditch, creek or highway.', 'Who maintains it: the city, the county, the state road department, a drainage district or the property owner.'] },
      { h: 'Why storm drains get hit', p: ['Not every state makes storm drain owners answer 811 requests. A site can have paint on it for every other utility and still have an unmarked storm pipe. Look for inlets, headwalls and low spots, lift a grate to see which way the pipes run, and call the road owner.'] },
    ],
    faq: [
      { q: 'What is the difference between a storm drain and a sewer?', a: 'A storm drain carries rain to a creek, lake or river. A sanitary sewer carries wastewater to a treatment plant. Some older cities have combined sewers that carry both.' },
      { q: 'What color are storm drains marked?', a: 'Green, the same as sanitary sewer.' },
      { q: 'Can I see storm drains on Ractify?', a: 'Yes. Ractify shows published storm pipes, inlets, manholes, culverts and outfalls next to the other utilities, so you can see what crosses your route.' },
    ],
    sources: [{ name: '40 CFR 122.34, Permit requirements for small storm sewer systems', url: 'https://www.ecfr.gov/current/title-40/section-122.34' }, CGA],
  },
  {
    path: '/utility-maps/gas-lines', label: 'Gas line maps', updated: UPDATED,
    tab: 'Gas Line Maps and Minimum Depth Rules | Ractify',
    title: 'Gas line maps and how deep gas lines must be',
    description: 'What gas line maps show, why local gas mains are often missing, and the federal minimum depth for transmission lines, mains and service lines.',
    lede: 'Large gas transmission pipelines are on public maps. The gas mains and service lines in a neighborhood usually are not, so a blank gas map does not mean there is no gas. Look for meters and markers, call the gas company and request 811 locates.',
    sections: [
      { h: 'Minimum depth of gas lines', p: ['Federal pipeline safety rules set the least cover a gas line must have when it is installed. It is not a promise about today: soil washes away and streets are regraded.'], table: { caption: 'Federal minimum cover when installed', head: ['Line', 'Normal soil', 'Solid rock'], rows: [
        ['Transmission line, rural area (Class 1)', '30 in', '18 in'],
        ['Transmission line, more populated areas (Class 2, 3 and 4)', '36 in', '24 in'],
        ['Transmission line under road ditches and railroad crossings', '36 in', '24 in'],
        ['Gas main', '24 in', '24 in'],
        ['Service line, private property', '12 in', '12 in'],
        ['Service line, streets and roads', '18 in', '18 in'],
      ] } },
      { h: 'Find gas lines without a map', list: ['Meters on the buildings: a service line runs from each one, usually straight to the main.', 'Yellow line markers. Federal rules call for markers where buried mains and transmission lines cross public roads and railroads, with some exceptions in built-up areas.', 'Valve covers marked GAS in the street or sidewalk.', 'Regulator stations, small fenced sites with above-ground pipe.', 'Propane tanks, which mean private gas lines that 811 does not mark.'] },
      { h: 'Working near a gas line', list: ['Hand dig or vacuum excavate inside the tolerance zone. Its width depends on your state.', 'If you hit, nick or bend a line, stop and move everyone away. Call the gas company, and call 911 if gas is escaping or you are not sure.', 'Never bury a damaged line. A scratched coating can become a leak years later.'] },
    ],
    faq: [
      { q: 'How deep is a gas line in a yard?', a: 'Federal rules ask for at least 12 in of cover on private property and 18 in under streets and roads when the line is installed. It can be shallower today.' },
      { q: 'Is there a public map of gas lines?', a: 'For large pipelines, yes: the National Pipeline Mapping System of the U.S. Department of Transportation. It does not cover the local mains and service lines that feed homes. Ask the gas company for those.' },
      { q: 'Can I see gas lines on Ractify?', a: 'Ractify shows published pipelines and the local gas lines that some owners have made public, and names the gas company that serves an address where that is on record.' },
    ],
    sources: [COVER, SERVICE, MARKERS, { name: 'National Pipeline Mapping System', url: 'https://www.npms.phmsa.dot.gov/' }],
  },
  {
    path: '/utility-maps/electric-lines', label: 'Electric line maps', updated: UPDATED,
    tab: 'Electric Line Maps: Buried and Overhead | Ractify',
    title: 'Electric line maps: buried and overhead power',
    description: 'What electric line maps show, how to tell where buried power runs from what you can see, and who to call for the rest.',
    lede: 'Electric maps show transmission lines, substations and, for many power companies, the circuits that feed each street. Whether a circuit is buried or overhead is not always stated, so match the map to what you see on site.',
    sections: [
      { h: 'Tell buried power from overhead', list: ['A pole with cable running down it into the ground is where an overhead line goes under.', 'Green metal boxes on pads are transformers. Buried cable runs between them.', 'Streets with lights but no poles nearly always have buried power.', 'Meters fed from below, with conduit coming out of the ground, have a buried service line.', 'Handholes and vault covers marked ELECTRIC show the line of a duct bank.'] },
      { h: 'Which side of the meter?', p: ['The power company owns and marks its lines up to the meter in most places. Past the meter, power to a garage, sign, pump, gate, parking lot light or car charger belongs to the property owner. 811 does not mark it. Hire a private locator.'] },
      { h: 'What to check before you dig', list: ['The voltage on the record. A distribution circuit can run at thousands of volts a short way down.', 'Joint trenches: gas, power, phone and cable often share one.', 'Streetlight and traffic signal cable, which usually belongs to the city or state and not to the power company.', 'Overhead clearance for the drill, excavator and trucks, not only what is underground.'] },
    ],
    faq: [
      { q: 'How deep are buried electric lines?', a: 'Commonly 18 to 48 in, depending on voltage, conduit and who installed them. Codes set minimums at installation, and the ground may have changed since. Expose the line before working beside it.' },
      { q: 'Are power line maps public?', a: 'Transmission lines are. Many power companies also publish circuit maps for solar and electric vehicle projects. Exact buried cable routes are usually given only through 811 or on request.' },
      { q: 'Can I see electric lines on Ractify?', a: 'Yes. Ractify shows published circuits, transmission lines, substations and poles, and names the electric company for an address where that is on record.' },
    ],
    sources: [OSHA, CGA],
  },
  {
    path: '/utility-maps/fiber-optic-cables', label: 'Fiber optic maps', updated: UPDATED,
    tab: 'Fiber Optic Cable Maps for Contractors | Ractify',
    title: 'Fiber optic cable maps: what is really underground',
    description: 'Why fiber optic routes are rarely on a public map, how to find out which phone, cable and fiber companies have lines at a site, and what to look for in the field.',
    lede: 'Most fiber routes are private, so no public map shows them all. You can still learn which phone, cable and fiber companies serve an address, see the conduit and fiber that cities have published, and read the signs on site.',
    sections: [
      { h: 'A coverage map is not a cable map', p: ['Broadband maps show which companies say they can serve an address. They do not show where the cable runs. Treat every company with a wired service at the address as a line you have to find: fiber, cable TV and copper phone each have their own.'] },
      { h: 'Find fiber on site', list: ['Handhole and vault lids marked FIBER, TELECOM or with a company name.', 'Orange or white posts that say BURIED CABLE, common along highways and railroads.', 'Small pedestals between house lots, where the cable to each home splits off.', 'A narrow, straight patch in the pavement, which can be micro-trenched fiber only a foot or so down.', 'Poles with a coil of slack cable, or cable running down into conduit.'] },
      { h: 'Depth and damage', p: ['Main fiber lines are often bored 3 ft deep or more, but the drop to a house may be only a few inches under the grass. One shallow cut can take a whole neighborhood, a hospital or a 911 center offline, and the bill goes to whoever dug.'] },
      { h: 'Building fiber? Check the route first', steps: ['Map the route and list every recorded utility it crosses.', 'Mark crossings with gas, power and large water mains first.', 'Request 811 locates, and call the owners of anything that has a record but no paint.', 'Expose each crossing and write down the depth.', 'Inspect sewer laterals with a camera after the bore.', 'Record your own as-built depth and position, so the next crew can find your line.'] },
    ],
    faq: [
      { q: 'Is there a public map of fiber optic lines?', a: 'Not a complete one. Some cities and states publish the fiber and conduit they own. Private companies rarely publish routes. The federal broadband map shows who offers service at an address, not where the cable is.' },
      { q: 'What color marks fiber optic cable?', a: 'Orange, the color for phone, cable, fiber, alarm and signal lines.' },
      { q: 'How deep is fiber optic cable buried?', a: 'Anything from a few inches for a house drop to 4 ft or more for a main route, and much deeper where it was bored under a river or highway.' },
      { q: 'Can Ractify help plan a fiber route?', a: 'Yes. Draw the bore or trench on the Ractify map and it lists the recorded utilities the route would cross or pass close to, so the crew knows what to locate and expose first.' },
    ],
    sources: [{ name: 'FCC National Broadband Map', url: 'https://broadbandmap.fcc.gov/' }, CROSSBORE, CGA],
  },
  {
    path: '/utility-maps/directional-drilling', label: 'Directional drilling', updated: UPDATED,
    tab: 'Directional Drilling: Check a Bore Path for Utilities | Ractify',
    title: 'Directional drilling: check the bore path first',
    description: 'A step-by-step utility check for horizontal directional drilling: records, 811, potholes, sewer laterals and the as-built record.',
    lede: 'A drill head cannot see what it is about to hit. Before a bore, list every recorded utility on the path, get them marked, expose each crossing, and check sewer laterals with a camera afterwards.',
    sections: [
      { h: 'Before the rig arrives', steps: ['Draw the bore from entry pit to exit pit and list every recorded line it crosses or runs beside.', 'For gravity sewers, work out the depth at the crossing from the manholes on each side.', 'Mark the bore path in white paint and request 811 locates in time for your state.', 'Compare the paint with the records. A line on record with no paint, or paint with no record, needs a phone call before you drill.', 'Hire a private locator for lines past the meter.'] },
      { h: 'At each crossing', list: ['Expose the line and measure its true depth and size.', 'Plan the bore so that the reamer clears it, not only the drill head. The reamer cuts a wider hole.', 'Keep the hole open and watch the head pass.', 'Remember locator error: depth readings drift near rebar, power lines and other buried metal.'] },
      { h: 'After the pullback', list: ['Send a camera through the sewer main and laterals along the path. A cross bore through a lateral can go unnoticed for years.', 'Save the bore log with depth and position every rod.', 'Hand the as-built to the owner in a form that can go on a map.'] },
    ],
    faq: [
      { q: 'What is a cross bore?', a: 'A line that was drilled through another buried utility by mistake, most often a gas or fiber line through a sewer lateral. It becomes dangerous when someone clears the blocked sewer with a cutter.' },
      { q: 'How far should a bore stay from other utilities?', a: 'Follow the utility owner’s own clearance rule and your state’s tolerance zone, which is 18 or 24 in on each side of the marks in most states, and add your locating error and half the width of the reamer.' },
      { q: 'Can Ractify check a bore path?', a: 'Yes. Draw the bore on the Ractify map and it flags the recorded utilities it crosses or runs close to, with the distance and the source of each record. It is a screening aid, not a locate.' },
    ],
    sources: [CROSSBORE, OSHA, CGA],
  },
  {
    path: '/call-811', label: '811 rules by state', updated: UPDATED,
    tab: '811 Rules by State: Notice and Tolerance Zone | Ractify',
    title: '811 rules by state for contractors',
    description: 'How many days before digging to contact 811, how long marks stay valid and the tolerance zone in every state, with each state’s 811 center.',
    lede: 'Contact 811 before every dig. The table shows, for every state, how long before digging the 811 center must be told, how long the marks count, and how close to them you may use a machine. State laws change, so confirm with your center.',
    sections: [
      { h: 'How an 811 request works', steps: ['Mark the area you plan to dig in white. Many states require it.', 'Call 811 or use your state center’s website. The request is free.', 'Wait the full notice time. The clock usually starts the day after you ask.', 'Check that every utility on your ticket has answered: marked, or clear.', 'Hand dig or vacuum excavate inside the tolerance zone.', 'Renew the ticket before it runs out, or when the marks fade.'] },
      { h: 'What 811 does not mark', list: ['Lines past the meter, such as power to a garage, yard gas, propane and irrigation.', 'Lines of owners who are not members of the 811 center.', 'Sewer laterals and storm drains in some states.', 'Depth. The paint shows where, not how deep.'] },
    ],
    faq: [
      { q: 'Is 811 free?', a: 'Yes. Requests are free for homeowners and contractors. The utility owners pay for the service.' },
      { q: 'How long before digging should I call 811?', a: 'In most states 2 or 3 working days, not counting the day you call. Hawaii asks for 5. See the table for your state.' },
      { q: 'What is the tolerance zone?', a: 'The strip on each side of a marked line where you must hand dig or use another careful method. It is 18 or 24 in on each side in most states, 30 in in Hawaii and 36 in in Illinois.' },
      { q: 'Does Ractify replace 811?', a: 'No. Ractify shows what is on record so you can plan. Always request 811 locates and confirm positions in the field before you dig.' },
    ],
    sources: [CGA, OSHA],
  },
];
