"""Download every leaf node of Boston's official citywide 3D scene layer (PDDL)."""
import json, os, sys, time, gzip
import requests, concurrent.futures as cf
OUT = sys.argv[1]
S = 'https://tiles.arcgis.com/tiles/sFnw0xNflSi8J0uh/arcgis/rest/services/Bos3d_Existing_MP/SceneServer/layers/0'
s = requests.Session()
def get(u):
    for k in range(5):
        try:
            r = s.get(u, timeout=60)
            if r.status_code == 200: return r.content
            if r.status_code == 404: return None
        except requests.RequestException: pass
        time.sleep(1 + 2 * k)
    raise SystemExit('failed ' + u)
nodes = []
i = 0
while True:
    c = get(f'{S}/nodepages/{i}')
    if not c: break
    try: page = json.loads(c).get('nodes')
    except Exception: break
    if not page: break
    nodes += page; i += 1
    if len(page) < 64: break
json.dump(nodes, open(f'{OUT}/nodes.json', 'w'))
leaf = [n for n in nodes if n.get('mesh') and not n.get('children')]
print(len(nodes), 'nodes', len(leaf), 'leaves', sum(n['mesh']['geometry']['vertexCount'] for n in leaf), 'verts', flush=True)
jobs = []
for n in leaf:
    m = n['mesh']; g = m['geometry']['resource']; a = m['attribute']['resource']
    jobs.append((f'{S}/nodes/{g}/geometries/1', f'{OUT}/{g}.drc'))
    for k in (0, 1, 22, 24, 43, 44, 49, 42):  # OBJECTID Name Gnd Height StructType StructUse LegClass Struct_ID
        jobs.append((f'{S}/nodes/{a}/attributes/f_{k}/0', f'{OUT}/{a}.f{k}'))
def run(j):
    u, p = j
    if os.path.exists(p): return
    c = get(u)
    if c is not None: open(p, 'wb').write(c)
with cf.ThreadPoolExecutor(12) as ex: list(ex.map(run, jobs))
print('done', len(jobs))
