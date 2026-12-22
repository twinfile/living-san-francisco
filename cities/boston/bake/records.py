"""Give each baked building a record: what the public files say about the parcel it stands on.
  records.py <G>/records <OUT>     reads <OUT>/b/*.bin.gz, writes <OUT>/r/<tx>_<ty>.json.gz and <OUT>/r/meta.json
The tiles themselves are not changed. A building is matched by the middle of its box falling inside a parcel.

Everything shown is in files the City and the Commonwealth publish as open data, the assessor's owner of record, values
and tax among them. Two things in the assessor's file are left out: the owner's mailing address, which for a landlord is
somebody's home elsewhere, and the flag saying whether the owner lives in the building.

A record (short keys, all optional), shared by every building on the parcel:
  a address · y year built (c: 1 when the assessor's year is a round guess) · m year remodelled · u use · t building type
  f floors · n homes · s gross floor area, sq ft · r [bedrooms, bathrooms, half bathrooms] · w outside walls · q heating
  o owner of record · v [assessed value, land, building] in dollars · x tax for the year
  e [year, kind, site energy kBtu/sq ft, tonnes CO2e, Energy Star score]        large buildings' yearly reporting
  l [name, status, year designated, study report]                               city landmark
  h [name, year, style, architect or builder, inventory id, designation]        state historic inventory
  d [name, status, link, homes, sq ft, year approved]                           development project on the parcel
  wk [Wikidata id, name, has an English Wikipedia article, has a picture]       a structure on the parcel that Wikipedia knows"""
import csv, glob, gzip, json, os, re, struct, sys, time, zipfile, collections, hashlib
import numpy as np, shapely
from shapely import STRtree
from xml.etree import ElementTree as ET
from geo import fwd, TILE

SRC, OUT = sys.argv[1], sys.argv[2]
log = lambda *a: print(time.strftime('%H:%M:%S'), *a, flush=True)
pid = lambda v: re.sub(r'\D', '', str(v or '')).zfill(10)[-10:] if re.sub(r'\D', '', str(v or '')) else ''
num = lambda v: (lambda s: float(s) if re.fullmatch(r'-?\d+(\.\d+)?', s) else None)(str(v or '').replace(',', '').replace('$', '').strip())
year = lambda v: (lambda n: int(n) if n and 1620 <= n <= 2027 else None)(num(v))
def words(s):
    """SINGLE FAM DWELLING -> Single family home. The assessor's labels, made readable; anything unknown is kept as written."""
    s = re.sub(r'\s+', ' ', str(s or '')).strip()
    if not s: return ''
    t = s.title() if s.isupper() or s.islower() or re.search(r'[A-Z]{3}', s) else s
    t = re.sub(r'\b(Of|And|The|For|In)\b', lambda x: x.group().lower(), t)
    for a, b in ((r'\bFam\b', 'family'), (r'\bDwelling\b', 'home'), (r'\bApt\b', 'Apartments'), (r'\bRes\b', 'Residential'), (r'\bComm\b', 'Commercial'), (r'\bRet\b', 'Retail'), (r'\bWhsl\b', 'wholesale'), (r'\bWhse\b', 'warehouse'), (r'\bSubsd\b', 'Subsidized'), (r'\bBldgs?\b', 'buildings'), (r'\bCtr\b', 'center'), (r'\bDistrib\b', 'distribution'), (r'\bOrganization\b', 'organization'), (r'\s*/\s*', ' / ')): t = re.sub(a, b, t, flags=re.I)
    return t[0].upper() + t[1:]

# ---- buildings, from the tiles as baked
def info(path):
    b = gzip.open(path).read(); assert b[:4] == b'LBT2', path
    n = struct.unpack_from('<I', b, 4)[0]; o, c, t, w = json.loads(b[8:8 + n])['s']['info']; rows = c // w; raw = np.frombuffer(b, 'u1', rows * w * 2, 8 + n + o).reshape(w, 2, rows)
    z = raw[:, 0].astype('i4') | (raw[:, 1].astype('i4') << 8); d = (z >> 1) ^ -(z & 1)
    return np.cumsum(d, axis=1).astype('i2').T          # rows of [x0, n0, x1, n1, base, top, name], quarter metres from the tile's middle
