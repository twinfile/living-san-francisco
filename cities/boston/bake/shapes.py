"""Transit geometry with elevation: rail/ferry lines (tunnels, viaducts) and bus route shapes.  -> city/shapes.json"""
import sys, json, pickle, csv, io, zipfile, gzip, collections, numpy as np, shapely
from shapely import STRtree
from scipy import ndimage
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import *
GEO, SHAPES, OUT = sys.argv[1:4]
L = pickle.load(open(GEO + '/osm/layers.pkl', 'rb')); rails = L['rail']; roads = [r for r in L['road'] if r[3] or r[4]]
_h = gzip.open(OUT + '/height.bin.gz').read()
if _h[:4] == b'LBH2':
    _n = GH * GW; _z = np.frombuffer(_h, 'u1', _n, 4).astype('i4') | (np.frombuffer(_h, 'u1', _n, 4 + _n).astype('i4') << 8); _d = ((_z >> 1) ^ -(_z & 1)).astype('i2').astype('i4')
    HG = np.cumsum(np.cumsum(_d).astype('i2').astype('i4').reshape(GH, GW), axis=1).astype('i2') / 16
else: HG = np.frombuffer(_h, '<i2').reshape(GH, GW) / 16
def height(x, n):
    fx = np.clip((np.asarray(x) - GX0) / CELL, 0, GW - 1.001); fn = np.clip((np.asarray(n) - GN0) / CELL, 0, GH - 1.001); i, j = fx.astype(int), fn.astype(int); a, b = fx - i, fn - j
    return (HG[j, i] * (1 - a) + HG[j, i + 1] * a) * (1 - b) + (HG[j + 1, i] * (1 - a) + HG[j + 1, i + 1] * a) * b
HAG = np.load(GEO + '/ras/hag2.npy', mmap_mode='r'); N_END = (TY1 + 1) * TILE
def hag(x, n):
    c = np.clip(((x - GX0) / 2).astype(int), 0, HAG.shape[1] - 1); r = np.clip(((N_END - n) / 2).astype(int), 0, HAG.shape[0] - 1); v = HAG[r, c] / 10.0; return np.where(v > 6000, 0, v)
FAM = {'subway': {'subway', 'light_rail'}, 'lightrail': {'light_rail', 'tram', 'subway'}, 'commuter': {'rail'}, 'silverline': set()}
def flags(p, typ):
    if typ == 'silverline': src = [(g, br, tn) for g, c, link, br, tn, *_ in roads]
    else: src = [(g, br, tn) for g, k, br, tn, *_ in rails if k in FAM[typ]]
    t = STRtree([s[0] for s in src]); pts = shapely.points(p); idx = t.query_nearest(pts, max_distance=22 if typ != 'silverline' else 9, all_matches=False); u = np.zeros(len(p), bool); b = np.zeros(len(p), bool)
    for i, k in idx.T:
        b[i], u[i] = src[k][1] and not src[k][2], src[k][2]
    return u, b
out = {}
for s in json.load(open(SHAPES)):
    a = np.array(s['path']); x, n = fwd(a[:, 1], a[:, 0]); g = shapely.LineString(np.column_stack([x, n])); typ = s['type']
    if typ == 'ferry': q = np.column_stack([x, n, np.zeros(len(x))]); fl = np.zeros(len(x), int)
    else:
        m = max(2, int(g.length / 18) + 1); p = shapely.get_coordinates(shapely.line_interpolate_point(g, np.linspace(0, g.length, m))); z = height(p[:, 0], p[:, 1]); u, b = flags(p, typ)
        u = ndimage.binary_closing(ndimage.binary_opening(u, iterations=1), iterations=3); h = ndimage.median_filter(np.clip(hag(p[:, 0], p[:, 1]), 0, 45), 5); z = z + np.where(b & ~u, h, 0); z = np.where(u, np.minimum(z - 12, 3 if typ == 'subway' else z - 8), z + 0.3); z = ndimage.gaussian_filter1d(z, 2.2, mode='nearest')
        q = np.column_stack([p, z]); fl = u.astype(int) + 2 * (b & ~u)
        keep = np.ones(m, bool)   # drop collinear points
        for k in range(1, m - 1):
            d1, d2 = q[k] - q[k - 1], q[k + 1] - q[k]
            if fl[k] == fl[k - 1] == fl[k + 1] and k % 4 and abs(d1[0] * d2[1] - d1[1] * d2[0]) < 1.2 and abs(d1[2] - d2[2]) < .15: keep[k] = False
        q, fl = q[keep], fl[keep]
    R = out.setdefault(s['route'], dict(color=s['color'], name=s['name'], type=typ, lines=[])); R['lines'].append([round(float(v), 1) for r in zip(q[:, 0], -q[:, 1], q[:, 2], fl) for v in r])
