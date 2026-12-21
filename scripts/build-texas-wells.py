"""Prepare public TWDB water supply wells, with no owner, address or contact fields.
Run before and after scripts/check-texas-wells.mts to require a Texas Census land match.
"""
import csv
import json
import math
from pathlib import Path
import runpy
import struct
import sys
import zipfile
import zlib
from collections import Counter, defaultdict

shared = runpy.run_path(str(Path(__file__).with_name('build-us-snapshots.py')))
work = Path(sys.argv[1])
base = 'https://www.twdb.texas.gov/mapping/gisdata/doc/well/'
uses = {'Domestic', 'Public Supply', 'Stock', 'Irrigation', 'Commercial', 'Industrial', 'Fire'}


def dbf(name, fields):
    path = work / (name + '.zip')
    if not path.exists():
        shared['download'](base + path.name, path)
    with zipfile.ZipFile(path) as z, z.open(name + '.dbf') as f:
        header = f.read(32)
        n, start, size = struct.unpack_from('<IHH', header, 4)
        cols, offset = {}, 1
        for _ in range((start - 33) // 32):
            d = f.read(32)
            cols[d[:11].rstrip(b'\0').decode()] = slice(offset, offset + d[16])
            offset += d[16]
        if offset != size or f.read(1) != b'\r':
            raise ValueError('Check TWDB schema')
        take = [cols[name] for name in fields.split()]
        for _ in range(n):
            row = f.read(size)
            if len(row) != size:
                raise ValueError('Incomplete TWDB release')
            if row[0] == 32:
                yield [row[s].strip().decode('latin1') for s in take]


def existing():
    # SynDWell records use TX + zero-padded report number or TXWDB- + state well number.
    ids, places = set(), set()
    with (shared['OUT'] / 'wells-west.bin').open('rb') as f:
        f.seek(-4, 2)
        length = struct.unpack('<I', f.read(4))[0]
        f.seek(-length - 4, 2)
        pages = json.loads(zlib.decompress(f.read(length)))['pages']
        x0, y0 = shared['tile'](-107, 37, 11)
        x1, y1 = shared['tile'](-93, 25, 11)
        for key, (pos, size) in pages.items():
            y, x = divmod(int(key), 2048)
            if not (x0 <= x <= x1 and y0 <= y <= y1):
                continue
            f.seek(pos)
            row = zlib.decompress(f.read(size))
            n = struct.unpack_from('<I', row)[0]
            ids.update(row[4+11*n:].decode().splitlines())
            xy = struct.unpack_from(f'<{n*2}i', row, 4)
            places.update(zip(xy[:n], xy[n:]))
    return ids, places


def prepare():
    ids, places = existing()
    plugged = set()
    for num, lon, lat in dbf('SDRDB_plug_locations', 'WellReport LongitudeD LatitudeDD'):
        if num:
            plugged.add(num)
        if lon and lat:
            places.add((round(float(lon)*1e6), round(float(lat)*1e6)))
    with (work / 'tx-input.csv').open('w') as f:
        out = csv.writer(f, lineterminator='\n')
        sources = [
            ('SDRDB_well_locations', 'WellReport LongitudeD LatitudeDD ProposedUs BoreholeDe WellType PluggingRe LocationEr'),
            ('TWDB_Groundwater', 'StateWellN CoordDDLon CoordDDLat PrimaryWat WellDepth WellType'),
        ]
        for name, fields in sources:
            for num, lon, lat, use, depth, kind, *flags in dbf(name, fields):
                if not num or not lat or not lon or use not in uses:
                    continue
                if flags:
                    if flags != ['', '0'] or num in plugged or kind != 'New Well':
                        continue
                    key = 'TX' + num.zfill(7)
                else:
                    if kind != 'Withdrawal of Water':
                        continue
                    key = 'TXWDB-' + num
                point = round(float(lon)*1e6), round(float(lat)*1e6)
                if key in ids or point in places or not (-107e6 < point[0] < -93e6 and 25e6 < point[1] < 37e6):
                    continue
                places.add(point)
                ids.add(key)
                ft = float(depth or 0)
                out.writerow([*point, key, use, round(ft, 2) if 0 < ft <= 10200 else 0])


def build():
    pages, stats = defaultdict(list), Counter()
    with (work / 'tx-checked.csv').open() as f:
        for x, y, key, use, depth in csv.reader(f):
            attrs = dict(OBJECTID=key, use=use, depth=float(depth))
            shared['add_point'](pages, int(x)/1e6, int(y)/1e6, attrs)
            stats[use] += 1
    if sum(stats.values()) < 100000:
        raise ValueError('Check input, land matches and coverage')
    print(stats)
    shared['write_pages']('tx-water-wells', pages, 11, sum(stats.values()), sys.argv[2])


if __name__ == '__main__':
    if len(sys.argv) == 2:
        prepare()
    else:
        build()