TILES = {}
for f in sorted(glob.glob(f'{OUT}/b/*.bin.gz')):
    tx, ty = map(int, os.path.basename(f)[:-7].split('_')); I = info(f)
    if len(I): TILES[tx, ty] = np.column_stack([tx * TILE + 500 + (I[:, 0].astype('f8') + I[:, 2]) / 8, ty * TILE + 500 + (I[:, 1].astype('f8') + I[:, 3]) / 8])
log('buildings', sum(len(v) for v in TILES.values()), 'in', len(TILES), 'tiles')

# ---- parcels
P = json.load(open(f'{SRC}/parcels.json')); geoms, ids = [], []
for r in P:
    try:
        rings = [np.column_stack(fwd(*np.array(ring).T)) for ring in r['g'] if len(ring) >= 4]
        g = shapely.make_valid(shapely.polygons(rings[0], holes=rings[1:] or None)) if rings else None
    except Exception: g = None
    if g is not None and not g.is_empty and pid(r['map_par_id']): geoms.append(g); ids.append(pid(r['map_par_id']))
TREE = STRtree(geoms); log('parcels', len(geoms))

# ---- the assessor's file, one record per parcel
REC = collections.defaultdict(dict); rows = collections.defaultdict(list)
KEEP = ('LU', 'LU_DESC', 'BLDG_TYPE', 'ST_NUM', 'ST_NUM2', 'ST_NAME', 'RES_FLOOR', 'RES_UNITS', 'COM_UNITS', 'GROSS_AREA', 'YR_BUILT', 'YR_REMODEL', 'OWNER', 'LAND_VALUE', 'BLDG_VALUE', 'TOTAL_VALUE', 'GROSS_TAX', 'BED_RMS', 'FULL_BTH', 'HLF_BTH', 'EXT_FNISHED', 'HEAT_TYPE')
rd = csv.reader(open(f'{SRC}/assess26.csv', encoding='utf-8-sig')); head = [h.strip() for h in next(rd)]; at = [head.index(k) for k in KEEP]; gi = head.index('GIS_ID')
for r in rd: rows[pid(r[gi])].append({k: r[i] for k, i in zip(KEEP, at)})
def owner(s):
    """The assessor writes owners in capitals, surname first; keep the order, soften the capitals."""
    t = re.sub(r'\s+', ' ', str(s or '')).strip().title()
    return re.sub(r'\b(Llc|Lp|Llp|Inc|Ii|Iii|Iv|Mbta|Usa|Bra|Bha|Mit)\b', lambda x: x.group().upper() if x.group() != 'Inc' else 'Inc', t)
