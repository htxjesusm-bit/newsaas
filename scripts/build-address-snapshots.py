"""Two small nationwide files the address report reads by census block.

1. Who offers wired phone, cable and fiber service at the addresses of every block. Source: FCC National Broadband Map availability filings (one record per address, company and kind of wire), read from the
Virginia Tech National Broadband Map Archive. Step 1 (count): one Parquet file per state with the distinct addresses per
2020 census block, provider and kind of wire (copper 10, cable 40, fiber 50). Step 2 (pack): one small file the map
server reads by county.
2. When the homes of every block group were built and how they are heated. Source: Census Bureau, American Community
Survey, tables B25035 and B25040. Steps and checks: docs/DATA_ENGINE.md, "Address report".

  python build-address-snapshots.py count <archive .parquet address> <folder> [state ...]
  python build-address-snapshots.py pack <folder> <filing date> <output .bin> [state ...]
  python build-address-snapshots.py homes <b25035.dat> <b25040.dat> <survey years> <output .bin>
"""
import glob, json, os, struct, sys, time, zlib

KINDS = {10: 0, 40: 1, 50: 2}


def varint(out, n):
    while n > 127:
        out.append((n & 127) | 128)
        n >>= 7
    out.append(n)


def count(source, folder, states):
    import duckdb
    os.makedirs(folder, exist_ok=True)
    c = duckdb.connect()
    c.execute("load httpfs; set threads=2; set memory_limit='2000MB'")
    states = states or [r[0] for r in c.execute("select distinct state_usps from read_parquet(?) order by 1", [source]).fetchall()]
    for s in states:
        path = os.path.join(folder, f"{s}.parquet")
        if os.path.exists(path):
            continue
        c.execute(f"""copy (select block_geoid b, provider_id::uint32 p, technology::utinyint t, any_value(brand_name) name, count(distinct location_id)::int n
          from read_parquet('{source}') where state_usps='{s}' and technology in (10,40,50) group by 1,2,3) to '{path}.part' (format parquet)""")
        os.rename(path + '.part', path)
        print(s, flush=True)


def county_page(rows, ids):
    """rows: (block, company, kind, addresses), sorted. Neighboring blocks mostly share the same companies, so each list of
    companies is stored once and blocks point to it; counts are stored as the distance from the block's largest."""
    local, sets, blocks = {}, {}, {}
    for b, name, kind, n in rows:
        blocks.setdefault(int(b[5:]), []).append((local.setdefault(ids[name], len(local)) * 3 + KINDS[kind], n))
    out, a, s, top, rest = bytearray(), bytearray(), bytearray(), bytearray(), bytearray()
    last = 0
    for b in sorted(blocks):
        e = sorted(blocks[b])
        key = tuple(x[0] for x in e)
        m = max(x[1] for x in e)
        varint(a, b - last)
        last = b
        varint(s, sets.setdefault(key, len(sets)))
        varint(top, m)
        for _, n in e:
            varint(rest, m - n)
    varint(out, len(local))
    for i in local:
        varint(out, i)
    varint(out, len(sets))
    for key in sets:
        varint(out, len(key))
        for v in key:
            varint(out, v)
    varint(out, len(blocks))
    return bytes(out + a + s + top + rest)


def pack(folder, date, output, states):
    import duckdb
    c = duckdb.connect()
    c.execute("set threads=2; set memory_limit='2000MB'")
    files = [f for f in sorted(glob.glob(os.path.join(folder, '*.parquet'))) if not states or os.path.basename(f)[:2] in states]
    names = [r[0] for r in c.execute("select name from read_parquet(?) group by 1 order by sum(n) desc, 1", [files]).fetchall()]
    ids = {n: i for i, n in enumerate(names)}
    pages, total, blocks = {}, 0, 0
    with open(output + '.part', 'wb') as f:
        for path in files:
            county, rows = None, []

            def flush():
                if rows:
                    z = zlib.compress(county_page(rows, ids), 9)
                    pages[int(county)] = [f.tell(), len(z)]
                    f.write(z)

            cur = c.execute("select b, trim(name), t, sum(n)::int from read_parquet(?) group by all order by 1,2,3", [path])
            seen = None
            while True:
                part = cur.fetchmany(100_000)
                if not part:
                    break
                for r in part:
                    if r[0][:5] != county:
                        flush()
                        county, rows = r[0][:5], []
                    rows.append(r)
                    total += r[3]
                    if r[0] != seen:
                        blocks += 1
                        seen = r[0]
            flush()
        index = zlib.compress(json.dumps({'version': 1, 'name': os.path.basename(output)[:-4], 'count': total, 'blocks': blocks, 'date': date, 'companies': [n.strip() for n in names], 'pages': pages}, separators=(',', ':')).encode(), 9)
        f.write(index)
        f.write(struct.pack('<I', len(index)))
    os.rename(output + '.part', output)
    print(f"{total:,} service records, {blocks:,} blocks, {len(names):,} companies, {len(pages):,} counties, {os.path.getsize(output) / 1e6:.1f} MB")


def homes(built_file, heat_file, years, output):
    def rows(path):
        for line in open(path):
            if line.startswith('1500000US'):
                v = line.rstrip('\n').split('|')
                yield v[0][9:], [int(x) if x not in ('', '.') else -1 for x in v[1::2]]

    # Connecticut's survey uses its new planning regions, its 2020 blocks the old counties: there the tract alone is the key.
    key = lambda g: int('09000' + g[5:]) if g.startswith('09') else int(g)
    out, twice = {}, set()
    for g, (year,) in rows(built_file):
        k = key(g)
        (twice.add(k) if k in out else out.__setitem__(k, [year if 1900 < year < 2100 else 0, 0, 0, 0, 0, 0]))
    for g, v in rows(heat_file):
        k = key(g)
        if k in out and v[0] > 0:
            out[k][1:] = [v[0]] + [round(100 * max(0, x) / v[0]) for x in (v[1], v[2], v[3], v[4])]
    keys = sorted(k for k, v in out.items() if k not in twice and (v[0] or v[1]))
    a, columns = bytearray(), [bytearray() for _ in range(6)]
    last = 0
    for k in keys:
        varint(a, k - last)
        last = k
        v = out[k]
        columns[0].append(v[0] - 1900 if v[0] else 0)
        varint(columns[1], v[1])
        for i in range(2, 6):
            columns[i].append(v[i])
    head = json.dumps({'version': 1, 'name': 'homes', 'count': len(keys), 'years': years}).encode()
    body = zlib.compress(struct.pack('<I', len(head)) + head + a + b''.join(columns), 9)
    open(output, 'wb').write(body)
    print(f"{len(keys):,} block groups, {len(twice)} left out (same tract number twice in Connecticut), {len(body) / 1e6:.2f} MB")


if __name__ == '__main__':
    t = time.time()
    if sys.argv[1] == 'homes':
        homes(*sys.argv[2:6])
    elif sys.argv[1] == 'count':
        count(sys.argv[2], sys.argv[3], sys.argv[4:])
    else:
        pack(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5:])
    print(f"{time.time() - t:.0f} s")
