"""Download USGS 3DEP ground elevation rasters for the city bounds via Planetary Computer."""
import json, os, sys, time, requests, concurrent.futures as cf

OUT = sys.argv[1]
CITY = json.load(open(os.path.join(os.path.dirname(__file__), '..', 'city.json'), encoding='utf8'))
B = CITY['bounds']
BB = [B['west'], B['south'], B['east'], B['north']]
COL = '3dep-lidar-dtm-native'

def search():
    r = requests.post('https://planetarycomputer.microsoft.com/api/stac/v1/search', json=dict(collections=[COL], bbox=BB, limit=500), timeout=60)
    r.raise_for_status()
    return r.json()['features']

tok = requests.get(f'https://planetarycomputer.microsoft.com/api/sas/v1/token/{COL}', timeout=60).json()['token']
fs = search()
print(COL, len(fs), flush=True)
os.makedirs(OUT, exist_ok=True)

def run(f):
    p = f"{OUT}/{f['id']}.tif"
    if os.path.exists(p) and os.path.getsize(p) > 1000: return
    u = f['assets']['data']['href'] + '?' + tok
    for k in range(4):
        try:
            r = requests.get(u, timeout=300)
            if r.status_code == 200:
                open(p + '.part', 'wb').write(r.content); os.replace(p + '.part', p); return
            print(f['id'], r.status_code, flush=True)
        except requests.RequestException as e:
            print(e, flush=True)
        time.sleep(3)
    raise SystemExit('could not fetch ' + f['id'])

with cf.ThreadPoolExecutor(2) as ex:
    list(ex.map(run, fs))
print('3DEP DTM tiles', len([n for n in os.listdir(OUT) if n.endswith('.tif')]), flush=True)