dollars = lambda l, k: int(sum(v for v in (num(r[k]) for r in l) if v))
after = lambda v: re.sub(r'^[A-Z0-9]{1,3} - ', '', v).strip()
LAND = {'RL', 'RL - RL', 'CL', 'CP', 'AH'}
for k, l in rows.items():
    rec = REC[k]; main = [r for r in l if r['LU'] not in ('CD', 'CP', 'CC')] or l; m = max(main, key=lambda r: (r['LU'] not in LAND, num(r['GROSS_AREA']) or 0)); homes = sum(1 for r in l if r['LU'] == 'CD')
    a = ' '.join(x for x in (m['ST_NUM'].strip() + ('–' + m['ST_NUM2'].strip() if m['ST_NUM2'].strip() and m['ST_NUM2'].strip() != m['ST_NUM'].strip() else ''), words(m['ST_NAME'])) if x).strip()
    if a: rec['a'] = re.sub(r'\b(St|Av|Ave|Rd|Sq|Pl|Ct|Ter|Pk|Hwy|Dr|Ln|Wy|Blvd|Pkwy|Cir|Wh|Ro|Bl)$', lambda x: x.group(1).title(), a, flags=re.I)
    ys = collections.Counter(y for y in (year(r['YR_BUILT']) for r in l) if y)
    if ys:
        y = ys.most_common(1)[0][0]; rec['y'] = y
        if y < 1940 and (y % 5 == 0 or y == 1899): rec['c'] = 1
    ms = [y for y in (year(r['YR_REMODEL']) for r in l) if y]
    if ms and max(ms) > rec.get('y', 0): rec['m'] = max(ms)
    if homes: rec['u'] = 'Condominiums'; rec['n'] = homes
    elif m['LU'] in LAND and m['LU'] != 'CP': rec['u'] = words(m['LU_DESC'])
    else:
        rec['u'] = words(m['LU_DESC']); n = sum(int(v) for v in (num(r['RES_UNITS']) for r in main) if v)
        if n: rec['n'] = n
    t = re.sub(r'^[A-Z0-9]{1,3} - ', '', m['BLDG_TYPE']).strip()
    if t and t not in ('NoBld', 'Vacant') and words(t).lower() != rec.get('u', '').lower():
        if m['LU'] in LAND and not homes: rec['u'] = words(t)             # classed as land, but the assessor describes a building on it
        else: rec['t'] = words(t)
    if m['LU'] in ('R1', 'R2', 'R3', 'R4', 'A', 'RC'):
        f = num(m['RES_FLOOR'])
        if f and 1 <= f <= 80: rec['f'] = int(f) if f == int(f) else f
    s = sum(v for v in (num(r['GROSS_AREA']) for r in l) if v)
    if s >= 200: rec['s'] = int(s)
    if m['LU'] in ('R1', 'R2', 'R3', 'R4'):
        rm = [int(num(m[k]) or 0) for k in ('BED_RMS', 'FULL_BTH', 'HLF_BTH')]
        if rm[0] or rm[1]: rec['r'] = rm
    w, q = words(after(m['EXT_FNISHED'])), words(after(m['HEAT_TYPE']))
    if w and not homes: rec['w'] = w
    if q and q.lower() != 'none' and not homes: rec['q'] = q
    # a condominium's homes are owned and taxed one by one: the lot shows their sum, and the association where it is named
    o = owner(next((r['OWNER'] for r in l if r['LU'] == 'CM'), '') if homes else m['OWNER'])
    if o: rec['o'] = o
    v = [dollars(l, 'TOTAL_VALUE'), dollars(l, 'LAND_VALUE'), dollars(l, 'BLDG_VALUE')]
    if v[0]: rec['v'] = v
    x = dollars(l, 'GROSS_TAX')
    if x: rec['x'] = x
log('assessor', len(rows), 'parcels,', sum('y' in r for r in REC.values()), 'with a year')

# ---- energy reporting (a workbook, read without a spreadsheet library)
def sheet(path, name):
    z = zipfile.ZipFile(path); ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', 'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
    sst = [''.join(t.text or '' for t in si.iter('{%s}t' % ns['m'])) for si in ET.fromstring(z.read('xl/sharedStrings.xml'))]
    rid = next(s.get('{%s}id' % ns['r']) for s in ET.fromstring(z.read('xl/workbook.xml')).iter('{%s}sheet' % ns['m']) if s.get('name') == name)
    tgt = next(x.get('Target') for x in ET.fromstring(z.read('xl/_rels/workbook.xml.rels')) if x.get('Id') == rid)
    col = lambda ref: (lambda s: sum((ord(c) - 64) * 26 ** i for i, c in enumerate(reversed(s))) - 1)(re.match(r'[A-Z]+', ref).group())
    for row in ET.fromstring(z.read('xl/' + tgt.lstrip('/').removeprefix('xl/'))).iter('{%s}row' % ns['m']):
        out = {}
        for c in row.iter('{%s}c' % ns['m']):
            v = c.find('m:v', ns); t = c.get('t')
            if t == 'inlineStr': out[col(c.get('r'))] = ''.join(x.text or '' for x in c.iter('{%s}t' % ns['m']))
            elif v is not None: out[col(c.get('r'))] = sst[int(v.text)] if t == 's' else v.text
        yield out
BER = list(sheet(f'{SRC}/berdo.xlsx', 'Buildings & Campuses')); hi = next(i for i, r in enumerate(BER) if any('Tax Parcel' in str(v) for v in r.values())); H = {str(v).strip().lower(): k for k, v in BER[hi].items()}
col = lambda *names: next((H[h] for n in names for h in H if n in h), None)
C = dict(p=col('tax parcel id'), ty=col('largest property type'), eui=col('site eui'), ghg=col('total ghg emissions (kgco2e)'), es=col('energy star score'))
BER_YEAR = 2025                                                          # the 2026 disclosure reports calendar year 2025
log('energy columns', {k: BER[hi].get(v) for k, v in C.items()})
nb = 0
for r in BER[hi + 1:]:
    k = pid(r.get(C['p'])); eui, ghg, es = num(r.get(C['eui'])), num(r.get(C['ghg'])), num(r.get(C['es']))
    if not k or k not in REC or (eui is None and ghg is None): continue
    old = REC[k].get('e')
    ghg = ghg / 1000 if ghg is not None else None                        # published in kilograms
    if old and (old[3] or 0) >= (ghg or 0): continue                     # several reports on one parcel: keep the largest
    REC[k]['e'] = [BER_YEAR, str(r.get(C['ty']) or '').strip() or None, round(eui, 1) if eui is not None else None, round(ghg) if ghg is not None else None, int(es) if es else None]; nb += 1
