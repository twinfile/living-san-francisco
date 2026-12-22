"""Download what a building's record is made from, into <G>/records. Each file is fetched once; delete one to refresh it.
  fetch_records.py <G>/records
Everything here is published as open data by the City of Boston or the Commonwealth. records.py says which columns of the
assessor's file it uses and which it leaves out."""
import json, os, sys, time, requests
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
S = requests.Session(); S.headers['User-Agent'] = 'open-data-client/1.0'
BOX = '-71.27,42.23,-70.87,42.48'

def get(url, name):
    p = f'{OUT}/{name}'
    if os.path.exists(p) and os.path.getsize(p): return
    r = S.get(url, timeout=600); r.raise_for_status(); open(p + '.part', 'wb').write(r.content); os.replace(p + '.part', p); print(name, len(r.content) >> 10, 'kB', flush=True)

def layer(url, name, fields, geom=False, box=False, page=2000):
    """Every row of an ArcGIS layer, a page at a time. With geom, rings come back as [[lon, lat], ...]."""
    p = f'{OUT}/{name}'
    if os.path.exists(p) and os.path.getsize(p): return
    rows, off = [], 0; order = S.get(url, params=dict(f='json'), timeout=60).json().get('objectIdField') or 'objectid'
    while True:
        q = dict(where='1=1', outFields=fields, f='json', resultOffset=off, resultRecordCount=page, orderByFields=order, returnGeometry='true' if geom else 'false')
        if geom: q.update(outSR=4326, geometryPrecision=6)
        if box: q.update(geometry=BOX, geometryType='esriGeometryEnvelope', inSR=4326, spatialRel='esriSpatialRelIntersects')
        for attempt in range(4):
            try:
                j = S.get(url + '/query', params=q, timeout=120).json()
                if 'features' in j: break
            except Exception as e: j = {'error': str(e)}
            time.sleep(3 * (attempt + 1))
        else: raise SystemExit(f'{name}: {j}')
        for f in j['features']:
            a = {k.lower(): v for k, v in f['attributes'].items()}; g = f.get('geometry')
            if g: a['g'] = g.get('rings') or [g.get('x'), g.get('y')]
            rows.append(a)
        off += len(j['features'])
        if not j['features'] or not j.get('exceededTransferLimit'): break
        if off % 20000 == 0: print(name, off, flush=True)
        time.sleep(0.3)
    json.dump(rows, open(p + '.part', 'w'), separators=(',', ':')); os.replace(p + '.part', p); print(name, len(rows), 'rows', flush=True)

GP, PL, MG = 'https://gisportal.boston.gov/arcgis/rest/services', 'https://gis.bostonplans.org/hosting/rest/services', 'https://services1.arcgis.com/hGdibHYSPO59RG1h/arcgis/rest/services'
get('https://data.boston.gov/dataset/e02c44d2-3c64-459c-8fe2-e1ce5f38a035/resource/ee73430d-96c0-423e-ad21-c4cfb54c8961/download/fy2026-property-assessment-data_rev.csv', 'assess26.csv')
get('https://data.boston.gov/dataset/b09a8b71-274b-4365-9ce6-49b8b44602ef/resource/c6edf41e-eb53-45a4-9c52-837b865bf19f/download/2026-berdo-data-disclosure-9.30.26.xlsx', 'berdo.xlsx')
layer(f'{GP}/Parcels/Parcels26/MapServer/0', 'parcels.json', 'map_par_id', geom=True)
layer(f'{GP}/EnvironmentEnergy/OpenData/MapServer/3', 'landmark_parcels.json', 'map_par_id,common_name,status')
layer(f'{GP}/ISD/landmarks_historic_districts_viewing/MapServer/0', 'landmarks.json', '*')
layer(f'{PL}/Hosted/Article_80_Project_Parcels/FeatureServer/0', 'a80_parcels.json', '*')
layer(f'{PL}/Hosted/A80_project_points_display/FeatureServer/0', 'a80_projects.json', '*')
layer(f'{MG}/MHC_Inventory_GDB/FeatureServer/0', 'mhc.json', 'MHCN,TYPE,DEMOLISHED,DESIGNATIO,HISTORIC_N,COMMON_NAM,CONSTRUCTI,ARCHITECTU,MAKER,USE_TYPE,TOWN_NAME', geom=True, box=True)
