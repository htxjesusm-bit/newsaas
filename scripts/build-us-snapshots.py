"""Build small, seekable server-side tiles of public utility records for the existing GIS tile API.

    python3 scripts/build-us-snapshots.py WORK --download --date YYYY-MM-DD

WORK is scratch space, never shipped. The source of a row is its published identifier, not
a nearest street, parcel, point interpolated from a line, or service-area polygon. Column
selection is explicit. See docs/DATA_ENGINE.md for sources and how to refresh the audits.
"""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
import hashlib
import html
import json
import math
from pathlib import Path
import re
import shutil
import struct
import time
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import zlib

WELLS = 'https://www.sciencebase.gov/catalog/item/6713ae98d34e761f56fea223'
NHD = 'https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer/6'
CODES = {'pipe': [42820, 42821, 42822, 42823, 42824], 'channel': [33603]}
OUT = Path(__file__).resolve().parents[1] / 'api' / '_lib' / 'snapshots'


def download(url, path=None):
    for i in range(3):
        try:
            with urlopen(Request(url, headers={'User-Agent': 'Ractify-USGS-Data/1.0'}), timeout=240) as r:
                if path is None:
                    return r.read()
                tmp = path.with_suffix('.part')
                with tmp.open('wb') as f:
                    shutil.copyfileobj(r, f)
                if r.headers.get('Content-Length') and tmp.stat().st_size != int(r.headers['Content-Length']):
                    raise OSError('Incomplete download')
                tmp.replace(path)
                return
        except OSError:
            if i == 2:
                raise
            time.sleep(5 * (i + 1))


def fetch_wells(work):
    # ScienceBase generates a temporary public download link on each visit. Never save it in a release.
    page = download(WELLS).decode()
    link = re.search(r'data-url="(https://prod-is-usgs-sb-prod-content\.s3\.amazonaws\.com/6713ae98d34e761f56fea223/Table1_National_Domestic_wells\.txt[^"]*)"', page)
    if not link:
        raise ValueError('USGS published link changed. Download Table1_National_Domestic_wells.txt as WORK/usgs.txt.')
    download(html.unescape(link[1]), work / 'usgs.txt')


def fetch_nhd(folder):
    folder.mkdir(exist_ok=True)

    def query(**p):
        d = json.loads(download(NHD + '/query?' + urlencode(dict(f='json', **p))))
        if 'error' in d:
            raise ValueError(d['error'])
        return d

    for name, codes in CODES.items():
        listing = folder / (name + '-oids.json')
        if not listing.exists():
            data = query(where='fcode IN (' + ','.join(map(str, codes)) + ')', returnIdsOnly='true')
            if not data.get('objectIds'):
                raise ValueError('Empty USGS response')
            listing.write_text(json.dumps(data))
        ids = sorted(json.loads(listing.read_text())['objectIds'])

        def chunk(i):
            dest = folder / f'{name}-{i}.json'
            if dest.exists():
                return
            page = query(objectIds=','.join(map(str, ids[i:i + 400])),
                         outFields='OBJECTID,fcode,gnis_name,lengthkm,fdate,permanent_identifier',
                         returnGeometry='true', outSR=4326, geometryPrecision=6)
            if sorted(r['attributes']['OBJECTID'] for r in page['features']) != ids[i:i + 400]:
                raise ValueError('Incomplete USGS response')
            dest.write_text(json.dumps(page['features'], separators=(',', ':')))

        with ThreadPoolExecutor(2) as pool:
            list(pool.map(chunk, range(0, len(ids), 400)))