log('energy', nb)

# ---- landmarks
LM = {r['common_name']: r for r in json.load(open(f'{SRC}/landmarks.json'))}; nl = 0
for r in json.load(open(f'{SRC}/landmark_parcels.json')):
    k = pid(r['map_par_id']); m = LM.get(r['common_name'], {})
    if k in REC and r.get('common_name') and str(m.get('demolished', 'No')).lower() != 'yes':
        d = m.get('date_designated_1'); rep = str(m.get('study_report') or ''); REC[k]['l'] = [r['common_name'].strip(), (r.get('status') or '').strip(), time.gmtime(int(d) / 1000).tm_year if d else None, rep if rep.startswith('https://') else None]; nl += 1
log('landmark parcels', nl)

# ---- development projects
PRJ = {str(r['project_id']): r for r in json.load(open(f'{SRC}/a80_projects.json'))}; nd = 0
for r in json.load(open(f'{SRC}/a80_parcels.json')):
    k = pid(r.get('parcel') or r.get('parcel_id')); p = PRJ.get(str(r.get('project__project_id')), {}); name = (r.get('project__project_name') or '').strip()
    if k not in REC or not name: continue
    url = str(r.get('project_url') or p.get('website_url') or '').replace('http://', 'https://'); ap = str(p.get('last_board_approved_date') or '')[:4]
    REC[k]['d'] = [name, (r.get('project__project_status') or '').strip(), url if url.startswith('https://') else None, int(num(p.get('total_residential_units')) or 0) or None, int(num(p.get('gross_square_footage')) or 0) or None, int(ap) if ap.isdigit() else None]; nd += 1
log('project parcels', nd)

# ---- the state's historic inventory: points, each given to the parcel it falls in
MH = [r for r in json.load(open(f'{SRC}/mhc.json')) if r.get('g') and r['g'][0] is not None and not str(r.get('demolished') or '').strip() and str(r.get('type') or '').strip() in ('Building', 'Structure')]
clean = lambda s: '; '.join(x.strip() for x in str(s or '').split(';') if x.strip() and x.strip().lower() not in ('not researched', 'unknown', 'none', 'no style'))
# the inventory's designation codes, in words; codes not listed here are left out rather than shown raw
LISTED = {'NHL': 'National Historic Landmark listing', 'NRMRA': 'National Register', 'MA/HL': 'Massachusetts Historic Landmark', 'NRIND': 'National Register', 'NRDIS': 'National Register district', 'NRMPS': 'National Register', 'NRTRA': 'National Register', 'NRDOE': 'eligible for the National Register', 'LL': 'local landmark', 'LHD': 'local historic district', 'MAHL': 'Massachusetts Historic Landmark', 'PR': 'preservation restriction'}
listed = lambda s: '; '.join(dict.fromkeys(LISTED[c] for c in re.split(r'[;\s]+', str(s or '')) if c in LISTED))
xy = np.column_stack(fwd(np.array([r['g'][0] for r in MH]), np.array([r['g'][1] for r in MH]))); hit = TREE.query(shapely.points(xy), predicate='within'); nh = 0
for pi, gi in zip(*hit):
    r = MH[pi]; k = ids[gi]; name = clean(r.get('historic_n')) or clean(r.get('common_nam')); y = re.search(r'\d{4}', str(r.get('constructi') or ''))
    mk = [x for x in clean(r.get('maker')).split('; ') if x]
    h = [name or None, int(y.group()) if y else None, clean(r.get('architectu')) or None, ('; '.join(mk[:6]) + (f' and {len(mk) - 6} others' if len(mk) > 6 else '')) or None, r['mhcn'], listed(r.get('designatio')) or None]
    if k in REC and sum(v is not None for v in h) > sum(v is not None for v in REC[k].get('h', [])): REC[k]['h'] = h; nh += 1
