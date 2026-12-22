"""Download USGS 3DEP height-above-ground (2 m) and ground DEM rasters via Planetary Computer."""
import json, os, sys, time, requests, concurrent.futures as cf
OUT = sys.argv[1]
BB = [-71.34, 42.15, -70.74, 42.58]
def search(col):
    r = requests.post('https://planetarycomputer.microsoft.com/api/stac/v1/search', json=dict(collections=[col], bbox=BB, limit=500), timeout=60); r.raise_for_status()
    return r.json()['features']
for col in ('3dep-lidar-hag', '3dep-lidar-dtm-native'):
    tok = requests.get(f'https://planetarycomputer.microsoft.com/api/sas/v1/token/{col}', timeout=60).json()['token']
    fs = [f for f in search(col) if 'Sndy_CMPG_2013' in f['id'] or 'A2_2015' in f['id']]
    print(col, len(fs), flush=True)
    def run(f):
        p = f"{OUT}/{f['id']}.tif"
        if os.path.exists(p): return
        u = f['assets']['data']['href'] + '?' + tok
        for k in range(4):
            try:
                r = requests.get(u, timeout=300)
                if r.status_code == 200:
                    open(p, 'wb').write(r.content); return
                print(f['id'], r.status_code, flush=True)
            except requests.RequestException as e: print(e)
            time.sleep(3)
    with cf.ThreadPoolExecutor(6) as ex: list(ex.map(run, fs))