def tile(lon, lat, z):
    scale = 1 << z
    return (math.floor((lon + 180) / 360 * scale),
            math.floor((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * scale))


def encoded(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()


def write_pages(name, pages, zoom, count, asof, encode=encoded):
    # One short compressed index and independently compressed pages. The API reads only
    # the index and a single requested page. No national file ever goes to a browser.
    dest = OUT / (name + '.bin')
    tmp = dest.with_suffix('.tmp')
    index = {}
    position = 0
    with tmp.open('wb') as f:
        for key in sorted(pages):
            raw = encode(pages.pop(key))
            if len(raw) > 8_000_000:
                raise ValueError(f'{name} page {key} too large')
            block = zlib.compress(raw, level=7)
            index[key] = [position, len(block)]
            f.write(block)
            position += len(block)
        header = zlib.compress(encoded(dict(version=1, name=name, zoom=zoom, count=count, date=asof, pages=index)))
        f.write(header)
        f.write(struct.pack('<I', len(header)))
    tmp.replace(dest)
    print(name, count, 'records', len(index), 'pages', dest.stat().st_size, 'bytes',
          hashlib.sha256(dest.read_bytes()).hexdigest(), flush=True)


def build_wells(work, asof):
    # Two independent files, split exactly at the -90 degree tile boundary.
    pages = [defaultdict(list), defaultdict(list)]
    stats = Counter()
    states = Counter()
    source = work / 'usgs.txt'
    locations = ['Unknown', 'acc. +/- 25m.', 'Spotted from section lines', 'Spotted from quarters', 'User supplied']
    with source.open(encoding='utf-8-sig') as f:
        fields = f.readline().strip().split('\t')
        if [fields[i] for i in (0, 2, 3, 5, 7, 8, 13, 16, 18, 21)] != [
                'source_well_id', 'Longitude', 'Latitude', 'State', 'location_verification',
                'well_depth_ft', 'source_well_status', 'source_water_use_category',
                'source_location_verification', 'well_depth_confidence_flag']:
            raise ValueError('Review USGS schema before updating')
        for row in f:
            a = row.rstrip('\r\n').split('\t')
            stats['input'] += 1
            if len(a) != len(fields) or not a[0] or not a[2] or not a[3] or 'Domestic (DO)' not in a[16]:
                stats['incomplete'] += 1
                continue
            if a[13] not in ('Active', 'null'):
                stats['inactive'] += 1
                continue
            # Do not present known 140–1,135 m or unlocatable positions as street-level points.
            if a[18] not in locations:
                stats['too coarse'] += 1
                continue
            x, y = round(float(a[2]) * 1e6), round(float(a[3]) * 1e6)
            if not (-125_000_000 < x < -65_000_000 and 24_000_000 < y < 50_000_000):
                stats['outside'] += 1
                continue
            # Only the USGS in-range flag and a positive depth qualify. The flag
            # screens statistical outliers, not the accuracy of a well location.
            depth = float(a[8]) if a[8] and a[21] == '1.0' else 0.0
            if depth < 0 or not depth.is_integer() or depth > 10200:
                raise ValueError('Unexpected well depth')
            flags = ['Unknown', 'No', 'Yes'].index(a[7]) + 4 * (a[13] == 'Active') + 8 * locations.index(a[18])
            tx, ty = tile(x / 1e6, y / 1e6, 11)
            pages[int(x >= -90_000_000)][ty * 2048 + tx].append((x, y, int(depth), flags, a[0]))
            states[a[5]] += 1
            stats['published'] += 1
            stats['depths'] += depth > 0
            stats['status missing'] += a[13] == 'null'
    if stats['input'] != 5_982_715 or stats['published'] < 5_700_000:
        raise ValueError(f'Unexpected release or incomplete input {stats}')

    def columns(rows):
        # Keep coordinates at the same microdegree precision as normalizeArcGIS.
        # Columnar int32, int32, uint16, uint8, then newline-separated source IDs.
        xs, ys, depths, flags, ids = zip(*rows)
        n = len(rows)
        return (struct.pack(f'<I{n}i{n}i{n}H{n}B', n, *xs, *ys, *depths, *flags)
                + '\n'.join(ids).encode())

    print(stats, len(states) - int('' in states), 'named states', dict(states), flush=True)
    for side, data in zip(['west', 'east'], pages):
        write_pages('wells-' + side, data, 11, sum(map(len, data.values())), asof, columns)


def intersects(a, b, x, y, z):
    # Test the segment itself, including tiles crossed between two distant vertices.
    west, east = x * 360 / (1 << z) - 180, (x + 1) * 360 / (1 << z) - 180
    def lat(j):
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * j / (1 << z)))))
    low, high = 0, 1
    for u, v, start, end in ((a[0], b[0], west, east), (a[1], b[1], lat(y + 1), lat(y))):
        if u == v:
            if not start <= u <= end:
                return False
        else:
            t, s = (start - u) / (v - u), (end - u) / (v - u)
            low, high = max(low, min(s, t)), min(high, max(s, t))
    return low <= high


