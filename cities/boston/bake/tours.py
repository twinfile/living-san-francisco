"""Guided tours: the National Park Service's own tours of Boston, with each stop's place, text and narration.
  NPS_API_KEY=... tours.py <G> <OUT>     downloads into <G>/tours (once), writes <OUT>/tours/tours.json
The key is free (https://www.nps.gov/subjects/developer/get-started.htm) and is used here only, at bake time: it is never
sent to a browser or written into the output. Park Service text and recordings are, in its words, generally in the public
domain. Narration is not copied: the list keeps each recording's address and the server relays it on request.
Translations and tours listed under two parks are left out once. Pictures are asked for 1200 pixels wide: the originals
run to 20 MB each, more than the relay will pass and far more than a card needs."""
import hashlib, html, json, os, re, sys, time, requests
from geo import fwd, S as SOUTH, W as WEST, N as NORTH, E as EAST

G, OUT = sys.argv[1], sys.argv[2]; SRC = f'{G}/tours'; os.makedirs(SRC, exist_ok=True); os.makedirs(f'{OUT}/tours', exist_ok=True)
KEY = os.environ.get('NPS_API_KEY', ''); PARKS = 'bost,boaf'
H = requests.Session(); H.headers.update({'User-Agent': 'open-data-client/1.0', 'X-Api-Key': KEY})
def api(path, name):
    p = f'{SRC}/{name}.json'
    if not (os.path.exists(p) and os.path.getsize(p)):
        if not KEY: raise SystemExit('tours: set NPS_API_KEY (a free key from the National Park Service) to fetch the tours')
        out, start = [], 0
        while True:
            r = H.get(f'https://developer.nps.gov/api/v1/{path}&limit=50&start={start}', timeout=60); r.raise_for_status(); j = r.json(); out += j['data']; start += 50
            if start >= int(j.get('total', 0)): break
            time.sleep(0.3)
        json.dump(out, open(p, 'w'))
    return json.load(open(p))
def text(s):
    """Their text carries a little markup; keep paragraphs, drop the rest."""
    s = re.sub(r'(?i)<\s*(br|/p|/li|/h\d)\s*/?>', '\n', str(s or '')); s = html.unescape(re.sub(r'<[^>]+>', '', s))
    return re.sub(r'\n\s*\n+', '\n\n', re.sub(r'[ \t\r\f\v]+', ' ', s)).strip()

places = {p['id']: p for p in api(f'places?parkCode={PARKS}', 'places')}
tours, seen = [], set()
for t in api(f'tours?parkCode={PARKS}', 'tours'):
    title = text(t['title']).replace('®', '').strip(); key = re.sub(r'^the\s+', '', title.lower())
    if key in seen or re.search(r'español|français', title, re.I): continue
    stops = []
    for s in sorted(t.get('stops', []), key=lambda s: int(s.get('ordinal') or 0)):
        p = places.get(s.get('assetId')) or {}
        try: lat, lon = float(p.get('latitude')), float(p.get('longitude'))
        except (TypeError, ValueError): continue
        if not (SOUTH <= lat <= NORTH and WEST <= lon <= EAST): continue
        x, n = fwd(lon, lat); audio = str(s.get('audioFileUrl') or ''); img = next((i for i in p.get('images', []) if str(i.get('url', '')).startswith('https://')), None)
        stops.append({'n': text(s.get('assetName') or p.get('title')), 'x': round(float(x), 1), 'z': round(-float(n), 1), 't': text(s.get('significance')), 'd': text(s.get('directionsToNextStop')) or None,
                      'a': audio if audio.startswith('https://www.nps.gov/') else None, 'u': p.get('url') if str(p.get('url', '')).startswith('https://') else None,
                      'i': [img['url'].split('?')[0] + '?width=1200&quality=85&mode=crop', text(img.get('altText')), text(img.get('credit'))] if img else None})
    if len(stops) < 3: continue
    seen.add(key); mins = [int(float(t[k])) * (60 if str(t.get('durationUnit', 'm')).lower().startswith('h') else 1) for k in ('durationMin', 'durationMax') if str(t.get(k) or '').replace('.', '', 1).isdigit()]
    tours.append({'id': re.sub(r'[^a-z0-9]+', '-', key).strip('-'), 'title': title, 'about': text(t.get('description')), 'minutes': mins or None, 'credit': 'National Park Service', 'stops': stops})
v = hashlib.sha256(json.dumps(tours, sort_keys=True).encode()).hexdigest()[:10]
json.dump({'v': v, 'built': time.strftime('%Y-%m-%d'), 'tours': tours}, open(f'{OUT}/tours/tours.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(tours), 'tours:', ', '.join(f"{t['title']} ({len(t['stops'])} stops, {sum(1 for s in t['stops'] if s['a'])} narrated)" for t in tours), '|', os.path.getsize(f'{OUT}/tours/tours.json') >> 10, 'kB | version', v)
