import type { AdapterContext } from '../../../../server/src/core/adapter.ts';
import type { EntityKind } from '../../../../shared/model.ts';

export const MBTA = 'https://api-v3.mbta.com';
export const SILVER = ['741', '742', '743', '746', '749', '751'];
export type Getter = Pick<AdapterContext, 'json'> & Partial<Pick<AdapterContext, 'secret'>>;
export const mbtaHeaders = (ctx: Getter): Record<string, string> => { const k = ctx.secret?.('MBTA_API_KEY'); return k ? { 'x-api-key': k } : {}; };
export const mbta = (ctx: Getter, path: string) => ctx.json<any>(MBTA + path, { headers: mbtaHeaders(ctx) });

export interface Line { id: string; name: string; color: string; type: 'subway' | 'lightrail' | 'commuter' | 'ferry' | 'silverline'; sort: number }
export interface Station { id: string; name: string; lat: number; lon: number; accessible?: boolean; town?: string; lines: string[] }
export interface Pattern { line: string; name: string; dir: number; canonical: boolean; typicality: number; shape: string }
export interface Network { lines: Record<string, Line>; stations: Record<string, Station>; patterns: Pattern[]; /** platform id → station id */ platform: Record<string, string>; at: number }

const TYPE: Record<number, Line['type']> = { 0: 'lightrail', 1: 'subway', 2: 'commuter', 4: 'ferry' };
export const kindOf = (l: Line): EntityKind => l.type;

let net: Network | undefined, loading: Promise<Network> | undefined;
/** Fixed-guideway lines, their stations and shapes: two requests a day, shared by every MBTA adapter in the process. */
export async function network(ctx: Getter): Promise<Network> {
  if (net && Date.now() - net.at < 24 * 3600e3) return net;
  loading ??= load(ctx).then((n) => (net = n)).finally(() => { loading = undefined; });
  try { return await loading; } catch (e) { if (net) return net; throw e; }
}

async function load(ctx: Getter): Promise<Network> {
  const lines: Record<string, Line> = {}, stations: Record<string, Station> = {}, patterns: Pattern[] = [], platform: Record<string, string> = {};
  const r = await mbta(ctx, '/routes?fields[route]=type,color,long_name,short_name,sort_order');
  for (const x of r.data) {
    const a = x.attributes, silver = SILVER.includes(x.id);
    if (!silver && TYPE[a.type] === undefined) continue;
    lines[x.id] = { id: x.id, name: silver ? a.short_name : a.long_name, color: silver ? '#7C878E' : '#' + a.color, type: silver ? 'silverline' : TYPE[a.type], sort: a.sort_order };
  }
  const d = await mbta(ctx, `/route_patterns?filter[route]=${Object.keys(lines).join(',')}&include=representative_trip.shape,representative_trip.stops.parent_station`
    + '&fields[stop]=name,latitude,longitude,wheelchair_boarding,municipality&fields[trip]=headsign&fields[shape]=polyline&fields[route_pattern]=canonical,direction_id,name,typicality');
  const inc = new Map<string, any>((d.included ?? []).map((i: any) => [i.type + ':' + i.id, i]));
  for (const p of d.data) {
    const a = p.attributes, line = p.relationships.route?.data?.id, trip = inc.get('trip:' + p.relationships.representative_trip?.data?.id);
    if (!lines[line] || !trip) continue;
    const shape = inc.get('shape:' + trip.relationships.shape?.data?.id)?.attributes.polyline;
    if (shape && a.typicality <= 3) patterns.push({ line, name: a.name, dir: a.direction_id, canonical: !!a.canonical, typicality: a.typicality, shape });
    if (a.typicality > 3 && !a.canonical) continue;
    for (const ref of trip.relationships.stops?.data ?? []) {
      const s = inc.get('stop:' + ref.id); if (!s) continue;
      const parent = s.relationships.parent_station?.data?.id, q = (parent && inc.get('stop:' + parent)) || s;
      if (lines[line].type === 'silverline' && !parent) continue; // street stops are bus stops, not stations
      const b = q.attributes; if (b.latitude == null) continue;
      const st = (stations[q.id] ??= { id: q.id, name: b.name, lat: b.latitude, lon: b.longitude, accessible: b.wheelchair_boarding === 1 ? true : b.wheelchair_boarding === 2 ? false : undefined, town: b.municipality ?? undefined, lines: [] });
      platform[ref.id] = q.id;
      if (!st.lines.includes(line)) st.lines.push(line);
    }
  }
  if (Object.keys(stations).length < 50) throw new Error('MBTA network response incomplete');
  for (const s of Object.values(stations)) s.lines.sort((a, b) => lines[a].sort - lines[b].sort);
  return { lines, stations, patterns, platform, at: Date.now() };
}

/** Google encoded polyline → [[lat, lon], …] */
export function decodePolyline(s: string): [number, number][] {
  const out: [number, number][] = []; let i = 0, lat = 0, lon = 0;
  const next = () => { let r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < s.length) { lat += next(); lon += next(); out.push([lat / 1e5, lon / 1e5]); }
  return out;
}
