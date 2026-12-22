"""The city to come: the Planning Department's 3D models of buildings that are approved or rising, as one small mesh.
  future.py <G> <OUT>     downloads the scene layer into <G>/future (once), writes <OUT>/future/meta.json and mesh.bin.gz
The layer is the sibling of the one the city itself is baked from (same format, same fields), and is updated about twice
a year. Each model is joined to its Article 80 project, where <G>/records/a80_projects.json has it, for the card.

mesh.bin: "LBF2", vertex count, index count (uint32 each), then positions (float32 x east, y up, z south, in metres from
the city's centre), indices (uint32), and one float32 per vertex: 0 approved, 1 under construction. It is a float, though a
byte would hold it, because the page hands it to the GPU as it is, and a lone byte per vertex is a layout some graphics
layers convert again on every frame."""
import gzip, hashlib, json, os, re, struct, sys, time, requests, DracoPy
import numpy as np
from geo import fwd, M_LAT, M_LON

G, OUT = sys.argv[1], sys.argv[2]; SRC = f'{G}/future'; os.makedirs(SRC, exist_ok=True); os.makedirs(f'{OUT}/future', exist_ok=True)
S = 'https://tiles.arcgis.com/tiles/sFnw0xNflSi8J0uh/arcgis/rest/services/Bos3d_DevProjects_MP_20160319/SceneServer/layers/0'
H = requests.Session(); H.headers['User-Agent'] = 'open-data-client/1.0'
FIELDS = {1: 'name', 2: 'status', 6: 'project', 7: 'link', 43: 'type'}
def get(url, name):
    p = f'{SRC}/{name}'
    if not os.path.exists(p):
        for k in range(5):
            r = H.get(url, timeout=60)
            if r.status_code in (200, 404): break
            time.sleep(1 + 2 * k)
        open(p, 'wb').write(r.content if r.status_code == 200 else b'')
    return open(p, 'rb').read()
def strs(b):
    if len(b) < 8: return []
    c, _ = struct.unpack_from('<II', b); ls = struct.unpack_from(f'<{c}I', b, 8); o = 8 + 4 * c; out = []
    for l in ls: out.append(b[o:o + l].rstrip(b'\0').decode('utf8', 'replace').strip()); o += l
    return out
dbl = lambda b, key, d: struct.unpack_from('<d', b, b.find(key) + len(key) + 1)[0] if b.find(key) >= 0 else d

nodes, i = [], 0
while True:
    c = get(f'{S}/nodepages/{i}', f'page{i}.json')
    page = json.loads(c).get('nodes') if c else None
    if not page: break
    nodes += page; i += 1
    if len(page) < 64: break
leaves = [n for n in nodes if n.get('mesh') and not n.get('children')]

PRJ = {}
try: PRJ = {str(r['project_id']): r for r in json.load(open(f'{G}/records/a80_projects.json'))}
except OSError: print('no project list (run fetch_records.py first): models keep only their own names')
num = lambda v: (lambda s: float(s) if re.fullmatch(r'-?\d+(\.\d+)?', s) else None)(str(v or '').replace(',', '').strip())

P, I, ST, models, seen, nv = [], [], [], [], set(), 0
for n in leaves:
    g, a = n['mesh']['geometry']['resource'], n['mesh']['attribute']['resource']
    raw = get(f'{S}/nodes/{g}/geometries/1', f'{g}.drc'); m = DracoPy.decode(raw)
    A = {v: strs(get(f'{S}/nodes/{a}/attributes/f_{k}/0', f'{a}.f{k}')) for k, v in FIELDS.items()}
    sx, sy = dbl(raw[:400], b'i3s-scale_x', 1 / M_LON), dbl(raw[:400], b'i3s-scale_y', 1 / M_LAT); c = n['obb']['center']; Q = np.asarray(m.points, 'f8')
    x, nn = fwd(Q[:, 0] * sx + c[0], Q[:, 1] * sy + c[1]); Q = np.column_stack([x, nn, Q[:, 2] + c[2]])
    fi = np.asarray([t for t in m.attributes if t['num_components'] == 1][0]['data']).reshape(-1); F = np.asarray(m.faces); ff = fi[F[:, 0]]
    order = np.argsort(ff, kind='stable'); F, ff = F[order], ff[order]
    for k in range(len(A['name'])):
        if (A['type'][k] if k < len(A['type']) else '') == 'Wall': continue
        s, e = np.searchsorted(ff, [k, k + 1])
        if e <= s: continue
        f = F[s:e]; u, inv = np.unique(np.round(Q[f.ravel()] * 16).astype('i8'), axis=0, return_inverse=True); f2 = inv.reshape(-1, 3)
        f2 = f2[(f2[:, 0] != f2[:, 1]) & (f2[:, 1] != f2[:, 2]) & (f2[:, 0] != f2[:, 2])]
        if len(f2) < 2: continue
        v = u / 16.0; lo, hi = v.min(0), v.max(0); key = (round((lo[0] + hi[0]) / 2, 1), round((lo[1] + hi[1]) / 2, 1), round(hi[2], 1), len(f2))
        if key in seen or hi[2] - lo[2] < 2: continue                     # the same model in two nodes; slabs that are not buildings
        seen.add(key); status = A['status'][k] if k < len(A['status']) else ''; rising = 'construction' in status.lower()
        pid = re.sub(r'\D', '', A['project'][k]) if k < len(A['project']) else ''; p = PRJ.get(pid, {}); link = str(p.get('website_url') or (A['link'][k] if k < len(A['link']) else '') or '').replace('http://', 'https://')
        ap = str(p.get('last_board_approved_date') or '')[:4]
        models.append({'n': (p.get('project__project_name') or A['name'][k] or 'Approved building').strip(), 's': 1 if rising else 0,
                       'b': [round(float(t), 1) for t in (lo[0], -hi[1], hi[0], -lo[1], lo[2], hi[2])], 'i': [sum(len(t) for t in I), int(f2.size)],
                       'p': [(p.get('project__project_name') or A['name'][k] or '').strip(), status or (p.get('project_status') or ''), link if link.startswith('https://') else None,
                             int(num(p.get('total_residential_units')) or 0) or None, int(num(p.get('gross_square_footage')) or 0) or None, int(ap) if ap.isdigit() else None]})
        P.append(np.column_stack([v[:, 0], v[:, 2], -v[:, 1]]).astype('<f4')); I.append((f2.ravel() + nv).astype('<u4')); ST.append(np.full(len(v), 1 if rising else 0, '<f4')); nv += len(v)

P, I, ST = np.concatenate(P), np.concatenate(I), np.concatenate(ST)
body = gzip.compress(struct.pack('<4sII', b'LBF2', len(P), len(I)) + P.tobytes() + I.tobytes() + ST.tobytes(), 9, mtime=0); open(f'{OUT}/future/mesh.bin.gz', 'wb').write(body)
meta = {'v': hashlib.sha256(body).hexdigest()[:10], 'built': time.strftime('%Y-%m-%d'), 'credit': 'City of Boston Planning Department, 3D models of development projects', 'models': models}
json.dump(meta, open(f'{OUT}/future/meta.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(models), 'models,', sum(m['s'] for m in models), 'under construction,', sum(1 for m in models if m['p'][2]), 'with a project page |', len(P), 'vertices,', len(I) // 3, 'triangles |', len(body) >> 10, 'kB | version', meta['v'])