def build_nhd(folder, asof):
    for name, codes in CODES.items():
        ids = sorted(json.loads((folder / (name + '-oids.json')).read_text())['objectIds'])
        if len(ids) != {'pipe': 52405, 'channel': 4305}[name]:
            raise ValueError('Check release and IDs before changing the snapshot')
        pages = defaultdict(list)
        for i in range(0, len(ids), 400):
            rows = json.loads((folder / f'{name}-{i}.json').read_text())
            if sorted(r['attributes']['OBJECTID'] for r in rows) != ids[i:i + 400]:
                raise ValueError('Missing or repeated USGS objects')
            for r in rows:
                paths = r['geometry']['paths']
                if r['attributes']['fcode'] not in codes or len(paths) != 1 or len(paths[0]) < 2:
                    raise ValueError('Unexpected USGS geometry or type')
                keys = set()
                for a, b in zip(paths[0], paths[0][1:]):
                    ax, ay = tile(*a, 13)
                    bx, by = tile(*b, 13)
                    keys.add(ay * 8192 + ax)
                    if (ax, ay) == (bx, by):
                        continue
                    for x in range(min(ax, bx), max(ax, bx) + 1):
                        for y in range(min(ay, by), max(ay, by) + 1):
                            if intersects(a, b, x, y, 13):
                                keys.add(y * 8192 + x)
                for key in keys:
                    pages[key].append(r)
        write_pages('nhd-storm-' + name, pages, 13, len(ids), asof)



CHICAGO = 'https://raw.githubusercontent.com/InsideClimateNews/2025-08-chicago-lead-service-lines/main/data/2025_inventory.xlsx'
COOK = 'https://datacatalog.cookcountyil.gov/resource/78yw-iddh'
CHI_BOUNDS = (-88.0, 41.6, -87.5, 42.05)


def fetch_chicago(work):
    if not (work / 'chicago.xlsx').exists():
        download(CHICAGO, work / 'chicago.xlsx')
    # Public domain address points. Never use tax/mailing records or a routing/geocoding service.
    count = {'$select': 'placename,count(*) AS n', '$group': 'placename', '$order': 'n DESC', '$limit': 20}
    download(COOK + '.json?' + urlencode(count), work / 'cook-count')
    for i in range(0, cook_count(work), 45000):
        page = work / f'cook-{i}.csv'
        if not page.exists():
            data = {'$select': 'add_number,addnum_pre,addnum_suf,st_predir,st_name,st_postyp,st_posdir,stnamecom,post_code,placement,lat,long',
                    '$where': "placename='Chicago'", '$limit': 45000, '$offset': i, '$order': ':id'}
            download(COOK + '.csv?' + urlencode(data), page)


def cook_count(work):
    return int(next(r['n'] for r in json.loads((work / 'cook-count').read_text()) if r.get('placename') == 'Chicago'))


