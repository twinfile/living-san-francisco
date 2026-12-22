import { csv, distM, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import { inBounds } from '../../../../shared/model.ts';

export type P = [number, number];
export const HOUR = 3600e3, DAY = 24 * HOUR;

/** Neighborhood centers: used only to place things the city describes by neighborhood, and to sanity-check geocodes. */
export const HOODS: Record<string, P> = {
  'Allston': [42.3539, -71.1337], 'Brighton': [42.3489, -71.1535], 'Allston/Brighton': [42.3521, -71.144], 'Back Bay': [42.3503, -71.081], 'Beacon Hill': [42.3588, -71.0707], 'Bay Village': [42.349, -71.0698],
  'Boston Proper': [42.3555, -71.0602], 'Charlestown': [42.3782, -71.0602], 'Chinatown': [42.3503, -71.0611], 'Dorchester': [42.3016, -71.0676], 'North Dorchester': [42.3145, -71.0625], 'South Dorchester': [42.2881, -71.0588],
  'Downtown': [42.3557, -71.0592], 'East Boston': [42.3751, -71.0392], 'Fenway': [42.3429, -71.0974], 'Fenway/Kenmore': [42.3456, -71.0975], 'Kenmore': [42.3487, -71.0952], 'Hyde Park': [42.2557, -71.1245], 'Jamaica Plain': [42.3098, -71.1203],
  'Longwood': [42.3385, -71.1052], 'Mattapan': [42.2771, -71.0914], 'Mission Hill': [42.3327, -71.1033], 'North End': [42.3647, -71.0542], 'Roslindale': [42.2863, -71.1277], 'Roxbury': [42.3152, -71.0914], 'South Boston': [42.3334, -71.0495],
  'South End': [42.3407, -71.0721], 'West End': [42.3644, -71.0661], 'West Roxbury': [42.2798, -71.1627], 'Seaport': [42.3501, -71.0447], 'Mattapan/Dorchester': [42.287, -71.077], 'Leather District': [42.3515, -71.058], 'Roslindale/West Roxbury': [42.2828, -71.1452], 'Mattapan/Dorchester south': [42.284, -71.078],
};
export const title = (s: string) => s.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
export const blur = (x: number) => Math.round(x * 1000) / 1000;

/** U.S. Census batch geocoder (documented, keyless, public domain). Results, including misses, are cached for 60 days. */
export async function geocode(ctx: AdapterContext, want: { street: string; city: string; near?: P }[]): Promise<(street: string, city: string) => P | undefined> {
  const cache: Record<string, P | 0> = ctx.cacheGet('geo') ?? {}, key = (s: string, c: string) => `${s}|${c}`.toLowerCase(), clean = (s: string) => s.replace(/[",\r\n]/g, ' ').trim();
  const todo = [...new Map(want.filter((w) => !(key(w.street, w.city) in cache)).map((w) => [key(w.street, w.city), w])).values()].slice(0, 1000);
  if (todo.length) {
    const b = '----formboundary' + Math.random().toString(36).slice(2), file = todo.map((w, i) => `${i},${clean(w.street)},${clean(w.city)},MA,`).join('\n');
    const body = `--${b}\r\nContent-Disposition: form-data; name="benchmark"\r\n\r\nPublic_AR_Current\r\n--${b}\r\nContent-Disposition: form-data; name="addressFile"; filename="a.csv"\r\nContent-Type: text/csv\r\n\r\n${file}\r\n--${b}--\r\n`;
    const res = await ctx.text('https://geocoding.geo.census.gov/geocoder/locations/addressbatch', { body, headers: { 'content-type': 'multipart/form-data; boundary=' + b }, timeoutMs: 120e3 });
    for (const r of csv('id,input,match,exact,address,lonlat,tiger,side\n' + res)) {
      const w = todo[+r.id]; if (!w) continue;
      const [lon, lat] = (r.lonlat ?? '').split(',').map(Number), good = r.match === 'Match' && inBounds(lat, lon) && (!w.near || distM(lat, lon, ...w.near) < 4500);
      cache[key(w.street, w.city)] = good ? [+lat.toFixed(5), +lon.toFixed(5)] : 0;
    }
    ctx.cacheSet('geo', cache, 60 * DAY);
  }
  return (s, c) => cache[key(s, c)] || undefined;
}

/** Mean of the outer rings of a GeoJSON MultiPolygon, as one display point. */
export function centroid(g: any): P | undefined {
  let x = 0, y = 0, n = 0; const walk = (c: any) => { if (typeof c?.[0] === 'number') { x += c[0]; y += c[1]; n++; } else if (Array.isArray(c)) c.forEach(walk); };
  walk(g?.coordinates); return n ? [+(y / n).toFixed(5), +(x / n).toFixed(5)] : undefined;
}
/** "Massachusetts Avenue" and "MASSACHUSETTS AVE" → "massachusetts ave" */
export const normStreet = (s: string) => s.toLowerCase().replace(/[.,']/g, '').replace(/\bn\b/, 'north').replace(/\bmt\b/, 'mount')
  .replace(/\bavenue\b/g, 'ave').replace(/\bstreet\b/g, 'st').replace(/\broad\b/g, 'rd').replace(/\bparkway\b/g, 'pkwy').replace(/\bdrive\b/g, 'dr').replace(/\bplace\b/g, 'pl').replace(/\bcourt\b/g, 'ct').replace(/\bterrace\b/g, 'ter').replace(/\bsquare\b/g, 'sq').replace(/\bboulevard\b/g, 'blvd').replace(/\bhighway\b/g, 'hwy').replace(/\s+/g, ' ').trim();
/** Cambridge intersections by street-name pair, from the city's master list. */
export async function crossings(ctx: AdapterContext): Promise<(a: string, b: string) => P | undefined> {
  let m = ctx.cacheGet<Record<string, P>>('crossings');
  if (!m) {
    m = {};
    for (const r of await ctx.json<any[]>('https://data.cambridgema.gov/resource/7g3f-rtpe.json?$limit=3000&$select=intersection,latitude,longitude', { timeoutMs: 45e3 })) {
      const n = [...new Set(String(r.intersection).split('&').map(normStreet))].sort();
      for (let i = 0; i < n.length; i++) for (let j = i + 1; j < n.length; j++) m[n[i] + '|' + n[j]] ??= [+(+r.latitude).toFixed(5), +(+r.longitude).toFixed(5)];
    }
    ctx.cacheSet('crossings', m, 30 * DAY);
  }
  const t = m; return (a, b) => t[[normStreet(a), normStreet(b)].sort().join('|')];
}
