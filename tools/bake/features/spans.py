"""Load bridge towers, masses and arches, then draw span detail."""
import math, re
import numpy as np, shapely
from shapely.geometry import Polygon
from shapely import STRtree
from features import decks, state
from features.state import SPAN_KINDS

H = None
SPAN_CHAIN = {}

def bind(host):
    global H
    H = state.bind(host)
    decks.bind(host)
    return H

def getAllParts():
    return list(H.L.get('part', []))
def getOnePart(i):
    return getAllParts()[i]
def getManyParts(keep):
    return [row for row in getAllParts() if keep(row)]
def getAllBuildings():
    return list(range(len(H.bg)))
def getOneBuilding(k):
    return H.bg[k], H.rows[k]
def getManyBuildings(keep):
    return [k for k in getAllBuildings() if keep(k)]
def getAllOsmBuildings():
    return list(H.L.get('osm_building', []))
def getManyOsmBuildings(keep):
    return [row for row in getAllOsmBuildings() if keep(row)]
def getAllSpans():
    return list(getattr(H, 'SPAN_ROADS', []) or [])
def getOneSpan(k):
    return decks.getOneRoad(k)
def getManySpans(keep):
    return [k for k in getAllSpans() if keep(k)]
def getAllTowers():
    return list(getattr(H, 'BRIDGE_TOWERS', []) or [])
def getOneTower(i):
    return getAllTowers()[i]
def getManyTowers(keep):
    return [tw for tw in getAllTowers() if keep(tw)]
def getAllMasses():
    return list(getattr(H, 'BRIDGE_MASSES', []) or [])
def getManyMasses(keep):
    return [m for m in getAllMasses() if keep(m)]
def span_mat(name):
    return decks.span_mat(name)

def isTowerPart(tags):
    return tags.get('tower:type') == 'bridge' or (tags.get('man_made') == 'tower' and 'bridge' in (tags.get('tower:type') or ''))
def towerPiece(g, tags):
    ph = H.parse_num(tags.get('height')); mh = H.parse_num(tags.get('min_height')) or 0.0
    if not ph or ph < 4: return None
    return (g, ph, mh)
def getManyTowerSeeds():
    out = []
    for g, tags in getManyParts(lambda row: isTowerPart(row[1])):
        piece = towerPiece(g, tags)
        if piece: out.append(piece)
    return out
def addManyTowerNeighbors(pieces):
    seed = [p[0] for p in pieces]
    if not seed: return pieces
    stree = STRtree(seed)
    for g, tags in getAllParts():
        if tags.get('tower:type') == 'bridge': continue
        piece = towerPiece(g, tags)
        if not piece: continue
        if any(g.distance(seed[j]) < 18 for j in stree.query(g.buffer(18), predicate='intersects')): pieces.append(piece)
    return pieces
def clusterOneTower(clusters, g, ph, mh):
    c = g.centroid; hit = None
    for clu in clusters:
        if math.hypot(c.x - clu['x'], c.y - clu['y']) < 36: hit = clu; break
    if hit is None:
        hit = {'x': c.x, 'y': c.y, 'top': 0.0, 'pieces': [], 'mat': H.MAT['bridge']}; clusters.append(hit)
    z0 = float(decks.bridge_ground(c.x, c.y))
    hit['pieces'].append((g, z0 + mh, z0 + ph)); hit['top'] = max(hit['top'], z0 + ph)
    hit['x'] = (hit['x'] + c.x) * 0.5; hit['y'] = (hit['y'] + c.y) * 0.5
def addOneSolidTower(clusters, k, stree):
    g, row = getOneBuilding(k); h = row[0]
    if not h or h < 90 or H.BAREA[k] > 3500 or H.BAREA[k] < 40: return
    x, n = H.cent[k]
    near = stree.query(shapely.Point(x, n).buffer(42), predicate='intersects')
    if not len(near): return
    if any(math.hypot(x - c['x'], n - c['y']) < 40 for c in clusters): return
    z0 = float(decks.bridge_ground(x, n)); nm = row[7] or ''
    clusters.append({'x': float(x), 'y': float(n), 'top': z0 + float(h), 'pieces': [(g, z0, z0 + float(h))], 'mat': span_mat(nm), 'solid': True})
