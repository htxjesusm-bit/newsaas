# Utility data engine

How Ractify finds, checks, collects, matches and serves public utility records. Server code is in `api/_lib/engine/`. The database side is in migrations `20261214000002_data_engine.sql` and `20261214000003_data_engine_schedule.sql`.

## Rules the code enforces
- **No invented records.** Every stored feature comes from a source layer, a company file or a person's tracing.
- **Inspection before use.** A layer is classified from its actual fields, geometry and record count, not from its title:
  - Service areas, availability maps, tables and polygon layers are rejected.
  - Layers needing a login or token are never read.
- **Review before collection.** Discovered layers stay *pending* until a platform admin approves them.
  - A *restricted* license blocks approval.
  - Approval shows the layer live from its publisher. Copying its records into PostGIS is a separate choice (**Collect now**); only layers collected once are refreshed on a schedule.
  - Approval never makes a record verified.
- **Evidence classes.** Every feature carries one of: official_record, digitized_drawing, customer_record, field_collected, independently_verified, ai_inferred, unverified_observation.
  - A public source can only be *official_record* or *unverified_observation*.
  - Verification method, accuracy and CRS are copied only when the source states them.
  - ASCE 38 levels are never assigned automatically.
- **AI stays advisory.**
  - AI match notes are labeled "advice, not a decision" and never change a match's status.
  - Drawing extraction quotes coordinates as written and never produces map positions.
- **Nothing is overwritten.**
  - Changed records keep their earlier versions (`public_gis_feature_versions`).
  - Records a publisher removed are marked `removed_at`, not deleted.
  - Matches link records and never merge them.

## Pipeline (runs without anyone signed in)
1. **Schedule.** pg_cron calls `/api/gis/public?job=worker` every 10 minutes with a token from `gis_worker_config`. The daily Vercel cron also runs the worker.
   - Each tick enqueues due collections and searches 2 more states.
   - It checks source health daily and runs data.gov weekly.
   - It then works the `gis_jobs` queue: leases, backoff retries (2 min × 4ⁿ, up to 12 h), and de-duplication by key.
2. **Discover.** Searches ArcGIS Hub inside each state's bounding box (from Census TIGERweb), plus data.gov (CKAN).
   - Datasets that span half the country are skipped.
   - Downloadable files are listed for review but not read automatically.
3. **Inspect.** Reads each layer's definition, count, extent (reprojected to WGS 84), CRS, last edit date and copyright, plus a 25-record sample with field completeness.
4. **Collect** (approved layers only). Pages by object id, 1,000 records per page, with a 300 ms pause.
   - It resumes across runs when time runs out and backs off when the service is busy.
   - It records versions on change and marks removed records.
   - It reschedules itself by the source's refresh interval.
5. **Match.** Compares records from different sources in 0.05° cells:
   - Lines: Hausdorff distance, overlap, and shared length (pieces that only meet at a junction are not matches).
   - Points: distance.
   - Attributes: size and material compared; conflicts are kept as conflicts.
   - Dense cells split themselves into quarters.
6. **Serve.** The map asks per tile. Approved, collected layers are answered from PostGIS (`public_gis_store_tile`, spatial index) with an evidence block per record. Rejected or disabled layers are no longer served.

## Map loading speed
- **Where the time went (measured 2026-12-14).** Before this change, a tile request in production took 1.4 s at the median, before any data was sent:
  - Functions ran in Washington (iad1) while the database is in Oregon. `vercel.json` now pins them to Portland (`pdx1`).
  - Every request repeated the sign-in, membership and subscription reads. `requireViewer` (in `api/_lib/db.ts`) now keeps a passed check for 60 s per token and company. Refusals are never kept. While the database does not answer, the last passed check stands in for up to 15 minutes, and every read the map waits for has a time limit (`api/_lib/dbLimit.ts`).
  - A freshly fetched tile waited up to 4 s for its database writes. The writes now finish after the answer is sent (`api/_lib/background.ts`).
  - A single database error turned the tile cache off for the life of the server instance. It now pauses for 60 s, and a cache read slower than 2.5 s falls through to the publisher.
- **Streaming.** `tile` with `stream: true` answers one JSON line per layer as soon as that layer is ready (`api/_lib/tileAction.ts`), so a slow publisher never holds back the others.
- **Browser copy.** Public tiles are kept in IndexedDB (`src/features/mapping/tileStore.ts`) for 7 days, at most 5,000 tiles.
  - Each copy keeps the server's `fetchedAt` unchanged, so a record never looks newer than it is.
  - Copies are drawn at once. Official and regional records are asked for again after 12 h, discovered layers after 3 h, community data after 1 h.
  - GIS Cloud (company) records are never kept in the browser.
- **Opening.** The map opens directly at the last or default view and loads data while the base map loads. Requests run 10 at a time, wait 150 ms after the map stops moving, and give up after 45 s.
- **Measuring.** Each tile logs `[tile-perf]` with `authMs`, `workMs` and where each layer came from (`mem`, `db`, `src`), and sends a `Server-Timing` header.

## Admin actions (no page since 2026-12-27)
- **Removed.** The Data operations page (`/data-ops`) is gone at the owner's request: nothing in the app shows how Ractify's data is collected. Older notes below that name `/data-ops` describe the removed page.
- **What stays.** The background worker, and the `ops_*` actions of `/api/gis/public` that the page called. The server answers them only for users listed in `platform_admins` and logs every admin action as a job row.

## Drawings (map → Drawings)
1. Upload a PDF or image to the company's private files (`<company>/drawings/…`).
2. **Read with AI** (needs `OPENAI_API_KEY` on the server; on for every company unless an owner turned AI off) extracts the drawing's text, as quoted text and not map positions:
   - Title block, dates, scale, coordinate systems and datums.
   - Grid coordinates, stations and benchmarks.
   - Utilities, legend, candidate control points and uncertainties.
   - Whether GeoPDF markers are present.
3. A person marks it reviewed.
4. **Place on the map.** A person pairs at least 3 spots on the drawing with the same spots on the map. The fit is an affine least-squares fit in Web Mercator (`src/core/gis/georef.ts`):
   - With 4 or more points, it shows each point's residual and the RMSE.
   - With exactly 3 points, the fit is exact but marked "cannot be checked".
   - For a PDF, the person adds a PNG or JPEG of the sheet to place it.
5. **Trace records over this drawing** with the Draw tool. The saved records are `digitized`, link to the drawing file, and note the fit's error.

## Imagery
- **USGS aerial basemap** (The National Map, USDA NAIP, public domain).
- **Pole and junction-box detection** (`api/_lib/imagery.ts`, Layers panel → Detect from street imagery):
  - It uses Mapillary map features when `IMAGERY_API_KEY` is set on the server (`IMAGERY_PROVIDER` defaults to `mapillary`).
  - Results are *ai_inferred* and shown as estimated, with Mapillary attribution. They are not saved.
  - Without a key, nothing is called and the panel says "Needs imagery license".
  - Mapillary has no transformer or cabinet class, so cabinets appear as junction boxes.