def build_chicago(work, asof):
    """One location per unique point. Exact number, direction, street, suffix, city and ZIP.
    Ignore ambiguous matches, units, ranges and missing numbers rather than placing a point nearby.
    Only look at column A of the city's raw FOIA workbook, not the journalists' derived files.
    """
    import csv
    import zipfile
    from xml.etree.ElementTree import iterparse

    with zipfile.ZipFile(work / 'chicago.xlsx') as book:
        ns = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
        strings = [''.join(s.itertext()) for _, s in iterparse(book.open('xl/sharedStrings.xml')) if s.tag == ns + 'si']
        if strings[0] != 'Service Address':
            raise ValueError('Check city inventory schema')
        # Read only the service address references, skipping template instructions.
        cells = re.compile(rb'<c r="A(\d+)"[^>]* t="s"><v>(\d+)</v>')
        indices = [int(value) for row, value in cells.findall(book.read('xl/worksheets/sheet1.xml')) if int(row) >= 19]
        if len(indices) != 491705:
            raise ValueError(f'Unexpected inventory length {len(indices)}')
        full = re.compile(r'^(\d+) ([NSEW]) (.+), CHICAGO, IL,? (\d{5})$')
        keys = {m.groups() for i in indices if (m := full.fullmatch(' '.join(strings[i].upper().split())))}
        del strings, indices

    # Expand only equivalent components on the county data side, without matching units,
    # lot ranges, similar street names, different ZIPs, or addresses in suburban systems.
    direction = {'NORTH': 'N', 'SOUTH': 'S', 'EAST': 'E', 'WEST': 'W'}
    suffix = {'AVENUE': 'AVE', 'STREET': 'ST', 'PLACE': 'PL', 'BOULEVARD': 'BLVD', 'ROAD': 'RD',
              'DRIVE': 'DR', 'PARKWAY': 'PKWY', 'COURT': 'CT', 'LANE': 'LN', 'HIGHWAY': 'HWY',
              'TERRACE': 'TER', 'CIRCLE': 'CIR', 'SQUARE': 'SQ', 'TRAIL': 'TRL'}
    found = {}
    seen = 0
    for offset in range(0, cook_count(work), 45000):
        with (work / f'cook-{offset}.csv').open(encoding='utf-8-sig') as f:
            for a in csv.DictReader(f):
                seen += 1
                if a['addnum_pre'] or a['addnum_suf'] or a['st_posdir'] or not a['lat'] or not a['long']:
                    continue
                street = (a['st_name'] + ' ' + suffix.get(a['st_postyp'], a['st_postyp'])).strip()
                street = re.sub(r'^SAINT ', 'ST ', street)
                if street == 'DOCTOR MARTIN LUTHER KING JR DR':
                    street = 'DR MARTIN LUTHER KING JR DR'
                if street == 'MONTCLARE AVE':
                    street = 'MONT CLARE AVE'
                key = (a['add_number'], direction.get(a['st_predir'], a['st_predir']), street, a['post_code'])
                if key not in keys:
                    continue
                x, y = float(a['long']), float(a['lat'])
                if not CHI_BOUNDS[0] < x < CHI_BOUNDS[2] or not CHI_BOUNDS[1] < y < CHI_BOUNDS[3]:
                    continue
                location = round(x * 1e6), round(y * 1e6)
                if found.setdefault(key, location) != location:
                    found[key] = None
    if seen != cook_count(work):
        raise ValueError('Incomplete Cook County address file')
    locs = sorted(set(found.values()) - {None})
    print('Chicago', len(keys), 'unique address keys,', len(found), 'found,', sum(z is None for z in found.values()),
          'ambiguous,', len(locs), 'distinct public point matches')
    pages = defaultdict(bytearray)
    for lng, lat in locs:
        x, y = tile(lng / 1e6, lat / 1e6, 14)
        pages[y * 16384 + x].extend(struct.pack('<ii', lng, lat))
    write_pages('chicago-inventory', pages, 14, len(locs), asof, bytes)



CSO = 'https://services.arcgis.com/cJ9YHowT8TU7DUyn/ArcGIS/rest/services/Combined_Sewer_Overflows/FeatureServer/0'
FAA = 'https://aeronav.faa.gov/Obst_Data/DOF_261122.zip'


def fetch_cso(work):
    download(CSO + '/query?f=json&where=1%3D1&returnCountOnly=true', work / 'cso-count')
    for i in range(0, json.loads((work / 'cso-count').read_text())['count'], 1000):
        dest = work / f'cso-{i}'
        if not dest.exists():
            where = {'outFields': 'OBJECTID,permitting_state,perm_feature_type_code,pf_lat,pf_lon,permit_status_code,npdes_id,in_icis,pf_character,perm_feature_nmbr',
                     'orderByFields': 'OBJECTID ASC', 'outSR': '4326', 'geometryPrecision': '6',
                     'resultRecordCount': 1000, 'resultOffset': i, 'f': 'json', 'where': '1=1'}
            download(CSO + '/query?' + urlencode(where), dest)