def paintOneTower(clu, spans, span_geoms, stree):
    if stree is None: return
    j = stree.nearest(shapely.Point(clu['x'], clu['y']))
    if span_geoms[j].distance(shapely.Point(clu['x'], clu['y'])) < 55:
        clu['mat'] = span_mat(decks.getOneRoad(spans[j])[8])
def load_bridge_towers(spans):
    pieces = addManyTowerNeighbors(getManyTowerSeeds())
    clusters = []
    for g, ph, mh in pieces: clusterOneTower(clusters, g, ph, mh)
    span_geoms = [decks.getOneRoad(k)[0] for k in spans]
    stree = STRtree(span_geoms) if span_geoms else None
    if stree is not None:
        for k in getAllBuildings(): addOneSolidTower(clusters, k, stree)
    for clu in clusters: paintOneTower(clu, spans, span_geoms, stree)
    return clusters

def massTop(nm, z0, deck, tagged):
    if tagged and tagged > 2: return z0 + tagged
    if re.search(r'pylon', nm or '', re.I): return max(z0 + 28.0, deck + 16.0)
    return max(z0 + 18.0, deck + 2.5)
def loadOneMass(row, spans, span_geoms, stree):
    g, _bt, nm, ht, _lv, _rs = row
    if not re.search(r'\b(anchor|anchorage|pylon)\b', nm or '', re.I): return None
    c = g.centroid; j = int(stree.nearest(shapely.Point(c.x, c.y)))
    if span_geoms[j].distance(shapely.Point(c.x, c.y)) > 140: return None
    k = spans[j]; p = span_geoms[j].interpolate(span_geoms[j].project(shapely.Point(c.x, c.y)))
    z0 = float(decks.bridge_ground(c.x, c.y)); deck = float(decks.deck_z(span_geoms[j], 'r', k, np.array([[p.x, p.y]]))[0])
    kind = 'pylon' if re.search(r'pylon', nm or '', re.I) else 'anchorage'
    return {'g': g, 'z0': z0, 'z1': massTop(nm, z0, deck, H.parse_num(ht)), 'mat': span_mat(decks.getOneRoad(k)[8]), 'kind': kind}
def load_bridge_masses(spans):
    span_geoms = [decks.getOneRoad(k)[0] for k in spans]
    if not span_geoms: return []
    stree = STRtree(span_geoms); out = []
    for row in getAllOsmBuildings():
        mass = loadOneMass(row, spans, span_geoms, stree)
        if mass: out.append(mass)
    return out
def loadOneArch(g, nm, seen):
    if not re.search(r'\barch\b', nm or '', re.I) or g is None or g.is_empty: return None
    key = (round(g.centroid.x), round(g.centroid.y))
    if key in seen: return None
    seen.add(key)
    coords = shapely.get_coordinates(g)[:, :2]
    poly = Polygon(coords) if len(coords) >= 4 else g.buffer(10)
    if not poly.is_valid: poly = poly.buffer(0)
    if poly.is_empty or poly.area < 40: return None
    return (poly, nm or '')
def load_bridge_arches():
    out, seen = [], set()
    for g, _st, nm in H.L.get('bridge_span', []):
        arch = loadOneArch(g, nm, seen)
        if arch: out.append(arch)
    return out
def hitsOneTower(x, n):
    if H.TOWER_TREE is None: return False
    for j in H.TOWER_TREE.query(shapely.Point(x, n).buffer(28), predicate='intersects'):
        tw = getOneTower(j)
        if math.hypot(x - tw['x'], n - tw['y']) < 28: return True
    return False
def hitsOneMass(g):
    if H.MASS_TREE is None: return False
    for j in H.MASS_TREE.query(g, predicate='intersects'):
        mass = H.BRIDGE_MASSES[j]
        if g.intersection(mass['g']).area > min(g.area, mass['g'].area) * 0.35: return True
    return False
