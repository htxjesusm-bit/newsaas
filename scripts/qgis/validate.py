"""Builds QGIS reference results for Ractify's spatial analysis and coordinate conversion.

Development tool only (Ractify does not need QGIS at runtime). Needs QGIS running with the
QGIS MCP plugin on localhost:9876 (see `qgis-headless`). Writes
src/core/gis/__fixtures__/qgis-reference.json, which analysis.test.ts checks Ractify against.

The geometry is FICTIONAL test geometry laid out around a Houston street grid: it is not
infrastructure and is never loaded into the app.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from qgis_client import Qgis  # noqa: E402

LAT0, LNG0 = 29.7604, -95.3698
M_LAT = 111_132.954 - 559.822 * math.cos(2 * math.radians(LAT0))  # rough, only to lay out test shapes
M_LNG = 111_412.84 * math.cos(math.radians(LAT0))


def ll(east, north):
    return [round(LAT0 + north / M_LAT, 9), round(LNG0 + east / M_LNG, 9)]


# Query: a proposed bore with a bend (lat, lng pairs like Ractify stores them).
query = {"kind": "line", "path": [ll(-150, 0), ll(0, 0), ll(120, 60)]}
targets = [
    ("parallel_0_5m", {"kind": "line", "path": [ll(-140, 0.5), ll(-20, 0.5)]}),
    ("parallel_1_4m", {"kind": "line", "path": [ll(-140, -1.4), ll(-20, -1.4)]}),
    ("parallel_2_9m", {"kind": "line", "path": [ll(-140, 2.9), ll(-20, 2.9)]}),
    ("parallel_7m", {"kind": "line", "path": [ll(-140, -7), ll(-20, -7)]}),
    ("parallel_19m", {"kind": "line", "path": [ll(-140, 19), ll(-20, 19)]}),
    ("crossing_main", {"kind": "line", "path": [ll(-60, -40), ll(-55, 40)]}),
    ("crossing_after_bend", {"kind": "line", "path": [ll(60, 80), ll(90, 0)]}),
    ("near_end_cap", {"kind": "line", "path": [ll(-156, -20), ll(-156, 20)]}),
    ("valve_2m", {"kind": "point", "at": ll(-100, 2)}),
    ("manhole_on_bend", {"kind": "point", "at": ll(3, -2.5)}),
    ("hydrant_12m", {"kind": "point", "at": ll(40, 32)}),
    ("hydrant_far", {"kind": "point", "at": ll(0, 120)}),
    ("vault_area_overlapping", {"kind": "polygon", "ring": [ll(-30, -10), ll(-10, -10), ll(-10, 10), ll(-30, 10)]}),
    ("easement_containing_end", {"kind": "polygon", "ring": [ll(100, 40), ll(160, 40), ll(160, 90), ll(100, 90)]}),
    ("lot_5m_away", {"kind": "polygon", "ring": [ll(-120, 5), ll(-80, 5), ll(-80, 30), ll(-120, 30)]}),
    ("diagonal_15m", {"kind": "line", "path": [ll(-80, 25), ll(-40, 15)]}),
]
THRESHOLDS = [0, 1.5, 3, 7.6, 20]
# Measuring: a short bore, a 2 km route, a 40 km transmission run, a lot and a 4 km2 project boundary.
LINES = {"bore": query["path"], "route_2km": [ll(0, 0), ll(1200, 400), ll(1900, 900)], "run_40km": [[29.76, -95.37], [29.95, -95.55], [30.05, -95.75]]}
AREAS = {"lot": [ll(0, 0), ll(30, 0), ll(30, 40), ll(0, 40)], "boundary_4km2": [ll(0, 0), ll(2000, 0), ll(2100, 2000), ll(-100, 2050)]}


def wkt(g):
    xy = lambda p: f"{p[1]!r} {p[0]!r}"  # noqa: E731
    if g["kind"] == "point":
        return f"POINT ({xy(g['at'])})"
    if g["kind"] == "line":
        return "LINESTRING (" + ", ".join(xy(p) for p in g["path"]) + ")"
    ring = g["ring"] + [g["ring"][0]]
    return "POLYGON ((" + ", ".join(xy(p) for p in ring) + "))"


CODE = r'''
import json, processing
from qgis.core import (QgsCoordinateReferenceSystem, QgsCoordinateTransform, QgsFeature, QgsField, QgsGeometry,
                       QgsProject, QgsVectorLayer)
from qgis.PyQt.QtCore import QVariant
data = json.loads(DATA)
wgs = QgsCoordinateReferenceSystem("EPSG:4326")
# Local transverse Mercator on the test area: scale error ~1e-9 over a few hundred meters, so QGIS distances here are true ground distances.
local = QgsCoordinateReferenceSystem.fromProj("+proj=tmerc +lat_0=%f +lon_0=%f +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs" % (data["lat0"], data["lng0"]))
xf = QgsCoordinateTransform(wgs, local, QgsProject.instance())
def layer(name, rows):
    kinds = {QgsGeometry.fromWkt(w).type() for _, w in rows}
    out = {}
    for t, gtype in ((0, "Point"), (1, "LineString"), (2, "Polygon")):
        sel = [(i, w) for i, w in rows if QgsGeometry.fromWkt(w).type() == t]
        if not sel: continue
        vl = QgsVectorLayer(gtype + "?crs=EPSG:4326&field=fid_name:string", name + gtype, "memory")
        fs = []
        for i, w in sel:
            f = QgsFeature(vl.fields()); f.setAttribute("fid_name", i); f.setGeometry(QgsGeometry.fromWkt(w)); fs.append(f)
        vl.dataProvider().addFeatures(fs)
        out[gtype] = processing.run("native:reprojectlayer", {"INPUT": vl, "TARGET_CRS": local, "OUTPUT": "memory:"})["OUTPUT"]
    return out
q = layer("query", [("query", data["query"])])["LineString"]
qg = next(q.getFeatures()).geometry()
tl = layer("t", data["targets"])
dist, inter = {}, []
for gtype, vl in tl.items():
    for f in vl.getFeatures():
        g = f.geometry(); n = f["fid_name"]
        dist[n] = qg.distance(g)
        if qg.intersects(g): inter.append(n)
within = {}
for d in data["thresholds"]:
    hits = []
    for gtype, vl in tl.items():
        if d == 0:
            r = processing.run("native:extractbylocation", {"INPUT": vl, "PREDICATE": [0], "INTERSECT": q, "OUTPUT": "memory:"})["OUTPUT"]
        else:
            r = processing.run("native:extractwithindistance", {"INPUT": vl, "REFERENCE": q, "DISTANCE": d, "OUTPUT": "memory:"})["OUTPUT"]
        hits += [f["fid_name"] for f in r.getFeatures()]
    within[str(d)] = sorted(hits)
buf = processing.run("native:buffer", {"INPUT": q, "DISTANCE": 3.0, "SEGMENTS": 32, "END_CAP_STYLE": 0, "JOIN_STYLE": 0, "DISSOLVE": True, "OUTPUT": "memory:"})["OUTPUT"]
from qgis.core import QgsDistanceArea, QgsPointXY
da = QgsDistanceArea(); da.setSourceCrs(wgs, QgsProject.instance().transformContext()); da.setEllipsoid("WGS84")
meas = {k: da.measureLine([QgsPointXY(p[1], p[0]) for p in v]) for k, v in data["lines"].items()}
areas = {k: da.measureArea(QgsGeometry.fromPolygonXY([[QgsPointXY(p[1], p[0]) for p in v + [v[0]]]])) for k, v in data["areas"].items()}
print(json.dumps({"lengths_m": meas, "areas_m2": areas, "distances_m": dist, "intersects": sorted(inter), "within": within, "buffer_3m_area_m2": next(buf.getFeatures()).geometry().area()}))
'''


def main():
    q = Qgis()
    info = q.call("get_qgis_info")
    payload = {"lat0": LAT0, "lng0": LNG0, "query": wkt(query), "targets": [[n, wkt(g)] for n, g in targets], "thresholds": THRESHOLDS, "lines": LINES, "areas": AREAS}
    r = q.call("execute_code", code="DATA = " + json.dumps(json.dumps(payload)) + "\n" + CODE, timeout=120)
    out = r.get("stdout", "") if isinstance(r, dict) else str(r)
    if isinstance(r, dict) and r.get("error"):
        raise SystemExit(f"QGIS error: {r['error']}\n{out}")
    analysis = json.loads(out.strip().splitlines()[-1])

    # Coordinate conversion: QGIS (PROJ) for the presets Ractify offers on import.
    pts = [ll(e, n) for e, n in [(0, 0), (-5000, 3000), (12000, -8000)]] + [[30.2672, -97.7431], [32.7767, -96.7970], [26.2034, -98.2300]]
    crs = {}
    for code in ["EPSG:2278", "EPSG:2277", "EPSG:2276", "EPSG:2279", "EPSG:26915", "EPSG:26914", "EPSG:3857"]:
        t = q.call("transform_coordinates", source_crs="EPSG:4326", target_crs=code, points=[{"x": p[1], "y": p[0]} for p in pts])
        crs[code] = [[p["x"], p["y"]] for p in t["points"]]

    ref = {
        "note": "Reference results computed by QGIS for FICTIONAL test geometry. Generated by scripts/qgis/validate.py; do not edit by hand.",
        "qgis_version": info.get("qgis_version"),
        "lines": LINES, "areas": AREAS, "query": query, "targets": [{"id": n, "geometry": g} for n, g in targets], "thresholds_m": THRESHOLDS,
        **analysis,
        "crs_points_latlng": pts, "crs": crs,
    }
    dest = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "src", "core", "gis", "__fixtures__", "qgis-reference.json")
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, "w") as fh:
        json.dump(ref, fh, indent=1)
    print(f"QGIS {ref['qgis_version']}: {len(analysis['distances_m'])} distances, intersects={analysis['intersects']}")
    for k, v in analysis["within"].items():
        print(f"  within {k} m: {v}")
    print("  buffer 3 m area:", round(analysis["buffer_3m_area_m2"], 2), "m2")
    print("wrote", os.path.relpath(dest))


if __name__ == "__main__":
    main()