def add_point(pages, lng, lat, fields):
    x, y = tile(lng, lat, 11)
    pages[y * 2048 + x].append({'attributes': fields, 'geometry': {'x': lng, 'y': lat}})


def build_cso(work, asof):
    """EPA permitted outfalls. Never substitute a facility centroid for missing coordinates."""
    bounds = (OUT.parent / 'engine' / 'states.ts').read_text()
    state = {k: json.loads(v) for k, v in re.findall(r'abbr: "(\w+)".*bbox: (\[[^\]]+\])', bounds)}
    n = json.loads((work / 'cso-count').read_text())['count']
    pages = defaultdict(list)
    seen = set()
    stats = Counter()
    for offset in range(0, n, 1000):
        for r in json.loads((work / f'cso-{offset}').read_text())['features']:
            a = r['attributes']
            seen.add(a['OBJECTID'])
            codes = set((a.get('pf_character') or '').split('|'))
            if (a.get('in_icis') != 'YES' or a.get('perm_feature_type_code') != 'EXO'
                    or 'CLS' in codes or not codes.intersection({'CSO', 'TCS'})
                    or a.get('permit_status_code') not in {'EFF', 'ADC', 'EXP'}):
                stats['closed or ineligible'] += 1
                continue
            # Check coordinates against the permitting state. Quarantine bad values (e.g. a positive
            # Ohio longitude). Do not "repair" them or borrow the permit holder's coordinates.
            lon, lat = a.get('pf_lon'), a.get('pf_lat')
            w, s, e, top = state[a['permitting_state']]
            if not lon or not lat or not w - .02 < lon < e + .02 or not s - .02 < lat < top + .02:
                stats['unusable position'] += 1
                continue
            point = {'OBJECTID': a['OBJECTID'], 'permit': a['npdes_id'], 'outfall': a['perm_feature_nmbr'],
                     'status': a['permit_status_code'], 'treated': 'TCS' in codes}
            add_point(pages, round(lon, 6), round(lat, 6), point)
            stats['accepted'] += 1
    if len(seen) != n or sum(stats.values()) != n or stats['accepted'] < 6000:
        raise ValueError('Check EPA release and paging')
    print('Combined sewer overflow outfalls', stats)
    write_pages('epa-cso', pages, 11, stats['accepted'], asof)


def build_faa(work, asof):
    """Use only a single verified, typed structure with defined accuracy.
    Do not turn generic obstacles, groups, unverified sites or wires into towers.
    """
    import zipfile
    names = {'T-L TWR': 'faa-transmission', 'UTILITY POLE': 'faa-pole', 'ANTENNA': 'faa-antenna'}
    pages = {n: defaultdict(list) for n in names.values()}
    seen = set()
    with zipfile.ZipFile(work / 'faa.zip') as book, book.open('DOF.DAT') as data:
        if b'11/22/26' not in data.readline():
            raise ValueError('Check current FAA cycle and file format')
        for row in data:
            r = row.decode('latin1')
            name = names.get(r[62:80].strip())
            if not name or r[10:11] != 'O' or r[12:14] != 'US' or r[81:82] != '1' or r[97:98] not in ('1', '2', '3'):
                continue
            if r[46] != 'N' or r[60] != 'W' or r[:9] in seen:
                raise ValueError('Unexpected US obstacle coordinates or id')
            seen.add(r[:9])
            lat = int(r[35:37]) + int(r[38:40]) / 60 + float(r[41:46]) / 3600
            lon = -int(r[48:51]) - int(r[52:54]) / 60 - float(r[55:60]) / 3600
            loc = {'OBJECTID': r[:9], 'height': int(r[83:88]), 'horizontal': {'1': 20, '2': 50, '3': 100}[r[97]],
                   'vertical': {'A': 3, 'B': 10, 'C': 20, 'D': 50, 'E': 125}[r[99]]}
            if not (0 < loc['height'] < 2000 and 17 < lat < 72 and -180 < lon < -64):
                raise ValueError('Unexpected US obstacle position or height')
            add_point(pages[name], round(lon, 6), round(lat, 6), loc)
    for name, parts in pages.items():
        write_pages(name, parts, 11, sum(map(len, parts.values())), asof)