def bridge_tower_building(g, h, x, n):
    return hitsOneTower(x, n) or hitsOneMass(g)

def span_side(g, s, side, off):
    p = g.interpolate(s); q0, q1 = g.interpolate(max(0, s - 4)), g.interpolate(min(g.length, s + 4))
    d = np.array([q1.x - q0.x, q1.y - q0.y]); d /= np.hypot(*d) + 1e-9
    o = np.array([-d[1], d[0]]) * side * off
    return np.array([p.x + o[0], p.y + o[1]])
def near_tower(pt):
    return any(math.hypot(pt[0] - tw['x'], pt[1] - tw['y']) < 48 for tw in getAllTowers())
def growOneChain(parts, coords, name, at_start):
    end = coords[0] if at_start else coords[-1]; best = None
    for j in decks.getAllRoads():
        r = decks.getOneRoad(j)
        if j in parts or not r[4] or r[1] > 1 or r[0].length < 20 or r[0].length > 900: continue
        if decks.road_name(j) != name or not name: continue
        if H.BR_STRUCT[j] and H.BR_STRUCT[j] not in SPAN_KINDS: continue
        cs = [tuple(map(float, c)) for c in r[0].coords]
        d0 = math.hypot(cs[0][0] - end[0], cs[0][1] - end[1]); d1 = math.hypot(cs[-1][0] - end[0], cs[-1][1] - end[1])
        d = min(d0, d1)
        if d < 4 and (best is None or d < best[0]): best = (d, j, cs, d0 <= d1)
    return best
def growChainEnd(parts, coords, name, at_start):
    seed = coords[0] if at_start else coords[-1]
    while near_tower(seed):
        hit = growOneChain(parts, coords, name, at_start)
        if not hit: break
        _, j, cs, start_near = hit
        if at_start: coords = (cs[::-1][:-1] if start_near else cs[:-1]) + coords
        else: coords = coords + (cs[1:] if start_near else cs[::-1][1:])
        parts.append(j)
    return coords
def attachOneAnchorage(coords, line, mass):
    if mass.get('kind') != 'anchorage': return coords, line
    c = mass['g'].centroid
    if line.distance(shapely.Point(c.x, c.y)) < 8: return coords, line
    d0 = math.hypot(coords[0][0] - c.x, coords[0][1] - c.y); d1 = math.hypot(coords[-1][0] - c.x, coords[-1][1] - c.y)
    if d0 < 90 and d0 <= d1: coords = [(float(c.x), float(c.y))] + coords
    elif d1 < 90: coords = coords + [(float(c.x), float(c.y))]
    return coords, shapely.LineString(coords)
def span_chain(k):
    if k in SPAN_CHAIN: return SPAN_CHAIN[k]
    name = decks.road_name(k)
    parts = [k]; coords = [tuple(map(float, c)) for c in decks.getOneRoad(k)[0].coords]
    coords = growChainEnd(parts, coords, name, True)
    coords = growChainEnd(parts, coords, name, False)
    line = shapely.LineString(coords)
    for m in getAllMasses(): coords, line = attachOneAnchorage(coords, line, m)
    SPAN_CHAIN[k] = (line, parts)
    return SPAN_CHAIN[k]
def chain_deck(parts, x, y):
    pt = shapely.Point(x, y); j = min(parts, key=lambda i: decks.getOneRoad(i)[0].distance(pt))
    gj = decks.getOneRoad(j)[0]; p = gj.interpolate(gj.project(pt))
    return float(decks.deck_z(gj, 'r', j, np.array([[p.x, p.y]]))[0])

def massStation(line, mass, max_d):
    c = mass['g'].centroid; pt = shapely.Point(c.x, c.y)
    if line.distance(pt) > max_d: return None
    return float(line.project(pt))
