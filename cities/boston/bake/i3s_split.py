"""Decode the Boston I3S leaves into per-tile lists of welded buildings in local metres (x, n, z)."""
import sys, json, struct, numpy as np, DracoPy, pickle, collections
from multiprocessing import Pool
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import *
SRC, OUT = sys.argv[1], sys.argv[2]
def strs(p):
    b = open(p, 'rb').read(); c, _ = struct.unpack_from('<II', b); ls = struct.unpack_from(f'<{c}I', b, 8); o = 8 + 4 * c; out = []
    for l in ls: out.append(b[o:o + l].rstrip(b'\0').decode('utf8', 'replace')); o += l
    return out
def dbl(b, key, d):
    i = b.find(key); return struct.unpack_from('<d', b, i + len(key) + 1)[0] if i >= 0 else d
def leaf(n):
    g = n['mesh']['geometry']['resource']; a = n['mesh']['attribute']['resource']
    raw = open(f'{SRC}/{g}.drc', 'rb').read(); m = DracoPy.decode(raw)
    sx, sy = dbl(raw[:400], b'i3s-scale_x', 1 / M_LON), dbl(raw[:400], b'i3s-scale_y', 1 / M_LAT)
    c = n['obb']['center']; P = np.asarray(m.points, 'f8')
    x, nn = fwd(P[:, 0] * sx + c[0], P[:, 1] * sy + c[1]); z = P[:, 2] + c[2]
    Q = np.column_stack([x, nn, z])
    fi = np.asarray([t for t in m.attributes if t['num_components'] == 1][0]['data']).reshape(-1)
    F = np.asarray(m.faces); ff = fi[F[:, 0]]
    ty, nm = strs(f'{SRC}/{a}.f43'), strs(f'{SRC}/{a}.f1')
    order = np.argsort(ff, kind='stable'); F = F[order]; ff = ff[order]
    out = []
    for k in range(len(ty)):
        if ty[k] == 'Wall': continue
        s, e = np.searchsorted(ff, [k, k + 1])
        if e <= s: continue
        f = F[s:e]; key = np.round(Q[f.ravel()] * 16).astype('i8')
        u, inv_ = np.unique(key, axis=0, return_inverse=True); f2 = inv_.reshape(-1, 3)
        ok = (f2[:, 0] != f2[:, 1]) & (f2[:, 1] != f2[:, 2]) & (f2[:, 0] != f2[:, 2]); f2 = f2[ok]
        if len(f2) < 2: continue
        # drop exact duplicate faces (several models are stacked twice)
        srt = np.sort(f2, axis=1); _, ui = np.unique(srt, axis=0, return_index=True); f2 = f2[np.sort(ui)]
        v = u / 16.0
        # drop downward-facing bottom faces
        z0 = v[:, 2].min(); tri = v[f2]; nz = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        flat = np.abs(nz[:, 2]) > 0.98 * (np.linalg.norm(nz, axis=1) + 1e-9)
        bot = flat & (tri[:, :, 2].max(1) < z0 + 0.4) & (v[:, 2].max() - z0 > 2.0)
        f2 = f2[~bot]
        out.append((nm[k], ty[k], v.astype('f4') if False else v, f2.astype('i4')))
    return out
if __name__ == '__main__':
    nodes = [n for n in json.load(open(f'{SRC}/nodes.json')) if n.get('mesh') and not n.get('children')]
    T = collections.defaultdict(list); n = 0; tris = 0; seen = set()
    with Pool(16) as p:
        for L in p.imap_unordered(leaf, nodes, chunksize=4):
            for b in L:
                v = b[2]; c = (v.min(0) + v.max(0)) / 2; key = (round(c[0], 1), round(c[1], 1), round(v[:, 2].max(), 1), len(b[3]))
                if key in seen: continue
                seen.add(key); n += 1; tris += len(b[3])
                T[(int(c[0] // TILE), int(c[1] // TILE))].append(b)
    print(n, 'models', tris, 'tris', len(T), 'tiles', max((len(v), k) for k, v in T.items()))
    pickle.dump(dict(T), open(OUT, 'wb'), protocol=5)