OUTFALLS = 'https://echo.epa.gov/files/echodownloads/npdes_outfalls_layer.zip'


def build_outfalls(work, asof):
    """Keep only permit-feature coordinates and unambiguous permit components."""
    import csv
    import io
    import zipfile
    bounds = (OUT.parent / 'engine' / 'states.ts').read_text()
    states = {abbr: json.loads(box) for abbr, fips, box in
              re.findall(r'abbr: "(\w+)", name: "[^"]+", fips: "(\d+)", bbox: (\[[^\]]+\])', bounds) if int(fips) < 60}
    if len(states) != 51:
        raise ValueError('Check state metadata')
    points = {}
    with zipfile.ZipFile(work / 'outfalls.zip') as z, z.open('npdes_outfalls_layer.csv') as f:
        for r in csv.DictReader(io.TextIOWrapper(f, encoding='latin1')):
            if r['LATLONG_TYPE'] != 'Permitted Feature' or r['SUB_TYPE_DESC'] != 'External Outfall':
                continue
            if r['PERMIT_STATUS_CODE'] not in ('EFF', 'ADC') or r['STATE_CODE'] not in states:
                continue
            components = set(r['PERMIT_COMPONENTS'].split(', '))
            if components in ({'Industrial Stormwater'}, {'Urban Stormwater'}):
                kind = 'storm'
            elif 'POTW' in components and components <= {'POTW', 'Pretreatment', 'Biosolids'}:
                kind = 'sewer'
            else:
                continue
            permit, number = r['EXTERNAL_PERMIT_NMBR'], r['PERM_FEATURE_NMBR']
            if not permit or not number or not r['LONGITUDE83'] or not r['LATITUDE83']:
                continue
            x, y = round(float(r['LONGITUDE83']), 6), round(float(r['LATITUDE83']), 6)
            w, s, e, n = states[r['STATE_CODE']]
            if not (w <= x <= e and s <= y <= n):
                continue
            key = permit + '-' + number
            item = (kind, x, y, {'OBJECTID': key, 'permit': permit, 'outfall': number, 'status': r['PERMIT_STATUS_CODE']})
            points[key] = item if points.get(key, item) == item else None
    for kind in ['storm', 'sewer']:
        pages = defaultdict(list)
        for item in points.values():
            if item and item[0] == kind:
                add_point(pages, *item[1:])
        count = sum(len(p) for p in pages.values())
        if count < 10000:
            raise ValueError('Incomplete EPA release')
        write_pages('epa-' + kind + '-outfall', pages, 11, count, asof)


WIND = 'https://energy.usgs.gov/uswtdb/assets/data/uswtdbCSV.zip'
# Annual Form EIA-860, archived by the Public Utility Data Liberation project.
PLANTS = 'https://zenodo.org/records/22710654/files/eia860-2025.zip'


def fetch_generation(work):
    download(WIND, work / 'wind.zip')
    download(PLANTS, work / 'form860.zip')