def span_cable_range(line, towers):
    s0, s1 = towers[0][0], towers[-1][0]; left, right = [], []
    for m in getManyMasses(lambda mass: mass.get('kind') == 'anchorage'):
        s = massStation(line, m, 90)
        if s is None: continue
        if s < s0 - 40: left.append(s)
        elif s > s1 + 40: right.append(s)
    lo = max(left) if left else 0.0; hi = min(right) if right else float(line.length)
    left_p, right_p = [], []
    for m in getManyMasses(lambda mass: mass.get('kind') == 'pylon'):
        s = massStation(line, m, 80)
        if s is None: continue
        if s0 - 520 < s < s0 - 180: left_p.append(s)
        elif s1 + 180 < s < s1 + 520: right_p.append(s)
    if left_p and right_p: lo, hi = max(left_p), min(right_p)
    left, right = s0 - lo, hi - s1
    if left > 40 and right > 40 and abs(left - right) > 24:
        side = min(left, right); lo, hi = s0 - side, s1 + side
    return lo, hi
def span_cable_nodes(line, towers, lo, hi):
    stations = [(float(s), tw) for s, tw in towers]
    for m in getManyMasses(lambda mass: mass.get('kind') == 'anchorage'):
        s = massStation(line, m, 90)
        if s is None or not (lo + 40 < s < hi - 40): continue
        if any(abs(s - t) < 55 for t, _tw in stations): continue
        stations.append((s, None))
    stations.sort(key=lambda x: x[0])
    return [(lo, None)] + stations + [(hi, None)]
def keepOnePylon(mass, k):
    if H.BR_STRUCT[k] not in ('suspension', 'simple-suspension'): return False
    line, _parts = span_chain(k); pt = shapely.Point(mass['g'].centroid.x, mass['g'].centroid.y)
    if line.distance(pt) > 90: return False
    towers = [(float(line.project(shapely.Point(tw['x'], tw['y']))), tw) for tw in getManyTowers(lambda tw: line.distance(shapely.Point(tw['x'], tw['y'])) <= 48)]
    towers.sort(key=lambda x: x[0])
    if len(towers) < 2: return False
    lo, hi = span_cable_range(line, towers)
    return lo - 40 <= float(line.project(pt)) <= hi + 40
def keep_bridge_mass(mass):
    if mass.get('kind') != 'pylon': return True
    return any(keepOnePylon(mass, k) for k in getAllSpans())
def matchOneTowerTop(tw, top):
    d = top - tw['top']
    if d <= 0: return
    tw['pieces'] = [(g, z0, z1 + d) for g, z0, z1 in tw['pieces']]; tw['top'] = top
def match_tower_tops(spans):
    for k in spans:
        near = getManyTowers(lambda tw: decks.getOneRoad(k)[0].distance(shapely.Point(tw['x'], tw['y'])) <= 48)
        if len(near) < 2: continue
        top = max(tw['top'] for tw in near)
        for tw in near: matchOneTowerTop(tw, top)
def getManySpanTowers(line):
    towers = []
    for tw in getAllTowers():
        pt = shapely.Point(tw['x'], tw['y'])
        if line.distance(pt) <= 48: towers.append((float(line.project(pt)), tw))
    towers.sort(key=lambda x: x[0])
    return towers
def levelOneSuspension(k):
    if H.BR_STRUCT[k] not in ('suspension', 'simple-suspension'): return
    line, parts = span_chain(k); towers = getManySpanTowers(line)
    if len(towers) < 2: return
    lo, hi = span_cable_range(line, towers)
    if hi - lo < 200: return
    mid = line.interpolate((towers[0][0] + towers[-1][0]) * 0.5); target = chain_deck(parts, mid.x, mid.y)
    name = decks.road_name(k)
    for i in decks.getAllRoads(): decks.levelOneSuspensionRoad(i, line, lo, hi, target, name)
def level_suspension_decks():
    for k in getAllSpans(): levelOneSuspension(k)
def raiseOnePylon(m):
    if m.get('kind') != 'pylon': return
    c = m['g'].centroid; found = []
    for k in getManySpans(lambda i: H.BR_STRUCT[i] in ('suspension', 'simple-suspension')):
        line, parts = span_chain(k)
        if line.distance(shapely.Point(c.x, c.y)) < 90: found.append(chain_deck(parts, c.x, c.y))
    if found: m['z1'] = max(found) + 12.0