BR = [g for g, c, link, br, tn, *_ in L['road'] if br and not tn and c <= 5]; BT = STRtree(BR)
z = zipfile.ZipFile(GEO + '/misc/gtfs.zip'); rd = lambda f: csv.DictReader(io.TextIOWrapper(z.open(f), 'utf-8-sig'))
pat = {r['representative_trip_id']: r for r in rd('route_patterns.txt') if r['route_pattern_typicality'] in ('1', '2', '3')}; sh = collections.defaultdict(set)
for t in rd('trips.txt'):
    if t['trip_id'] in pat and t['route_id'] not in out: sh[t['shape_id']].add((t['route_id'], t['direction_id']))
pts = collections.defaultdict(list)
for r in rd('shapes.txt'):
    if r['shape_id'] in sh: pts[r['shape_id']].append((int(r['shape_pt_sequence']), float(r['shape_pt_lon']), float(r['shape_pt_lat'])))
routes = {r['route_id']: r for r in rd('routes.txt')}; bus = {}; seen = collections.defaultdict(list)
for sid, v in pts.items():
    a = np.array(sorted(v)); x, n = fwd(a[:, 1], a[:, 2]); g = shapely.LineString(np.column_stack([x, n])).simplify(3)
    for rid, d in sh[sid]:
        if routes[rid]['route_type'] != '3': continue
        if any(g.hausdorff_distance(o) < 25 for o in seen[rid, d]) or len(seen[rid, d]) >= 5: continue
        seen[rid, d].append(g); m = max(2, int(g.length / 30) + 1); ds = np.linspace(0, g.length, m); p = shapely.get_coordinates(shapely.line_interpolate_point(g, ds)); sp = shapely.points(p); on = np.zeros(m, bool)
        near = BT.query_nearest(sp, max_distance=9, all_matches=False)
        for i, k in near.T:
            e = BR[k]; s0 = e.project(sp[i]); q0, q1 = e.interpolate(max(0, s0 - 5)), e.interpolate(min(e.length, s0 + 5)); d1 = np.array([q1.x - q0.x, q1.y - q0.y]); d2 = p[min(i + 1, m - 1)] - p[max(i - 1, 0)]
            on[i] = abs(d1 @ d2) > 0.9 * (np.hypot(*d1) * np.hypot(*d2) + 1e-9)
        yy = height(p[:, 0], p[:, 1]) + ndimage.median_filter(np.clip(hag(p[:, 0], p[:, 1]), 0, 50), 3) + .3; vs = [(shapely.line_locate_point(g, shapely.points(c)), c, -1) for c in shapely.get_coordinates(g)] + [(ds[i], p[i], yy[i]) for i in np.where(on)[0]]; vs.sort(key=lambda v: v[0]); L_ = []
        for sd, c, y in vs:
            j = int(round(sd / g.length * (m - 1))); y = y if y >= 0 else (yy[j] if on[j] else -1); L_ += [int(round(c[0])), int(round(-c[1])), round(float(y), 1) if y >= 0 else -1]
        bus.setdefault(rid, []).append([int(d)] + L_)
json.dump(dict(rail=out, bus=bus), open(OUT + '/shapes.json', 'w'), separators=(',', ':')); print(len(out), len(bus), sum(len(b) for v in bus.values() for b in v))