for rec in REC.values():                                                 # a researched date beats the assessor's round guess
    if rec.get('c') and rec.get('h') and rec['h'][1]: rec['y'] = rec['h'][1]; del rec['c']
log('historic inventory', len(MH), 'points,', nh, 'placed')

# ---- Wikipedia: structures with an article or a picture (fetch_wiki.py), each given to the parcel it stands on.
# The record keeps only which item it is; the article's words and the picture are fetched when a card is opened.
WIKI = {}
try: WK = [w for w in json.load(open(f'{SRC}/wikidata.json')) if w.get('b')]
except OSError: WK = []; log('no wikidata.json: run fetch_wiki.py for Wikipedia links')
if WK:
    xy = np.column_stack(fwd(np.array([w['lon'] for w in WK]), np.array([w['lat'] for w in WK]))); best = {}
    for pi, gi in zip(*TREE.query(shapely.points(xy), predicate='within')):
        w = WK[pi]; k = ids[gi]; score = (2 if w.get('a') else 0) + (1 if w.get('i') else 0)
        if k in REC and score > best.get(k, (0,))[0]: best[k] = (score, w)       # an article beats a picture alone
    for k, (_, w) in best.items(): REC[k]['wk'] = [w['q'], w.get('n') or w.get('a') or '', 1 if w.get('a') else 0, 1 if w.get('i') else 0]; WIKI[w['q']] = [w.get('a'), w.get('i')]
    log('wikipedia', len(WK), 'structures,', len(WIKI), 'placed on a parcel')

# ---- join and write
os.makedirs(f'{OUT}/r', exist_ok=True)
for f in glob.glob(f'{OUT}/r/*'): os.remove(f)
tot = got = withy = 0; H256 = hashlib.sha256()
for (tx, ty), c in sorted(TILES.items()):
    pts = shapely.points(c); b = np.full(len(c), -1, 'i4'); pi, gi = TREE.query(pts, predicate='within'); b[pi] = gi
    miss = np.flatnonzero(b < 0)
    if len(miss):                                                        # an L-shaped building's middle can fall just outside its lot
        near = TREE.query_nearest(pts[miss], max_distance=6, all_matches=False); b[miss[near[0]]] = near[1]
    recs, idx, out = [], {}, []
    for g in b:
        k = ids[g] if g >= 0 else None; r = REC.get(k) if k else None
        if not r: out.append(-1); continue
        if k not in idx: idx[k] = len(recs); recs.append(r)
        out.append(idx[k]); got += 1; withy += 'y' in r
    tot += len(c)
    if recs:
        body = gzip.compress(json.dumps({'p': recs, 'b': out}, separators=(',', ':'), ensure_ascii=False).encode(), 9, mtime=0); H256.update(body); open(f'{OUT}/r/{tx}_{ty}.json.gz', 'wb').write(body)
# which source each part of a record came from, by the part's key; the card names only the ones a record uses
meta = {'v': H256.hexdigest()[:10], 'built': time.strftime('%Y-%m-%d'), 'by': 'parcel',
        'year': 2026, 'sources': {'y': 'City of Boston Assessing, fiscal year 2026', 'e': 'Boston building energy reporting (BERDO), 2025 data', 'l': 'Boston Landmarks Commission', 'd': 'Boston Planning Department', 'h': 'Massachusetts Historical Commission inventory'},
        'links': {'h': 'https://mhc-macris.net/details?mhcid={id}'}}
json.dump(meta, open(f'{OUT}/r/meta.json', 'w'), separators=(',', ':'))
# which Wikipedia items the records name: the server will fetch an article or a picture for these and no others
json.dump(WIKI, open(f'{OUT}/r/wiki.json', 'w'), separators=(',', ':'), ensure_ascii=False)
log('records for', got, 'of', tot, 'buildings;', withy, 'with a year built;', len(glob.glob(f'{OUT}/r/*.json.gz')), 'tiles;', sum(os.path.getsize(f) for f in glob.glob(f'{OUT}/r/*')) >> 10, 'kB; version', meta['v'])