def raise_bridge_pylons():
    for m in getAllMasses(): raiseOnePylon(m)

def emitOneTrussBay(st, upper, lower, i, mat, x0, n0):
    if not H.in_tile(upper[i][0], upper[i][1], x0, n0, 16) and not H.in_tile(upper[i + 1][0], upper[i + 1][1], x0, n0, 16): return
    H.beam(st, [upper[i], upper[i + 1]], 0.16, mat); H.beam(st, [lower[i], lower[i + 1]], 0.18, mat)
    H.beam(st, [upper[i], lower[i]], 0.09, mat)
    H.beam(st, [upper[i], lower[i + 1]] if i % 2 == 0 else [lower[i], upper[i + 1]], 0.08, mat)
def emitOneTrussSide(st, g, k, half, depth, mat, side, x0, n0):
    nstep = max(2, int(g.length / 14.0)); upper, lower = [], []
    for i in range(nstep + 1):
        s = g.length * i / nstep; xy = span_side(g, s, side, half)
        zd = float(decks.deck_z(g, 'r', k, np.array([[g.interpolate(s).x, g.interpolate(s).y]]))[0])
        upper.append([xy[0], xy[1], zd - 0.35]); lower.append([xy[0], xy[1], zd - depth])
    for i in range(nstep): emitOneTrussBay(st, upper, lower, i, mat, x0, n0)
def emit_truss(st, g, k, w, mat, bx, x0, n0):
    if H.BR_STRUCT[k] not in ('suspension', 'self-anchored_suspension', 'simple-suspension'): return
    for side in (-1.0, 1.0): emitOneTrussSide(st, g, k, w * 0.5 + 0.35, 7.4, mat, side, x0, n0)

def sas_end(g, k, s_tw, direction):
    s = s_tw; last = s_tw
    while True:
        nxt = s + direction * 16.0
        if nxt < 0 or nxt > g.length or abs(nxt - s_tw) > 900: break
        p = g.interpolate(nxt); zd = float(decks.deck_z(g, 'r', k, np.array([[p.x, p.y]]))[0]); zg = float(H.height(p.x, p.y))
        if zd - zg < 10 and not bool(H.wet_at(p.x, p.y)): break
        s = nxt; last = nxt
    return last
def emit_sas_cable(st, g, k, w, mat, bx, x0, n0, towers):
    s_tw, tw = towers[0]
    if any(decks.getOneRoad(j)[0].length > g.length and decks.getOneRoad(j)[0].distance(shapely.Point(tw['x'], tw['y'])) < 48 for j in getAllSpans() if j != k): return
    right, left = span_side(g, s_tw, 1.0, 1.0), span_side(g, s_tw, -1.0, 1.0)
    side = 1.0 if math.hypot(right[0] - tw['x'], right[1] - tw['y']) <= math.hypot(left[0] - tw['x'], left[1] - tw['y']) else -1.0
    off = max(4.0, g.distance(shapely.Point(tw['x'], tw['y'])))
    nodes = [sas_end(g, k, s_tw, -1.0), s_tw, sas_end(g, k, s_tw, 1.0)]
    for s0, s1 in zip(nodes, nodes[1:]):
        if s1 - s0 < 40: continue
        aa, bb = span_side(g, s0, side, off), span_side(g, s1, side, off)
        pa, pb = g.interpolate(s0), g.interpolate(s1)
        za = float(decks.deck_z(g, 'r', k, np.array([[pa.x, pa.y]]))[0]) + 1.2
        zb = float(decks.deck_z(g, 'r', k, np.array([[pb.x, pb.y]]))[0]) + 1.2
        if abs(s0 - s_tw) < 1: za = tw['top'] - 1.5
        if abs(s1 - s_tw) < 1: zb = tw['top'] - 1.5
        pm = g.interpolate((s0 + s1) * 0.5); zd = float(decks.deck_z(g, 'r', k, np.array([[pm.x, pm.y]]))[0])
        pts = H.parabola(aa, bb, za, zb, H.cable_zmid(za, zb, zd, False), max(8, int((s1 - s0) / 28)))
        if bx.buffer(20).intersects(shapely.LineString(pts[:, :2])): H.beam(st, pts, 0.32, mat)
        for s in np.arange(s0 + 16, s1 - 8, 18):
            cable = span_side(g, float(s), side, off)
            if not H.in_tile(cable[0], cable[1], x0, n0, 24): continue
            pj = g.interpolate(float(s)); zdj = float(decks.deck_z(g, 'r', k, np.array([[pj.x, pj.y]]))[0])
            H.beam(st, [[cable[0], cable[1], H.cable_z(pts, cable)], [pj.x, pj.y, zdj + 0.4]], 0.055, mat)