- **Depth and 3D** (`src/core/gis/depth.ts`, Layers panel → Open 3D depth view):
  - Recorded depth comes from `depthM` or the depth profile. If neither exists, a typical depth by type is shown and labelled estimated (water 4 ft, gas 3, pipeline 3, sewer 6, storm 4, fiber or conduit 2, duct bank 3, bore 4; telecom and electric only when stated underground).
  - Estimates are never written to records, so conflict and quality checks still see "no depth on file".
  - The 3D view uses a flat ground plane (there is no terrain data), and its vertical exaggeration is labelled.
- **Road position check:** run `npx tsx scripts/check-fiber-alignment.mts`. It uses OpenStreetMap (Overpass) and automatically falls back to Census TIGER, logging which source was used.
- **Not built yet:**
  - Downloadable files from data.gov (Shapefile, GeoJSON, KML). They are listed for review, but there is no automatic reader yet.

## Fiber (2026-12-14)
- **Search.** ArcGIS Hub in all 56 states and territories, 8 fiber and telecom terms. It found 1,900 services and 1,807 layers, which were checked with the engine's own inspection. Of these, 790 are telecom line layers with 5.8M records, but most are carrier maps re-posted by other accounts under unknown terms.
- **Loaded automatically** (`api/_lib/fiberSources.ts`). These are 15 layers from 11 government publishers:
  - UDOT, statewide in Utah right of way (third-party owners appear as UDOT recorded them).
  - Vermont state-owned routes.
  - Seattle SDOT.
  - Dubuque IA.
  - Anacortes WA, the municipal FTTH network (MST tails and drops; the customer-address field is never read).
  - Aspen CO (cable and conduit).
  - Kaysville UT (cable and conduit).
  - Kettering, Centerville and Oakwood OH. These are schematic, so they are drawn as *estimated*.
  - Santa Barbara CA (fiber and signal communication lines).
  - St. Augustine FL.
  - Arlington WA.
- **Not loaded, with the reason recorded** (`UNCONNECTED_FIBER`):
  - Vermont "Fiber Routes" layers: these are roads where service is available, not cables.
  - FCC and NTIA availability.
  - Carrier maps re-posted by third parties: the terms are not established, and an admin can review them.
  - The Baker Institute layer: it forbids reuse.
- **Discovered telecom layers** are never shown until an admin approves them. The engine rejects layers whose terms forbid reuse, and the state sweep adds 5 fiber-specific terms.
- **Classification** (`api/_lib/fiber.ts`). Placement, tier, status, owner and fiber count are read only from each record's own fields, and the panel names the field. Codes the publisher does not explain are ignored.
- **Map styling:**
  - Aerial: long dashes.
  - Proposed: dashed.
  - Abandoned: dash-dot.
  - Estimated or schematic: dotted.
  - Width follows the stated tier.
  - When an area has no public fiber, the Telecom layer says so.
- **Verified live.** All 15 layers return records at zoom 16 and 14 (overview). Sampled lines are 0–31 m from Census TIGER road centerlines, with no CRS shift.

## Nationwide water, storm and sewer (2026-12-16)
- **What it is.** `api/_lib/usCatalog.data.ts` lists 9,950 public layers from about 1,640 publishers: links and facts only, 2.4 MB. The map loads the records live from each publisher, as it does for Houston.
- **How it was made.** Two sweeps: 22,499 services from the ArcGIS Hub catalog, then 18,064 from the public service directories of 3,301 agency servers and organizations (`scripts/crawl-us-servers.mts`), plus about 150 city and county servers on .org, .com and .net addresses confirmed by hand (`AGENCY_HOSTS`). Repeat with `scripts/find-us-candidates.mjs`, `scan-us-utilities.mts`, then `build-us-catalog.mts`.
- **Not for the public.** Folders an agency names private, internal, closed, secure or contractor are left out, even where the server answers without a login.
- **Names.** The publisher shown is an agency. Staff emails and user names are never shown.
- **Rules** (`api/_lib/usApproval.ts`):
  - The publisher must be shown to be a public agency: web address, organization name or government email. An account name alone gives *pending* at most.
  - Terms that forbid, limit or require permission for use: not listed.
  - Each layer is inspected, its real area measured, and one real map tile loaded.
  - Work logs, open channels, drawing aids, old copies and duplicate copies are dropped.
  - *Approved* (1,223): official publisher, stated terms, asset fields. *Pending* (the rest): shown as "not reviewed", mostly because no terms are stated.
  - Telecom: only an agency's own fiber and conduit. Phone and cable companies' networks and "where service is available" maps are left out (`CARRIER`). Conduit with no stated use is labeled that way.