def build_generation(work, asof):
    """Use state-labelled land sites and preserve reported positions. A plant point represents a facility."""
    import csv
    import io
    import zipfile
    bounds = (OUT.parent / 'engine' / 'states.ts').read_text()
    states = {abbr: (name, json.loads(box)) for abbr, name, fips, box in
              re.findall(r'abbr: "(\w+)", name: "([^"]+)", fips: "(\d+)", bbox: (\[[^\]]+\])', bounds) if int(fips) < 60}
    by_name = dict(states.values())
    if len(states) != 51:
        raise ValueError('Check state metadata')

    def inside(state, x, y):
        if state not in by_name:
            return False
        w, s, e, n = by_name[state]
        return w <= x <= e and s <= y <= n

    pages, seen, counts = defaultdict(list), set(), Counter()
    with zipfile.ZipFile(work / 'wind.zip') as z, z.open('uswtdb_V9_1_20260928.csv') as f:
        for a in csv.DictReader(io.TextIOWrapper(f, encoding='latin1')):
            if a['t_conf_loc'] != '3' or a['t_offshore'] != '0' or a['t_state'] not in states:
                continue
            x, y = round(float(a['xlong']), 6), round(float(a['ylat']), 6)
            state = states[a['t_state']][0]
            if not inside(state, x, y) or (x, y) in seen:
                continue
            seen.add((x, y))
            attrs = {'OBJECTID': int(a['case_id']), 'project': a['p_name']}
            if a['t_conf_atr'] == '3' and 0 < float(a['t_hh'] or 0) <= 200:
                attrs['hub'] = float(a['t_hh'])
            add_point(pages, x, y, attrs)
            counts[state] += 1
    print('Wind states', len(counts), 'hub heights', sum('hub' in r['attributes'] for p in pages.values() for r in p))
    if len(seen) < 76000:
        raise ValueError('Check USWTDB release')
    write_pages('usgs-wind', pages, 11, len(seen), asof)

    pages, seen, counts = defaultdict(list), set(), Counter()
    import openpyxl  # pip install openpyxl, needed only for the annual generator workbook

    def rows(archive, filename, sheet):
        wb = openpyxl.load_workbook(io.BytesIO(archive.read(filename)), read_only=True, data_only=True)
        try:
            it = wb[sheet].iter_rows(min_row=2, values_only=True)
            columns = next(it)
            for row in it:
                yield dict(zip(columns, row))
        finally:
            wb.close()

    capacity = Counter()
    with zipfile.ZipFile(work / 'form860.zip') as z:
        for unit in rows(z, '3_1_Generator_Y2025.xlsx', 'Operable'):
            if unit['Plant Code'] and unit['State'] in states:
                capacity[unit['Plant Code']] += float(unit['Nameplate Capacity (MW)'] or 0)
        for plant in rows(z, '2___Plant_Y2025.xlsx', 'Plant'):
            code = plant['Plant Code']
            if code not in capacity or plant['State'] not in states:
                continue
            state = states[plant['State']][0]
            x, y = plant['Longitude'], plant['Latitude']
            if not x or not y or not inside(state, x, y):
                continue
            if code in seen:
                raise ValueError(f'Duplicate EIA plant {code}')
            seen.add(code)
            counts[state] += 1
            add_point(pages, round(x, 6), round(y, 6), {'OBJECTID': code, 'plant': plant['Plant Name'],
                                                       'mw': round(capacity[code], 3)})
    if len(seen) < 12000 or set(counts) != set(by_name):
        raise ValueError('Incomplete EIA release')
    print('Plant jurisdictions', len(counts))
    write_pages('eia-plants', pages, 11, sum(counts.values()), asof)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('work', type=Path)
    parser.add_argument('--download', action='store_true')
    parser.add_argument('--only', choices=['wells', 'nhd', 'chicago', 'cso', 'faa', 'generation', 'outfalls'])
    parser.add_argument('--date', type=date.fromisoformat, required=True, help='Actual retrieval date')
    args = parser.parse_args()
    args.work.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(exist_ok=True)
    if args.only in (None, 'wells'):
        if args.download and not (args.work / 'usgs.txt').exists():
            fetch_wells(args.work)
        build_wells(args.work, args.date.isoformat())
    if args.only in (None, 'nhd'):
        if args.download:
            fetch_nhd(args.work / 'nhd')
        build_nhd(args.work / 'nhd', args.date.isoformat())
    if args.only in (None, 'chicago'):
        if args.download:
            fetch_chicago(args.work)
        build_chicago(args.work, args.date.isoformat())
    if args.only in (None, 'cso'):
        if args.download:
            fetch_cso(args.work)
        build_cso(args.work, args.date.isoformat())
    if args.only in (None, 'faa'):
        if args.download and not (args.work / 'faa.zip').exists():
            download(FAA, args.work / 'faa.zip')
        build_faa(args.work, args.date.isoformat())

    if args.only in (None, 'generation'):
        if args.download:
            fetch_generation(args.work)
        build_generation(args.work, args.date.isoformat())

    if args.only in (None, 'outfalls'):
        if args.download:
            download(OUTFALLS, args.work / 'outfalls.zip')
        build_outfalls(args.work, args.date.isoformat())