def archDeck(poly):
    for k in H.rd_tree.query(poly.buffer(24), predicate='intersects'):
        if decks.getOneRoad(k)[4] and decks.getOneRoad(k)[1] <= 1: return k
    return None
def emitOneArchRib(st, poly, deck, mat, bx, c, axis, across, half_l, half_w, side):
    pts_n = max(10, int(half_l / 6)); rib, posts = [], []
    for i in range(pts_n + 1):
        t = i / pts_n; along = (t - 0.5) * 2 * half_l
        xy = c + axis * along + across * side * half_w
        if deck is None: zd = float(H.height(xy[0], xy[1])) + 28
        else:
            p = decks.getOneRoad(deck)[0].interpolate(decks.getOneRoad(deck)[0].project(shapely.Point(xy[0], xy[1])))
            zd = float(decks.deck_z(decks.getOneRoad(deck)[0], 'r', deck, np.array([[p.x, p.y]]))[0])
        rise = 34.0 * math.sin(math.pi * t)
        rib.append([xy[0], xy[1], zd - 1.4 - (34.0 - rise)])
        if 0 < i < pts_n and i % 2 == 0: posts.append((xy, zd, rib[-1][2]))
    if bx.buffer(16).intersects(shapely.LineString([(p[0], p[1]) for p in rib])): H.beam(st, rib, 0.55, mat)
    for xy, zd, zr in posts: H.beam(st, [[xy[0], xy[1], zr], [xy[0], xy[1], zd - 0.6]], 0.16, mat)
def emitOneArch(st, poly, nm, bx):
    if not poly.intersects(bx.buffer(8)): return
    rect = poly.minimum_rotated_rectangle
    rc = list(rect.exterior.coords); e0 = np.array(rc[1]) - np.array(rc[0]); e1 = np.array(rc[2]) - np.array(rc[1])
    axis = e0 if np.hypot(*e0) >= np.hypot(*e1) else e1; axis = axis / (np.hypot(*axis) + 1e-9)
    across = np.array([-axis[1], axis[0]]); c = np.array([poly.centroid.x, poly.centroid.y])
    half_l = max(np.hypot(*e0), np.hypot(*e1)) * 0.5; half_w = min(np.hypot(*e0), np.hypot(*e1)) * 0.42
    deck = archDeck(poly); mat = span_mat(decks.getOneRoad(deck)[8] if deck is not None else nm)
    for side in (-1.0, 1.0): emitOneArchRib(st, poly, deck, mat, bx, c, axis, across, half_l, half_w, side)
def emit_arches(st, bx):
    for poly, nm in getattr(H, 'BRIDGE_ARCHES', []) or []: emitOneArch(st, poly, nm, bx)

def emitOneTower(st, tw, bx):
    if not bx.buffer(30).intersects(shapely.Point(tw['x'], tw['y'])): return
    for g, z0, z1 in tw['pieces']:
        if g.intersects(bx.buffer(4)): H.extrude_mesh(st, shapely.intersection(g, bx.buffer(8)), z0, z1, tw['mat'])
