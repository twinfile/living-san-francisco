"""Lines that have a place in the city but are not buildings or feeds, baked as switchable layers beside the tiles.
  overlays.py <G> <OUT>     downloads into <G>/overlays (once each), writes <OUT>/o/meta.json and <OUT>/o/<id>.json.gz
The engine draws whatever is listed (web/src/live/overlays.ts). All of these are published openly by their makers:
  shore     the high-water line before the land was filled          MassGIS, Office of Coastal Zone Management
  flood9, flood21, flood36   a 1% yearly flood after 9, 21 and 36 inches of sea level rise   City of Boston, Climate Ready Boston
  grid      transmission lines and substations                      HIFLD; NOAA via Massachusetts EEA
  tunnels   road tunnels                                            OpenStreetMap, already in the bake's street extract
  pilings   lots whose buildings stand on wood pilings              Boston Groundwater Trust"""
import gzip, hashlib, json, os, pickle, sys, time, requests
import numpy as np, shapely
from geo import fwd, X0, N0, X1, N1

G, OUT = sys.argv[1], sys.argv[2]; SRC = f'{G}/overlays'; os.makedirs(SRC, exist_ok=True); os.makedirs(f'{OUT}/o', exist_ok=True)
S = requests.Session(); S.headers['User-Agent'] = 'open-data-client/1.0'
BOX = '-71.27,42.23,-70.87,42.48'; AREA = shapely.box(X0, N0, X1, N1)
log = lambda *a: print(time.strftime('%H:%M:%S'), *a, flush=True)

def layer(url, name, fields='', where='1=1', offset=None, page=1000):
    """Every feature of an ArcGIS layer inside the city's box, cached. Shapes come back in degrees."""
    p = f'{SRC}/{name}.json'
    if os.path.exists(p) and os.path.getsize(p): return json.load(open(p))
    oid = S.get(url, params=dict(f='json'), timeout=60).json().get('objectIdField') or 'OBJECTID'; rows, off = [], 0
    while True:
        q = dict(where=where, outFields=fields or oid, f='json', resultOffset=off, resultRecordCount=page, orderByFields=oid, outSR=4326, geometryPrecision=6, geometry=BOX, geometryType='esriGeometryEnvelope', inSR=4326, spatialRel='esriSpatialRelIntersects')
        if offset: q['maxAllowableOffset'] = offset                      # the service thins the shape for us: these are huge at full detail
        for attempt in range(4):
            try:
                j = S.get(url + '/query', params=q, timeout=180).json()
                if 'features' in j: break
            except Exception as e: j = {'error': str(e)}
            time.sleep(3 * (attempt + 1))
        else: raise SystemExit(f'{name}: {str(j)[:300]}')
        for f in j['features']:
            g = f.get('geometry') or {}; rows.append({'a': f.get('attributes', {}), 'g': g.get('paths') or g.get('rings') or ([[g['x'], g['y']]] if 'x' in g else [])})
        off += len(j['features'])
        if not j['features'] or not j.get('exceededTransferLimit'): break
        time.sleep(0.3)
    json.dump(rows, open(p + '.part', 'w'), separators=(',', ':')); os.replace(p + '.part', p); log(name, len(rows), 'features,', os.path.getsize(p) >> 10, 'kB'); return rows

def lines(rows, tol=1.5, closed=False):
    """Paths or rings in degrees -> thinned runs of [x, n, x, n, ...] in metres, keeping what touches the city."""
    out = []
    for r in rows:
        for part in r['g']:
            if len(part) < 2 or not isinstance(part[0], list): continue
            a = np.array(part, 'f8'); g = shapely.linestrings(np.column_stack(fwd(a[:, 0], a[:, 1])))
            if not g.intersects(AREA): continue
            g = g.simplify(tol)
            if g.length >= 8: out.append([round(float(v), 1) for v in np.asarray(g.coords).ravel()])
    return out
def points(rows):
    out = []
    for r in rows:
        for part in r['g']:
            if len(part) == 2 and not isinstance(part[0], list):
                x, n = fwd(part[0], part[1])
                if X0 <= x <= X1 and N0 <= n <= N1: out += [round(float(x), 1), round(float(n), 1)]
    return out

MG, EEA, BOS = 'https://arcgisserver.digital.mass.gov/arcgisserver/rest/services', 'https://services1.arcgis.com/7iJyYTjCtKsZS1LR/arcgis/rest/services', 'https://services.arcgis.com/sFnw0xNflSi8J0uh/arcgis/rest/services'
SLR = f'{BOS}/Climate_Ready_Boston_Sea_Level_Rise_Inundation/FeatureServer'
LAYERS = []
def add(id, name, color, note, ln=None, pt=None):
    if not ln and not pt: log('skipped, empty:', id); return
    body = gzip.compress(json.dumps({'lines': ln or [], 'points': pt or []}, separators=(',', ':')).encode(), 9, mtime=0); open(f'{OUT}/o/{id}.json.gz', 'wb').write(body)
    LAYERS.append(dict(id=id, name=name, color=color, note=note)); log(id, len(ln or []), 'lines,', len(pt or []) // 2, 'points,', len(body) >> 10, 'kB')

add('shore', 'Shoreline before the land was filled', '#fff0c2', 'historical',
    ln=lines(layer(f'{MG}/AGOL/tidelands_juris/FeatureServer/5', 'shore_historic') + layer(f'{MG}/AGOL/tidelands_juris/FeatureServer/9', 'shore_inferred'), 2))
for inches, lid, color in ((9, 7, '#8fd6ff'), (21, 1, '#4fb0ff'), (36, 4, '#2b7bff')):
    add(f'flood{inches}', f'Flood line with {inches} in of sea level rise', color, 'modelled', ln=lines(layer(f'{SLR}/{lid}', f'slr{inches}', offset=0.00003, page=10), 3))
add('grid', 'Power transmission lines', '#ffe066', '',
    ln=lines(layer('https://services1.arcgis.com/Hp6G80Pky0om7QvQ/arcgis/rest/services/Electric_Power_Transmission_Lines/FeatureServer/0', 'grid_lines', 'VOLTAGE,TYPE'), 3),
    pt=points(layer(f'{EEA}/New_England_Electrical_Transmission_Substations/FeatureServer/2', 'grid_subs', 'name')))
roads = pickle.load(open(f'{G}/osm/layers.pkl', 'rb'))['road']          # (shape, class, link, bridge, tunnel, layer, name, ...), already in metres
add('tunnels', 'Road tunnels', '#ff7f6e', '', ln=[[round(float(v), 1) for v in np.asarray(g.simplify(1.5).coords).ravel()] for g, cls, link, br, tn, *_ in roads if tn and cls <= 4 and g.length >= 40 and g.intersects(AREA)])
add('pilings', 'Lots on wood pilings', '#ffa94d', '', ln=lines(layer('https://services7.arcgis.com/d28nFfYG1m1OL0Al/arcgis/rest/services/ParcelsWithPilings_View_Layer/FeatureServer/2', 'pilings', 'GIS_ID', where="USER_FoundationFinal LIKE '%ood%'", page=2000), 0.7))

H = hashlib.sha256()
for l in LAYERS: H.update(open(f"{OUT}/o/{l['id']}.json.gz", 'rb').read())
json.dump({'v': H.hexdigest()[:10], 'built': time.strftime('%Y-%m-%d'), 'overlays': LAYERS}, open(f'{OUT}/o/meta.json', 'w'), separators=(',', ':'))
log('overlays', [l['id'] for l in LAYERS], sum(os.path.getsize(f'{OUT}/o/' + f) for f in os.listdir(f'{OUT}/o')) >> 10, 'kB')