- **Serving.** `discoverCell` asks the nearby publishers how many records they have in the 0.2° cell, shows up to 150 layers shared between utilities (a tile asks only those whose own area it touches), and adds live search results only for utilities the list lacks. A layer an administrator rejects or disables is not shown.
- **Other utilities.** `find-us-candidates.mjs <folder> other` searches for electric, gas, street lights, poles, conduit, reclaimed water and similar. Electric layers are labeled overhead or underground only when the name says so; only underground ones become 3D pipes. Publishers' test servers (`TEST_HOST`) are left out.
- **Electric feeders.** Con Edison and Orange & Rockland are connected in `gisRegistry.ts`. Not connected: Pepco (no reuse terms found) and the national petroleum product pipelines (the available copy is under Esri's own license).
- **Who serves a spot.** `utilityOwners.ts` looks up the water system (EPA, 2025), electric company (HIFLD, 2023) and gas company (HIFLD, 2017) for the map center, anywhere in the US. Names and contacts only, never drawn as lines.
- **Gaps.** Mains within about 2 miles of the center of the 50 largest cities (2026-12-16): all three utilities in 7 (Houston, Austin, Seattle, Portland, Raleigh, Miami, Tampa), one or two in 19, almost none in 24 (New York, Chicago, Phoenix, Philadelphia, San Antonio, Dallas, Jacksonville, Fort Worth, Columbus, San Francisco, Nashville, Washington, El Paso, Detroit, Louisville, Memphis, Baltimore, Milwaukee, Fresno, Sacramento, Kansas City, Minneapolis, Tulsa, Arlington). Counts for the wider 0.2° cell are higher because they include neighboring towns.

## Nationwide acquisition and coverage (2026-12-17)
11,330 public layers (about 77 million records at their publishers, 1,830 publishers) load live by map tile. The repo holds links and facts only (`api/_lib/usCatalog.data.ts`).

How to extend it, each step resumable, with `W` a work folder outside the repo:
1. `scripts/find-county-candidates.mts W` searches ArcGIS Online inside every county; with `cities`, by name for every city of 5,000 or more still missing mains. `scripts/crawl-us-servers.mts` reads the directories of known servers and organizations. `scripts/find-state-candidates.mts` searches by state name. `scripts/find-gov-servers.mts` finds servers from the official .gov domain list and keeps only services their agency lists publicly or names as public: an unlocked server is not a published one.
2. `scripts/scan-us-utilities.mts` inspects each service (official publisher, terms, fields, records, one real map tile). `scripts/scan-socrata.mts` does the same for hand-picked Socrata datasets.
3. `scripts/build-us-catalog.mts --defs=W/layers.jsonl <results>` merges into the catalog already in the repo: classes read again, copies dropped, streams, ditches, flow paths and weather "storms" refused (`stormPipes` in `usApproval.ts`), and so are "water lines" that carry river, flood-map or census columns. Always read a few records of a new "water lines" layer.
4. `scripts/audit-us-catalog.mts W/layers.jsonl` reads every layer's fields. `scripts/audit-us-coverage.mts W bounds|counties|places` counts records inside each Census boundary, then `scripts/build-us-coverage.mts W W/layers.jsonl` writes `usCoverage.data.ts`.
5. `scripts/check-us-live.mts W out.json` runs the map's own steps in three cities of every state. `LIVE=1 npx playwright test e2e/live-us.spec.ts` does it in a browser.

- **Coverage report:** `/data-ops` → Coverage gaps, by state, county and city. A city counts as covered only when a network has at least one record per 250 residents (and 10 in all), so a neighbor's pipe crossing the limit is not coverage. It is never a percentage of completeness: no publisher states what it has not mapped.
- **Large data files** (`usCatalog.data.ts`, `usCoverage.data.ts`) are written as text for `JSON.parse` (`scripts/dataFile.mts`). As plain code they stalled Vercel's build.
- **Places** are every incorporated place, every census-designated place and, in ten states, the towns and townships that are municipalities. A town and a village inside it both count, so resident shares are best read by county.
- **Two publishers, one pipe** (`foldCopies` in `src/core/gis/reference.ts`): records of one utility from different owners whose both ends agree within 2.5 m are shown once; the copy with a recorded depth is kept.
- **Socrata** (`api/_lib/socrata.ts`): New York, Los Angeles, New Orleans, Austin, Prince George's County, Pierce County, Everett and others.
- **Depth** (`src/core/gis/recordDepth.ts`, `vertical.ts`): an "invert" that the record's own sum shows to be a distance down from the rim is read as a depth, and an unclear one is not used; depth, invert, crown and rim columns are read by their real names. No unit means feet, and the details say so; a bare number that could be inches is not used. No depth on record means an estimate, drawn banded. No pipe is drawn above the terrain: where a recorded height crosses it, the pipe is held just under the ground and the details say by how much.
- **One table behind two layers** (`api/_lib/layerFilter.ts`): where a publisher tells utilities apart only by map symbols, each layer is asked with the publisher's own code. Look for new cases by equal record counts within one service.
- **Database load:** one read per tile for all its layers, writes queued two at a time, and no per-record copies of browsed catalog layers (the collector stores those once a layer is approved). A slow database is left alone for a minute and tiles come from the publishers.
- **Customer privacy:** account, billing, reading, name and contact columns are never passed on; a water meter shows only what describes the device.
- **Zoom:** water and storm mains from 15.5, their public structures from 17 (`src/config/mapVisibility.ts`).

## Land, categories and the Houston benchmark (2026-12-17, second round)
- **Catalog:** 13,674 live layers (`usCatalog.data.ts`), plus hand-connected federal sources (`federalLand.ts`: Forest Service and BLM range pipelines, BLM Oregon power lines and culverts, offshore gas and oil pipelines from the NOAA copy of BOEM) and NCDOT road-plan utilities (`dotDesigns.ts`, existing records only).
- **Land** (`usGrid.ts`, `/data-ops` → Land): every 0.1° square of land in the 50 states, DC and Puerto Rico (118,889), counted per category among 13 plus Other. A square counts for one category per record type found; one record never makes a square "covered". Category score = categories found ÷ 13, averaged over squares.
- **Houston benchmark** (`vsBenchmark` in `usCoverage.ts`, `/data-ops` → Coverage gaps): each area's records per resident against Houston's, kind by kind, only for the kinds Houston publishes as networks (water, sewer, storm mains and structures). Houston's electric, gas, fiber and telecom companies publish nothing, so those are not part of its standard. 2D = any record; 3D = underground water, sewer, storm, gas, fiber or conduit lines.
- **Only a city's own hand-connected source hides that city's catalog layers** (`officialOwns`). State and federal agencies never do: a rule matching any shared word once let "Bureau of Land Management, Oregon and Washington" hide Everett, Salem, Bend and 200 more layers.
- **The 212 layers the old ownership rule hid** are listed one by one in `docs/hidden-city-layers.csv` (provider, county, state, category, access, server type, queries, scale limits, real records, status, alternative, 2D, 3D). Rebuild it with `npx tsx .coverage-work/hidden212.mts` (`CATALOG=` the catalog file from before 2026-12-17's fix). 199 answer publicly and are shown. 13 (Town of North Wilkesboro, NC) now require the town's sign-in; the same town's public `NorthWilkesboro_TownWebMap` supplies its water mains, sewer mains and manholes, storm pipes, inlets and outfalls instead. Valves, meters, service lines and pump stations exist only in the private service.
- **Names written as GIS codes** (`spelled` in `gisFetch.ts`): "wsWater_Main", "ssForce_Main", "ssManhole". Layers whose name says nothing ("Pipes") stay out unless the publisher's own data proves the network (`CONFIRMED` in `usApproval.ts`, with the proof).
- **Background search of land without records** (`api/_lib/engine/gaps.ts`, job `sweep_land_gaps`). The worker queues one cycle a month (`gaps:YYYY-MM`). It visits the 2,566 counties holding squares with no record or no water, sewer or storm record, worst first, and asks ArcGIS Online for utility services by county and state name. It keeps items centred in the county's land, at most 4 degrees wide and not already connected. Each new service is queued once ever for `inspect_layer` (`via: land_gap`), and what passes waits for review. One `gap_county` row per county and cycle is the saved progress: a run that stops resumes at the next county, and a 429 from ArcGIS Online waits 15 minutes. Progress: `/data-ops` → Connections (`ops_gaps`). Searching by area alone does not work: ArcGIS Online returns 10,000 worldwide items for every county.
- **Are published records shown? (2026-12-18)** `scripts/audit-us-visible.mts W [per state]` takes one real record from sample layers in every state and asks Ractify's own pipeline (discoverCell, then tileAction for the street tile, as the browser does). First run: 174 of 175 testable records shown in all 50 states; 1 timed out at the publisher (Kingsport TN). It found that a dense tile can be touched by 80+ layers while the server reads 80 per request: the browser now sends at most 40 per request (`LAYERS_PER_REQUEST`).
- **Every catalog layer's columns are read (2026-12-18).** Until now 11,000 of 13,743 layers had never had their columns read, so the river, flood-map and census-road rules missed them. All are read now (`defs.jsonl`); 14 layers removed (stream networks in Vilas and Sauk counties WI and NHDPlus sets, Pinellas FEMA flood lines published under four addresses, survey bearings, a drawing mixing contours with water lines, park irrigation, two empty layers). Water lines whose values prove pipes (sizes in the drawing layer, pipe numbers) are kept by hand in `PIPES_BY_VALUE`. Caveat: county and place counts only add (`--add`), so the removed layers still count in the few areas they touched until a full recount; land squares are rebuilt in full (water squares 14,480 → 14,354).
- **Every home (2026-12-18):** `api/_lib/engine/homes.ts`, job `sweep_homes`, queued every quarter by the worker. It walks all 118,889 land squares, most populous counties first, takes every residential building from FEMA's USA Structures (public domain; FEMA and Oak Ridge National Laboratory; outbuildings left out), and measures each against the records the map shows around it, street tile by street tile through the same `discoverCell` and `tileAction` as the browser (wider tiles cached). Per home: *nearby* (a record of that utility within 30 m), *service* (a service, lateral or meter record within 20 m), *confirmed* (a service record whose own address is the home's). A main is never a connection; transmission lines and interstate pipelines are counted apart and never as a home's record; OpenStreetMap is counted apart as community. Progress: one `homes_square` row per square and cycle, running totals in one `homes_total` row; a stopped run resumes at the next square, and inside a dense square at the next tile. Dashboard: Data operations, Land, "Every home" (`ops_homes`). The same walk runs from a machine with `scripts/audit-us-homes.mts W [n] [--state=XX] [--every=N]`, then `report`, and `build` writes `api/_lib/homes.data.ts`, the measurement the dashboard shows beside the worker's totals. Cost: a dense city square holds about 50,000 buildings in about 390 street tiles.
- **City search (2026-12-18):** `scripts/find-city-candidates.mts W`: each of the 1,423 places of 25,000+ under half of Houston's standard, largest first, searched by its own name and state; services centred within 0.25° of the Census centre only. Joined governments ("Nashville-Davidson metropolitan government (balance)") are searched by their first name.
- **Roads and homes audit:** `scripts/audit-us-roads.mts W [n | report]`: Census TIGER local-road points (town streets weighted by residents, and rural roads) in every state; records within 100 m by utility, confirmed (official or utility) apart from community (OpenStreetMap) and none found.
- **Zoomed-out images for nationwide layers:** `scripts/check-us-images.mts W` (resumable, `W/images.jsonl`) checks every catalog line layer on an ArcGIS map service: dynamic layers supported, the layer's own `minScale`, and an export of the layer's area compared byte for byte with an export of empty ocean (a blank picture is not a pass). `... W build` writes `src/core/gis/usImages.data.ts`. Rerun after each catalog rebuild. Hidden-name agencies: `AGENCY_ORGS` in `usApproval.ts` (organization id → agency, with the proof).
- **Same search from a work folder:** `scripts/find-gap-candidates.mts W` (resumes from `W/gap-search.jsonl`, writes `W/gap-cands.json` for `scan-us-utilities.mts`). First full run (2026-12-18): 2,566 counties, 11,274 candidate services, 312 layers kept by the scan, 47 new catalog layers after copies and column checks (Providence sewer mains, Genesee County MI water and sewer, Horry County hydrants, Bay County MI sewer, Ada County Highway District storm, Twin Falls fiber vaults and cabinets, Pitkin County fiber and splice closures, Sarasota lift stations). Rejected by their own columns: FEMA flood lines and TIGER hydrography named "water lines", and basemaps with water, road and railroad columns.
- **Where the land without records is** (audit of 2026-12-17): 57,850 squares; 31,672 of them (55%) are in Alaska, where 98% of the land has none. Montana, Nevada, New Mexico, Arizona, California, Idaho and Wyoming follow, mostly federal range and desert. A square without a record is unknown, not proof that nothing is buried there, and much of this land has no utility at all, so 100% of squares is not a reachable or honest target. The land figures change when the offline audit is run again (`audit-us-grid.mts`); the background search only finds and queues sources.
- **Resume after an interruption.** Work folder `W` (copy kept in `.coverage-work/`, not committed). Each step appends to a `.jsonl` and skips what is done:
  1. Find services: `find-*-candidates.mts`, `find-energy-candidates.mts`, `find-gov-servers.mts`. Scan: `scan-us-utilities.mts <cands.json> <res.json>`.
  2. Build: `build-us-catalog.mts --defs=W/defs.jsonl [--dead=W/dead.json --not=W/noresale.json --pairs=W/pairs.json --apart=W/copies.jsonl] <results.jsonl…>`. Then `check-us-copies.mts W/pairs.json W/copies.jsonl` compares 6 real points per suspected copy; repeat build and check until it reports 0 apart.
  3. Fields for new layers: `audit-us-catalog.mts W/defs.jsonl <ids.json>`.
  4. Land: `audit-us-grid.mts W count`, then `build`. Slow publishers connected by hand are asked again in quarters.
  5. Counties and places: `audit-us-coverage.mts W counties|places --only=<ids.json>`, then `build-us-coverage.mts W W/defs.jsonl --add`. `--add` always builds on the last committed report, so building twice gives the same file and "change since" compares with what was last published.

## Water systems, utility by utility (2026-12-18)
- **Unit of acquisition.** EPA's community water system service areas (`Water_System_Boundaries`, 44,615 systems, 320 million people) say which utility serves each place, including the many that publish nothing. `api/_lib/waterSystems.ts` holds the rules; `api/_lib/waterSystems.data.ts` the measurement (systems serving 1,000+ listed, every system in the state totals).
- **Measurement.** `scripts/audit-us-water-systems.mts W fetch|count|build`: download every service area (generalized), then ask each catalog water-main layer (coverage kind 0) for its record count inside each service area polygon. A layer the county audit counted is asked only for systems in those counties; one it has not counted, for every system in its own extent. Status: *mapped* (main records at the network standard, 1 per 250 people served, at least 10), *partial* (fewer), *missing* (service area known, no main record found). Never a share of what is buried.
- **Search.** Worker job `sweep_water_systems` (quarterly, `ws:YYYY-Qn`, one `ws_system` row per system and cycle, resumable): each system not *mapped*, most people first, searched on ArcGIS Online under its own name and state with water terms (`systemQuery`; generic words such as "water supply corporation" are dropped, and a name of only generic words is not searched). Services centred in the service area's box and not already known are queued once ever for `inspect_layer` (`via: water_system`); what passes waits for review. `scripts/find-system-candidates.mts W [min people]` does the same from a work folder for `scan-us-utilities.mts`.
- **Dashboard:** `/data-ops` → Water systems: by state, the largest systems without mapped mains, whether EPA supplied or estimated each area, and the search's progress (`ops_systems`).
- **Map:** at street level (the 100 ft scale) two chips state what is known in view: *N mapped*; *none recorded in view, nearest N ft away* (within a mile); *records not available from City of X* (EPA names the utility at the view's centre, none of its main records found); *no public records found here*; or *a source could not be loaded*. A source or a search that failed, or has not answered yet, is never read as missing records, and no wording says that pipes are absent (`src/core/gis/areaStatus.ts`). A service area is never drawn: it is not a pipe.
- **Line style:** a record an agency or utility publishes is drawn as a solid line whatever its stated confidence; only OpenStreetMap (community) and proposed records are dashed. Width follows the record's own diameter where stated (`src/core/gis/lineStyle.ts`). Before this, every public record inherited the dotted style of "unknown" confidence, so mains and pipeline corridors read as dotted lot lines on imagery.

## Pipe records, proven by geometry (2026-12-18)
- **Rule.** A water, sewer or storm line layer is listed only if its records are mapped pipes. `api/_lib/pipeGeometry.ts` reads real records in WGS 84 and requires polylines with length and vertices; it refuses polygons, outlines drawn as lines (over 30% close on themselves) and kilometre-long lines with no size or material. `inspectLayer` applies it to everything new. A served area, CCN, district or availability map is never a main (Texas PUC's "CCN Facility Lines" are certificate geometry and are left out).
- **Evidence.** `docs/pipe-datasets.csv`: one row per line dataset with publisher, records, lines sampled, vertices, median length, a sample coordinate, the date checked and the address. Remake it with `scripts/verify-us-pipes.mts W/pipes.jsonl 60 [retry]`, then `... report`.
- **Found wrong and removed:** Erie County's `MS_BorderLine`, Grand Chute's `wtr_boundary`, Donaldsonville's `SewerSubnetLine`, the State Lands "Low Water Line" and others. Figures they had added to the coverage report are taken back out with `build-us-coverage.mts --wrong=`.
- **"Waterlines" without a size column** are decided by evidence: sampled lines against USGS streams and Census roads. Eleven were real pipes under odd column names (`PIPES_BY_VALUE`); the rest follow creeks and stay out. Drawings that mix pipes with other linework are filtered (`layerFilter.ts`).
- **Why districts were missing.** "District", "area" and "zone" in a service's title used to drop the whole service, so utility districts' own pipes were skipped. These words now block only a layer that does not itself name a pipe (`PLACE_WORDS`, `OWNER_DISTRICT` in `gisFetch.ts`). Esri's template names `wMain` and `swGravityMain` were not recognized either.
- **Search.** ArcGIS Online by pipe layer names, nationwide, not by place: 25,489 and then 14,325 services never examined before.

## Every utility in 3D (2026-12-18)
- `src/core/gis/stand3d.ts` adds to the same engine (`underground3d.ts`) what it used to leave out. `vertical.ts` still places everything a record places.
- **Lines.** Depth on record: solid, at that depth. No depth on record: banded, at a typical depth, labeled "Depth not on record". Placement not on record (many electric, telephone and cable lines): just under the surface, labeled "Placement and depth not on record". Overhead on record: at a typical wire height. Exposed on record: on the ground.
- **Structures.** At the depth their record states; otherwise a typical size for their kind, paler, labeled estimated. Hydrants, cabinets and poles stand on the ground.
- **Same in 2D and 3D.** The category chips hide a category in both views, zoomed-out pictures included.
- **Test:** `e2e/utilities-3d.spec.ts` takes 30 categories one by one through 2D, 3D, position, terrain, selection, source and unknown depth.

## Every neighborhood, one by one (2026-12-18)
- **Inventory.** Every Census block group in the 50 states, DC and Puerto Rico. Together they cover all land: homes, shops, industry, farms. No area is left out for being small or rural, and no figure is projected from other areas.
- **Second search and second look (2026-12-19).** The catalog was searched again by tags and descriptions (95,386 items, 23,265 of them never judged) and on data.gov (1,876 datasets, 80 new links). Result: 21,215 layers (15,538 before), 130.4 million records at their publishers; net 15.29 million more lines and 12.75 million more structures. Federal drainage was added by hand (`federalDrainage.ts`): the 52,405 storm pipes and 4,305 lined channels in USGS's hydrography and 147,536 culverts of the National Bridge Inventory.
- **Result (2026-12-19).** 241,692 areas in 3,222 counties, 12.46 million km of streets, none pending. Along at least 80% of the streets: water 26,598 (11.0%), storm 6,476 (2.7%), sewer 29,937 (12.4%), electric 20,449 (8.5%), telecom 1,870 (0.8%), gas 925 (0.4%). Water, storm and sewer together: 1,546 areas. Five utilities: 16. All six: none. Nothing at all: 29,091 (52,909 before the second search); 13,532 more hold only storm structures such as a federal bridge culvert. *Blocked*: 7,675 areas, a publisher's server did not answer.
- **Publishers turned away or offline (2026-12-20).** 4,129 services that were down at the first scan were asked again, and accounts with a hidden organization name were judged by their login, public view or description (`AGENCY_ORGS`, `AGENCY_ACCOUNTS`, `AGENCY_HOSTS` in `usApproval.ts`; consultants, students, drafts and places outside the US stay out). Result: 21,951 layers, 133.4 million records. Figures above are from the day before; current ones are on `/data-ops`. Run `check-us-gaps.mts` as at most two processes: each holds about 1.6 GB.
- **Services behind public web maps (2026-12-20).** Public ArcGIS viewers were opened and the services they load collected (all 37,794 of them; 30,730 services, 9,798 of them utility-like and scanned). 30 more agency servers were accepted after checking that their records lie where the agency is. Spanish layer names are read (`SPANISH` in `gisFetch.ts`); Puerto Rico's water and sewer network came in this way. Servers of consultants, campuses, demos and bare IP addresses stay out.
- **Whole servers, web search, and services that had only timed out (2026-12-20, second batch).** The service lists of 2,074 government and utility servers were read, and the layer names inside about 81,000 services with ordinary names (a town's pipes can sit in a service called "Essentials"). Servers found by web search for each state were opened the same way: Jefferson Parish LA, Boca Raton FL, Hastings NE, Salina KS, Garrett County MD, Grand Junction CO, Smyrna TN. 1,171 services that had only ever timed out were asked again: Gwinnett County GA, Perrysburg OH, Pullman WA. A directory of government servers whose terms forbid commercial use without its author's written permission was not used.
- **Map servers no public map links to (2026-12-22).** 15,896 .gov domains and 32,489 usual .org, .com and .us addresses of places lacking mains were looked up in DNS under the common map-server names, and each new host was asked once for its public directory. A service was taken only when its name says it is public or a web search engine already lists the server; staff, inspection, dispatch, permit and archive services were not. Look up names through the machine's own resolver: outside ones are blocked here and every answer comes back empty. Layers left out by hand are in `LEFT_OUT` and `INTERNAL` in `build-us-catalog.mts`.
- **A map service can hide shapes that its feature service shows (2026-12-22).** 2,619 layers had been dropped because records came back without geometry. For 115 of 684 services the publisher's own directory also lists a FeatureServer that returns them. Of 292 layers kept from these and similar finds, 209 were already in under another address and 43 were added. A scan that reports "Records come back without geometry" should try the listed FeatureServer before giving up.
- **Left out on purpose** (`NOT_FOR_PUBLIC`, `SENSITIVE` in `usApproval.ts`, also applied to layers already listed). Maps of customers whose service is critical, customer data, lines inside treatment plants, school and childcare lists, test, staff and planning copies. One such layer of Austin's (51 service lines of critical customers) had been listed and was removed. Layers whose server now refuses access are removed as well (San Diego County).
- **Power companies' own maps.** Green Mountain Power (Vermont, 332 circuits) and United Illuminating (Connecticut, 185,423 lines, overhead and underground) joined the list in `electricSources.ts`.
- **Freshness.** Each county row carries the date it was measured; a state shows its oldest (`oldest` in `neighborhoods.ts`).
- **Second look** (`scripts/check-us-gaps.mts W run`, files in `W/gaps`). Every area lacking a utility is asked again another way: each layer reaching it counts its records inside the area's exact outline. The reason is kept per area and utility: *n* no public layer reaches it, *h* layers reach it and hold nothing inside, *e* records inside but none along its streets, *s* a publisher did not answer. An area counts as looked at twice only when every publisher answered. `--again` repeats the silent ones, `--found` also those where the second look found something; `hold` downloads small statewide layers once, instead of asking a slow server hundreds of times. A server that ignores the outline (it also "finds" records in the Atlantic) is not believed.
- **One table, two systems** (`check-us-mixed.mts`, `mixedSystems.data.ts`). Some publishers keep storm drains and sewage in one table. Each half is listed on its own, asked for by the publisher's own column; both halves share an address, so an id is accepted only with its own address (`listedId`).
- **Headings** (`check-us-groups.mts`). A layer called only "Pipes" took its utility from the service's name, though the publisher's map files it under another heading. 29 layers were corrected this way (`BY_HEADING` in `build-us-catalog.mts`). Rerun it after each catalog build.
- **Copies.** A listed layer gives way only to a copy with at least as many records.
- **Standard** (`api/_lib/engine/neighborhoods.ts`). Every TIGER street in the area (S1200, S1400, S1640, S1740) is followed, a point each 25 m. A utility is *mapped* where its published lines run within 30 m along 80% of the street length, *some lines* below that. Service lines, hydrants, manholes and inlets count as structures, never as the line in the street.
- **Status of each area** (`api/_lib/neighborhoods.ts`): *mapped* (all six: water, storm, sewer, gas, electric, telecom), *awaiting* (evaluated, at least one has no published network), *blocked* (a publisher with records there did not answer), *pending* (not evaluated), *no streets*. A silent publisher is never read as "none found".
- **Measuring.** `scripts/measure-us-neighborhoods.mts W run [k/n]` reads Census files and publisher records county by county and saves one file per finished county in `W/hoods`; a stopped run goes on with the first county without a file. `--retry` repeats counties where a publisher was silent; ask no more than five counties at a time, or busy servers time out; `queue` prints the totals. Then `build-us-neighborhoods.mts W` writes `api/_lib/neighborhoods/` (one compressed file per state, loaded on demand).
- **Paging.** Hosted layers must be read in record-number order. Without it their pages repeat some records and leave others out (12% lost on one Las Vegas sewer layer). Each paged answer is checked against the publisher's own count; a shortfall makes the area *blocked*. Where more than a page of records sits at nearly one spot (the meters of a tower), a city's own server is read page by page too. A repeat never replaces a more complete result of the past week. `--watch` prints what a run is waiting for.
- **Cross-check.** The same areas measured through the map's own tile pipeline agree with the bulk engine.
- **Drawing.** `scripts/check-us-layer-drawing.mts W` fetches real records of every layer through the map's tile code and puts each through the 2D and 3D drawing rules. It does not open each area in a browser; the browser specs do that for a few places.
- **Worker.** `sweep_neighborhoods` (weekly, resumable, `hood_area` rows): blocked and pending areas first, then areas reached by layers found since the last sweep. The monthly county search now takes every county with an area lacking a utility, those with the most first.
- **Dashboard:** `/data-ops` → Neighborhoods: nation, state, county, area, with status and missing-utility filters. An area opens on the map (`/mapping?at=lat,lng`).

## The whole list read again, and the servers behind it (2026-12-23)
- **Decisions live in one file.** `api/_lib/usDecisions.ts`: copies ("taken out>kept"), layers not listed with the reason, labels, counts and addresses read from the records, pairs compared and found different. The build and its tests read the same file, so a decision that no longer holds fails a test.
- **Storm drains filed as sewers.** Many agencies keep both in one table and tell them apart by a number whose meaning only the table's own code list gives. `check-us-mixed.mts <out> [--rows=<preview.json>]` reads those code lists and subtypes (`mixedSystems.ts`, `mixedSystems.data.ts`); each half is asked for on its own.
- **Copies are proven, never guessed.** Name, area and count only suggest a copy. `check-us-copies.mts` compares records, and the build and the check are repeated until no pair differs. Layers side by side in one service are often different parts of a network (primary and secondary power, private and public sewers, Type I and II basins).
- **Agencies' own map portals.** An ArcGIS Enterprise portal lists what the agency shares with everyone (`access: public`). Services shared that way are taken; services on the same server without that, a public listing, a public name or a search engine's listing are not. A server that is merely open is not proof that its owner meant to publish.
- **Services that had only ever returned errors** are worth asking again: 1,154 layers without a count and 3,487 services were.
- **Septic systems** (`septic.ts`). Permits, tanks and marks on a property from health departments and state agencies. A permit says that the property has a system, not where its tank and field lie: the label says "property record" and 3D draws a marker on the ground, never an invented tank. Only a mapped tank is drawn below ground.
- **Conditions on the info page.** An agency's own server keeps its terms at `<service>/info/iteminfo?f=json`, not in the service's description. Nobody had read that page until this day: 3,913 services were asked, and about 170 say "internal use only", "for city staff only", "non-commercial use" or the like. They were taken out, and so were the same records under another address of the same agency, unless that address is meant for the public. `check-us-terms.mts` now reads the page every time. A note that only says what a map is for, or a disclaimer, does not keep a service out; `usCatalog.test.ts` holds examples of both.
- **A copy taken out can be needed again.** When the layer that was kept has to go, the copy it stood for may be the public one (Santa Barbara, Columbia County GA). A test fails when a kept layer is missing.
- **Layers beside listed layers.** 1,186 main layers inside services already in use had never been listed, most because their name says nothing ("Mains", "Pipes", "Conveyance"). Those that fill a city without that utility were read by hand: status columns decide which records are in service (`ONLY` in `layerFilter.ts`), and the coordinates are checked against the town in the name.
- **Stray shapes** (`engine/strays.ts`): one record far from the rest no longer stretches a layer over a state.
- **Names.** `scripts/us-host-names.json` names the agency behind a bare web address, from the official .gov list and, for the rest, read by hand.
- **People's names** in records are not passed on (`personFields.ts`).
- **Tables made from drawings.** 1,037 listed layers keep the name of a CAD layer. Those values were read: arrows, text, symbols, lot lines and other utilities are left out by a condition in `ONLY`, with the count that remains in `COUNTED`. A layer called "Text - Pipes" can still be real pipes (Oregon City): the records decide, not the name.
- **Full ids only** in `usDecisions.ts`. The build compares whole ids, so a shortened one decides nothing.
- **Reading before listing.** The values behind every new line layer are read: streams, contours, roads and lot lines were found under names like "Water Lines", "Waterline" and "Storm Sewer".

## Limits
- **Coverage.** It is what publishers share publicly. Most gas distribution, electric distribution, telecom and fiber networks are not published. The coverage tab shows the gaps; nothing claims national completeness.
- **Hosting.** Vercel Hobby allows 12 functions, so all engine actions go through `/api/gis/public` (`ops_*`, `doc_*`, `job=worker`).

## Street level only, and the nationwide street check (2026-12-19)
- **One rule for every utility** (`src/config/mapVisibility.ts`, `mapScale.ts`): nothing is requested, held, drawn, labelled or announced until the scale bar reads 100 ft, in 2D and 3D alike, company records included. It is the ground scale, not a zoom number: about zoom 17.0 in Houston, 16.6 in Seattle, 15.6 in northern Alaska. MapLibre layers are hidden and shown in the same frame the scale is crossed. Overview tiles and publishers' network pictures (`networkImages.ts`, `usImages.data.ts`) are no longer used by the map; the server still answers overview tiles.
- **A publisher that is silent** (`askPublisher` in `gisFetch.ts`): one layer waits at most 22 s; after two failures in a row its service is left alone for a minute and its layers say so at once; an older stored copy is shown with its date. The map asks again by itself every 20 s, four times, while the view stays put.
- **Sparse national layers** (USGS drainage, FHWA culverts) use zoom-13 tiles: one question instead of 64.
- **Records as published** (`distinct` in `gisFetch.ts`): a layer joined to a work-order table sends a pipe once per visit; it is kept once. Lines shorter than about 10 cm are left out.
- **Street check:** `npx tsx scripts/check-us-matrix.mts W/matrix.jsonl [--again]`, resumable, about a minute per run. Five kinds of place in different counties of every state, DC and Puerto Rico (dense, small town, rural, structures only, nothing on record, plus blocked publishers) are opened with the real tile code against the real publishers: place, duplicates, category, source and license, depth, and the status wording. A publisher that does not answer makes the place "external", never "pass". `build-coverage-run.mts` puts the result on the data operations page.

## Street map snapshots (2026-12-21)

The GIS and AI functions read one compressed page per layer and map tile from `api/_lib/snapshots`. The registered layer ID chooses the file. The index contains the retrieval date, record count and offset of each page. The two well files split at longitude −90°. A file read failure produces an error for that layer. Only the requested records reach the browser.

| Publisher and dataset | Records served locally | Map behavior |
| --- | ---: | --- |
| [USGS SynDWell-US](https://doi.org/10.5066/P13JP4JQ) | 5,782,555 | 4,570,361 wells have a usable reported bore depth. The others use a surface marker. Positions can be approximate. |
| [Chicago water inventory](https://github.com/InsideClimateNews/2025-08-chicago-lead-service-lines) and [Cook County address points](https://datacatalog.cookcountyil.gov/d/78yw-iddh) | 422,757 | Distinct matched locations only. The file omits addresses, customer attributes and materials. |
| [EPA combined sewer overflow inventory](https://echo.epa.gov/tools/data-downloads/cso-inventory-summary) | 6,565 | Permit features at reported outfall positions. Multiple permits can share an outlet. |
| [FAA Digital Obstacle File](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dof/) | 17,826 | Transmission towers, wire supports and antennas use the published above-ground height and report position tolerances. |
| [USGS National Hydrography Dataset](https://www.usgs.gov/ngp-standards-and-specifications/national-hydrography-dataset-nhd-data-dictionary-feature-domains) | 56,710 | Existing stormwater lines. FCode 33603 identifies open channels. Codes 42820 through 42824 distinguish the placement of stormwater pipes. |

[Water service inventory points in Dallas](https://dallascityhall.com/departments/waterutilities/Pages/Lead-and-Copper-.aspx) come directly from the city's service. The query requests geometry and object ID. Inventory addresses, outfalls and wells never establish a connection to an individual property. Check source age and location accuracy in the record details.

### Refresh and verification

Use a fresh scratch directory for downloads. The downloader reuses cached inputs. Supply the actual retrieval date. Python 3 and a TypeScript runner such as `tsx` are needed. Run from the repository root. Set `WORK` to the survey folder containing Census boundaries, the county measurements and the land grid described above.

```sh
python3 scripts/build-us-snapshots.py "$RAW" --download --date "$RETRIEVED_ON"
TIGER_CACHE="$WORK" node --import tsx scripts/audit-us-snapshots.mts "$WORK"
node --import tsx scripts/build-us-neighborhoods.mts "$WORK"
node --import tsx scripts/audit-us-grid.mts "$WORK" build
npm test -- api/_lib/usSnapshots.test.ts
```

Check source schemas, release dates and row counts when updating a release. The offline audit reads every page through the same geometry and 3D code as the map. It writes `snapshot-counts.json` to the survey folder. The neighborhood build adds those counts to a fresh read of the county files without modifying the files. Keep live layers such as Dallas in the regular county survey. For a changed drainage release, rerun affected street measurements before publishing the neighborhood summary. Points cannot improve the percentage of streets with a mapped line. The nationwide catalog count excludes these separately registered sources.

### Texas water records, December 21, 2026

The [Texas Water Development Board downloads](https://www.twdb.texas.gov/groundwater/data/data-well-reports.asp) supplied 175,758 additional well locations across 254 counties. New well reports with location errors or plugging links, known plugged positions, duplicate positions and matching USGS domestic well identifiers are excluded. The map uses the recorded vertical bore depth where present. Driller coordinates and proposed uses are unverified. No property owner, service address or contact information is included.

To refresh in a new scratch directory, run the following commands with the actual retrieval date. Review counts, rerun the snapshot and coverage audits and update the source description before deployment.

```sh
python3 scripts/build-texas-wells.py WORK
TIGER_CACHE=WORK node --import tsx scripts/check-texas-wells.mts WORK
python3 scripts/build-texas-wells.py WORK YYYY-MM-DD
```

The 28 live public water service inventories in `texasWater.ts` reported 713,007 records. Each request selects only the object ID and geometry. An inventory marker supplies no pipe route or depth. The nine additional El Campo and Roanoke layers reported 14,330 records. Counts may overlap across publishers. Grid squares cover areas of 0.1° by 0.1°, so a record can fall in a square that spans two states.

## Estimated pipes (2026-12-23, rules of 2026-12-24)

Where no publisher's record exists, the map lays out likely water, sewer and storm lines. `api/_lib/estimateTile.ts` gathers one zoom 16 tile (action `estimate`: streets, building outlines, homes and zones, no lines); `src/core/gis/estimatedPipes.ts` lays out the lines in the browser once the published records of that tile have loaded, with the shared rules in `src/core/gis/serviceLines.ts` (all utilities, one function). Nothing is stored in the database.

- **Sources:** OpenStreetMap roads (Esri's hosted live copy `OSM_NA_Highways`, ODbL, credit "© OpenStreetMap contributors"), FEMA USA Structures outlines and addresses, the buildings FEMA lacks from OpenStreetMap (`OSM_NA_Buildings`, ODbL) and Microsoft (`MSBFP2`), one outline per building (`spotsOf`: two outlines that share half their area are one building), US DOT National Address Database, EPA water service areas, Census urban areas and places. Census TIGER streets are no longer used: they lack most private, service and mobile home park lanes.
- **Mains** run along public, private, residential and service roads. Driveways, parking aisles, drive-throughs, alleys, motorways and footpaths get none. A published main within 30 m takes the place of its estimate. Roads in no zone get "possible" mains.
- **A building joins only the main in the road it fronts:** the road its address names (`streetNames.ts` compares spellings), otherwise the nearest road, if no other building stands between. Without an address there is no line when two streets are about equally near, when the walls of the building are nearer to another street than to the one its middle is nearest to (also where a complex is addressed to the road outside), or when the nearest street point is a dead end and another street is near. If that road has no main, there is no line. Never fall back to another street.
- **A line is dropped** when it crosses another building, a neighbour's lot, another road, or is longer than the way to its road plus `LIMITS.marginM` (or `LIMITS.maxM`). `layOutPipes` returns every dropped line with its reason. No nationwide parcel source is connected: pass `tile.parcels` to use the parcel rule; without it a line passing within `LIMITS.yardM` alongside a neighbour's wall is dropped.
- **Last test before drawing** (`gate` in `serviceLines.ts`): every line of every utility is judged once more on the coordinates that will be drawn. Missing data never passes: no real outline or no road, no line; a source that does not answer or is cut off gives a 503 and no lines.
- **Bad source data:** outlines off the globe (FEMA rows in metres) count as missing; an OpenStreetMap "road" that jumps over 0.2 degrees is vandalism (`drawn`) and is ignored.
- **No service known, no service line.** Outside EPA areas (water) and Census urban areas and towns (sewer, storm) buildings get no lines, unless a published main lies in their road. A published septic system rules out a sewer line.
- **Version:** raise `ESTIMATE_VERSION` when the rules or the tile change. Browser and server must agree on it, ids carry it, and an open page with older code is asked to reload, so no old line stays.
- **Addresses fill in for missing buildings.** A point of the US DOT National Address Database with no FEMA building near it counts as a building. If that service does not answer, the tile is made without it. A house in neither list cannot be drawn.
- **Never a record.** Ids start with `est:`, `confidence` is `estimated`, and there is no `reference`. They stay out of `SOURCES`, coverage and neighborhood figures, conflicts, exports, status chips and AI context. Keep it that way.
- **Positions** come from the centre of FEMA's outline (`returnCentroid`), never from LATITUDE and LONGITUDE: some rows hold metres there.
- **Checks** (work folder `.coverage-work`): `every-buildings.mts`, `every-check.mts` (`every-check2.mts` for Connecticut, whose counties changed in 2022) and `every-report.py` (every building and street in the country; reading the buildings and checking them take about two hours), `empty2.mts` (neighborhoods without buildings against the address database), `est-counties.mts` and `est-gaps.mts` (every county), `est-hoods.mts` (neighborhoods without published pipes, by county), `est-accuracy.mts` (distance to published mains).
- **Sample check** (`.coverage-work/services`): `areas.mts` (21 areas in 17 states), `newtiles.mts`, `before.mts`, `after.mts`, `recs.mts` (with published records), `judge.mts` (a separate judge that shares no code with the rules), `table.py`. `strict.mts` judges against the outlines of all three building maps. `.coverage-work/v1224/nation.mts <round> <parallel> <minutes>` does it for one neighborhood in every county per round, with live data. Pass means no line crosses another building or road or joins a road its house does not front.

## Imagery sources (2026-12-24)

- Clouds in the satellite view are in Esri's own pictures: newer satellite scenes replaced clear older ones in places. No layer of ours covers the picture in 2D; 3D dims it on purpose.
- `IMAGERY` in `src/config/map.ts` lists the pictures to choose from: Satellite (Esri World Imagery, the default), Archive (Esri Clarity; Esri retires it in March 2028) and USGS aerial (pictures to zoom 16). `imageryTiles.ts` fills a missing tile from the default source. Tiles are never stored or altered.
- The choice is kept per user and company with the other map choices (`mapPrefs.ts`). A new source needs its host in `connect-src` in `vercel.json` and its credit in `TILES`.
- **Licence:** Esri requires an ArcGIS account and access token for its location services; the app calls both Esri sources without one. USGS is public domain.

## Address report (2026-12-28)

Every address gets a full report, on the map (click a building or search an address), in Ask Ractify, on the Research page and in the map's AI panel. `api/_lib/addressReport.ts` writes it (action `report` of `/api/gis/public`; tool `address_report` of the agent), `src/features/mapping/AddressReport.tsx` shows it, and `src/core/gis/nearRow.ts` words a record the same way on the server and on the map.

- **Parts:** Summary; closest pipe or line on public record of each utility, measured from the walls of the building; who serves the address, with phone numbers; property and neighborhood; ground conditions; the state's 811 rules, with the text for the ticket.
- **Never empty.** All sources are asked at once, 14 s each at most (the record search 16 s). One that does not answer is named at the end and leaves its line out; the 811 rules and the phone and cable companies are read from our own files, so they are always there. A report with something missing is not kept; a complete one is kept for 10 minutes.
- **Never says the ground is clear,** never uses estimated pipes. "Not on record" always comes with who serves the place and 811.
- **Closest record** (`closest.ts`): every catalogued layer whose area reaches the spot, in growing boxes (`layerBox.ts`), lines before structures.

| Fact | Source | Kept as |
|---|---|---|
| Phone, cable and fiber companies per block | FCC National Broadband Map filing of June 30, 2026, through the National Broadband Map Archive (Virginia Tech): 240,881,421 records, one per address, company and kind of wire | `snapshots/service-blocks.bin` (`blocks.ts`) |
| Year built, heating fuel per block group | Census Bureau, American Community Survey 2020-2024, B25035 and B25040 | `snapshots/homes.bin` (`blocks.ts`) |
| Water, sewer, electric, gas company | EPA, HIFLD, EIA (`utilityOwners.ts`) | read live |
| Soil, rock, ground water, corrosion | USDA Soil Survey (`ground.ts`) | read live |
| Flood zone | FEMA (`ground.ts`) | read live |
| Buried fuel tanks within 1,000 ft | EPA UST Finder, 2018 to 2021 (`ground.ts`) | read live |
| Building, county, crossing | FEMA USA Structures, Census geocoder, Esri geocoder (`property.ts`, `place.ts`) | read live |
| 811 center, notice, marks, hand digging | Common Ground Alliance, read December 28, 2026; New York and California have two centers each, by county (`src/config/dig811.ts`) | in the code: read the pages again every few months |

- **FCC service records are not lines.** They say that a company sells wired service to an address, not where its cable runs. They are never drawn and never added to the mapped records without saying so.
- **Which address is meant** (`spotIn` in `research/places.ts`; tested with answers the real geocoder gave): coordinates, an address, or a corner. It has to be on the street and in the town that was typed. The geocoder gives 100 when it knows the town under another name, and 98 or 99 for the town next door. When several places fit, the user gets them as buttons and nothing is searched at a guess.
- **Refresh:** the FCC publishes twice a year (filings of June 30 and December 31), the Census Bureau each December. Steps are at the top of `scripts/build-address-snapshots.py`; Python with `duckdb` is needed. The file names of the archive are listed at https://broadband.cs.vt.edu. Pages of `service-blocks.bin` are read by county, so a lookup takes a few milliseconds.
- **Checked on December 28, 2026:** 400 random blocks (972 rows) of the FCC file against the raw data, no difference; the total equals the raw file's.