def emitOneMass(st, mass, bx):
    if mass['g'].intersects(bx.buffer(4)) and keep_bridge_mass(mass):
        H.extrude_mesh(st, shapely.intersection(mass['g'], bx.buffer(8)), mass['z0'], mass['z1'], mass['mat'])
def emitOneHanger(st, line, parts, pts, s, side, off, x0, n0, mat):
    sp = span_side(line, float(s), side, off)
    if not H.in_tile(sp[0], sp[1], x0, n0, 8): return
    zd = chain_deck(parts, sp[0], sp[1])
    H.beam(st, [[sp[0], sp[1], zd + 0.4], [sp[0], sp[1], H.cable_z(pts, sp)]], 0.055, mat)
def emitOneCableSpan(st, line, parts, nodes, side, off, mat, bx, x0, n0):
    for (s0, a), (s1, b) in zip(nodes, nodes[1:]):
        if s1 - s0 < 40: continue
        pa, pb = line.interpolate(s0), line.interpolate(s1)
        aa, bb = span_side(line, s0, side, off), span_side(line, s1, side, off)
        za = a['top'] - 1.5 if a else chain_deck(parts, pa.x, pa.y) + 1.2
        zb = b['top'] - 1.5 if b else chain_deck(parts, pb.x, pb.y) + 1.2
        pm = line.interpolate((s0 + s1) * 0.5); zd = chain_deck(parts, pm.x, pm.y)
        pts = H.parabola(aa, bb, za, zb, H.cable_zmid(za, zb, zd, bool(a and b)), max(8, int((s1 - s0) / 28)))
        if bx.buffer(20).intersects(shapely.LineString(pts[:, :2])): H.beam(st, pts, 0.28, mat)
        if a or b:
            for s in np.arange(s0 + 16, s1 - 8, 18): emitOneHanger(st, line, parts, pts, s, side, off, x0, n0, mat)
def emitOneStay(st, g, k, tw, s, side, off, mat, bx):
    top = np.array([tw['x'], tw['y'], tw['top'] - 2])
    for ds in range(-220, 221, 28):
        ss = min(g.length, max(0, s + ds))
        if abs(ss - s) < 20: continue
        q = g.interpolate(ss); sp = span_side(g, ss, side, off)
        zd = float(decks.deck_z(g, 'r', k, np.array([[q.x, q.y]]))[0])
        if bx.buffer(12).intersects(shapely.LineString([(top[0], top[1]), (sp[0], sp[1])])):
            H.beam(st, [top, [sp[0], sp[1], zd + 0.6]], 0.08, mat)
def emitOneSpan(st, k, bx, x0, n0):
    g = decks.getOneRoad(k)[0]; w = decks.getOneRoad(k)[3]; mat = span_mat(decks.getOneRoad(k)[8])
    line, parts = span_chain(k)
    if not line.intersects(bx.buffer(40)): return
    for j in parts: emit_truss(st, decks.getOneRoad(j)[0], j, decks.getOneRoad(j)[3], mat, bx, x0, n0)
    towers = getManySpanTowers(line)
    if H.BR_STRUCT[k] == 'self-anchored_suspension' and len(towers) == 1:
        emit_sas_cable(st, g, k, w, mat, bx, x0, n0, towers); return
    if len(towers) < 2: return
    lo, hi = span_cable_range(line, towers)
    off = max(w * 0.5 + 4.2, 11.0)
    nodes = span_cable_nodes(line, towers, lo, hi)
    for side in (-1.0, 1.0):
        emitOneCableSpan(st, line, parts, nodes, side, off, mat, bx, x0, n0)
        if H.BR_STRUCT[k] == 'cable-stayed':
            for s, tw in towers: emitOneStay(st, g, k, tw, s, side, off, mat, bx)
def emit_bridge_detail(st, bx, x0, n0):
    for tw in getAllTowers(): emitOneTower(st, tw, bx)
    for mass in getAllMasses(): emitOneMass(st, mass, bx)
    emit_arches(st, bx)
    for k in getAllSpans(): emitOneSpan(st, k, bx, x0, n0)
