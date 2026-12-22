"""Maps and air photographs of the city in earlier years, as a list the engine can lay on the ground.
  pastmaps.py <G> <OUT>     reads the Leventhal Map Center's Atlascope index, writes <OUT>/past/maps.json
Nothing is copied but the list: each map stays where its maker serves it, and the server relays its tiles on request
(server/src/main.ts, /city/past/...). The atlases, 1798 to 1938, were georeferenced by the Leventhal Map & Education Center
at the Boston Public Library; the air photographs, 1990s to 2025, are MassGIS's."""
import hashlib, json, os, re, sys, time, requests
from geo import S as SOUTH, W as WEST, N as NORTH, E as EAST

G, OUT = sys.argv[1], sys.argv[2]; SRC = f'{G}/past'; os.makedirs(SRC, exist_ok=True); os.makedirs(f'{OUT}/past', exist_ok=True)
H = requests.Session(); H.headers['User-Agent'] = 'open-data-client/1.0'
def get(url, name):
    p = f'{SRC}/{name}'
    if not (os.path.exists(p) and os.path.getsize(p)):
        r = H.get(url, timeout=60); r.raise_for_status(); open(p, 'wb').write(r.content); time.sleep(0.15)
    return json.load(open(p))
plain = lambda s: re.sub(r'\s+', ' ', re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', str(s or '')).replace('_', '')).strip()

maps = []
for g in get('https://s3.us-east-2.wasabisys.com/urbanatlases/extents/boston-volume-extents.topojson', 'index.topojson')['objects']['boston-volume-extents']['geometries']:
    p = g['properties']; src = p['source']; year = int(re.search(r'\d{4}', str(p['year'])).group())
    # the index also lists a present-day street map from a commercial service: only the two archives are wanted
    if not src['url'].startswith(('https://s3.us-east-2.wasabisys.com/urbanatlases/', 'https://tiles.arcgis.com/tiles/hGdibHYSPO59RG1h/')): continue
    if src['type'] == 'tilejson':
        id = src['url'].rstrip('/').split('/')[-2]; t = get(src['url'], id + '.json'); url = t['tiles'][0]; b = t.get('bounds') or []; b = [float(v) for v in (b.split(',') if isinstance(b, str) else b)]; z = [int(t.get('minzoom', 13)), int(t.get('maxzoom', 20))]
        if len(b) != 4: print('no bounds, left out:', id); continue
        credit = 'Leventhal Map & Education Center at the Boston Public Library'
    else:
        id = p['identifier']; url = src['url']; b = [WEST, SOUTH, EAST, NORTH]; z = [10, 19]; credit = 'MassGIS'
    if not re.fullmatch(r'[a-z0-9-]{3,40}', id) or not url.startswith('https://') or b[2] < WEST or b[0] > EAST or b[3] < SOUTH or b[1] > NORTH: continue
    maps.append(dict(id=id, year=year, name=plain(p.get('bibliographicEntry')) or id, credit=credit, url=url, b=[round(v, 5) for v in b], z=z, photo=src['type'] != 'tilejson'))
maps.sort(key=lambda m: (m['year'], m['id']))
v = hashlib.sha256(json.dumps(maps, sort_keys=True).encode()).hexdigest()[:10]
json.dump({'v': v, 'maps': maps}, open(f'{OUT}/past/maps.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(maps), 'maps,', maps[0]['year'], 'to', maps[-1]['year'], '|', sum(m['photo'] for m in maps), 'air photograph sets |', os.path.getsize(f'{OUT}/past/maps.json') >> 10, 'kB | version', v)
