import { localDate, localTime, csv, defineAdapter, bearing, distM } from '../../../../server/src/core/adapter.ts';
import type { CityEvent, Entity } from '../../../../shared/model.ts';
import { unzip } from '../../../../server/src/adapters/transit/_gtfs.ts';

/** IMF PortWatch: satellite-AIS port calls per day for the Port of Boston. Published weekly, about a week behind. */
const PW = 'https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Ports_Data/FeatureServer/0/query?f=json&where=';
const portwatch = defineAdapter({
  id: 'portwatch-boston',
  intervalMs: 3600e3, // data changes weekly; the query is slow and fails now and then, so retry hourly but fetch at most twice a day
  async poll(ctx) {
    const kept = ctx.cacheGet<Entity[]>('port'); if (kept) return ctx.setEntities(kept);
    const from = localDate(Date.now() - 45 * 864e5); // the layer rejects ORDER BY, so sort here
    const d = await ctx.json(`${PW}portid%3D%27port159%27+AND+date%3E%3D%27${from}%27&outFields=date,portcalls,portcalls_container,portcalls_tanker,portcalls_dry_bulk,portcalls_general_cargo,portcalls_roro`, { timeoutMs: 70e3 });
    const rows = (d.features ?? []).map((f: any) => f.attributes).sort((a: any, b: any) => a.date.localeCompare(b.date)).slice(-7);
    const last = rows.at(-1); if (!last) throw new Error('PortWatch: ' + (d.error?.message ?? 'no rows'));
    const t = localTime(last.date + ' 12:00')!; if (Date.now() - t > 40 * 864e5) throw new Error('PortWatch tail is stale: ' + last.date);
    const sum = (k: string) => rows.reduce((a: number, r: any) => a + (r[k] ?? 0), 0);
    const list: Entity[] = [{
      id: 'portwatch-boston:port159', kind: 'place', source: 'portwatch-boston', basis: 'historical', label: 'Port of Boston', lat: 42.3675, lon: -71.0365, t,
      props: {
        status: `${sum('portcalls')} cargo ship calls in the week to ${last.date}`, url: 'https://portwatch.imf.org/pages/583d158755a04ef0933fa070f66e6d42',
        readings: [['Tankers', 'portcalls_tanker'], ['Container ships', 'portcalls_container'], ['Vehicle carriers', 'portcalls_roro'], ['Bulk carriers', 'portcalls_dry_bulk'], ['General cargo', 'portcalls_general_cargo']].map(([name, k]) => ({ name, value: sum(k), unit: 'calls/week' })),
      },
    }];
    ctx.setEntities(list); ctx.cacheSet('port', list, 12 * 3600e3);
  },
});

/** Community Boating publishes its flag (the color flown at the dock) as a one-line script used by its own home page. */
const FLAGS: Record<string, [string, string]> = { G: ['Green flag: light wind, all sailors', '#2e9e4f'], Y: ['Yellow flag: moderate wind, qualified sailors', '#e8b923'], R: ['Red flag: strong wind, experienced sailors only', '#c8342b'], C: ['Closed', '#777777'] };
const flag = defineAdapter({
  id: 'charles-river-flag',
  intervalMs: 15 * 60e3,
  async poll(ctx) {
    const m = /FLAG_COLOR\s*=\s*"(\w)"/.exec(await ctx.text('https://api.community-boating.org/api/flag')), f = FLAGS[m?.[1] ?? ''];
    if (!f) throw new Error('unrecognized flag response');
    ctx.setEntities([{ id: 'charles-river-flag:cbi', kind: 'sign', source: 'charles-river-flag', basis: 'observed', label: 'Community Boating flag', lat: 42.35975, lon: -71.07313, t: Date.now(), expires: Date.now() + 3600e3, props: { status: f[0], color: f[1], url: 'https://www.community-boating.org/' } }]);
  },
});

/** Scheduled ferries outside the MBTA. Boats are drawn along the published route at their timetable position: scheduled, never observed. */
const FEEDS = [
  { key: 'bhi', name: 'Boston Harbor Islands ferry', url: 'https://www.nps.gov/external-resources/gtfs/boha/boston-harbor-islands-ferry.zip' },
  { key: 'csi', name: 'Cathleen Stone Island ferry', url: 'https://www.nps.gov/external-resources/gtfs/boha/cathleen-stone-island-ferry.zip' },
  { key: 'ptown', name: 'Boston–Provincetown fast ferry', url: 'https://data.trilliumtransit.com/gtfs/baystatecruisecompany-ma-us/baystatecruisecompany-ma-us.zip' },
];
interface Trip { id: string; route: string; to: string; color?: string; service: string; stops: { t: number; lat: number; lon: number; name: string }[]; path: [number, number][] }
interface Feed { trips: Trip[]; cal: Record<string, string>[]; dates: Record<string, string>[]; from?: string; until?: string }
export function parseFeed(zip: Buffer): Feed {
  const f = unzip(zip, ['routes.txt', 'trips.txt', 'stops.txt', 'stop_times.txt', 'calendar.txt', 'calendar_dates.txt', 'shapes.txt', 'feed_info.txt']);
  const rows = (n: string) => csv((f[n] ?? '').replace(/^﻿/, ''));
  const by = (l: Record<string, string>[], k: string) => new Map(l.map((x) => [x[k], x]));
  const routes = by(rows('routes.txt'), 'route_id'), stops = by(rows('stops.txt'), 'stop_id'), shapes = new Map<string, [number, number, number][]>(), times = new Map<string, Record<string, string>[]>();
  for (const s of rows('shapes.txt')) (shapes.get(s.shape_id) ?? shapes.set(s.shape_id, []).get(s.shape_id)!).push([+s.shape_pt_sequence, +s.shape_pt_lat, +s.shape_pt_lon]);
  for (const s of rows('stop_times.txt')) (times.get(s.trip_id) ?? times.set(s.trip_id, []).get(s.trip_id)!).push(s);
  const sec = (x: string) => { const [h, m, s] = x.split(':').map(Number); return h * 3600 + m * 60 + (s || 0); };
  const trips = rows('trips.txt').map((t): Trip => {
    const r = routes.get(t.route_id), st = (times.get(t.trip_id) ?? []).sort((a, b) => +a.stop_sequence - +b.stop_sequence).filter((x) => x.departure_time || x.arrival_time);
    const ss = st.flatMap((x) => { const s = stops.get(x.stop_id)!, p = { lat: +s.stop_lat, lon: +s.stop_lon, name: s.stop_name.replace(/\s*\([A-Z]+\)$/, '') }, a = sec(x.arrival_time || x.departure_time), d = sec(x.departure_time || x.arrival_time); return d > a ? [{ t: a, ...p }, { t: d, ...p }] : [{ t: a, ...p }]; });
    return { id: t.trip_id, route: r?.route_long_name || r?.route_short_name || '', color: /^[0-9a-f]{6}$/i.test(r?.route_color ?? '') ? '#' + r!.route_color : undefined, to: t.trip_headsign || ss.at(-1)?.name || '', service: t.service_id, stops: ss, path: (shapes.get(t.shape_id) ?? []).sort((a, b) => a[0] - b[0]).map((x): [number, number] => [x[1], x[2]]) };
  }).filter((t) => t.stops.length > 1);
  const info = rows('feed_info.txt')[0];
  return { trips, cal: rows('calendar.txt'), dates: rows('calendar_dates.txt'), from: info?.feed_start_date, until: info?.feed_end_date };
}
export function activeServices(f: Feed, ymd: string): Set<string> {
  const day = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][new Date(ymd + 'T12:00Z').getUTCDay()], d = ymd.replace(/-/g, '');
  const on = new Set(f.cal.filter((c) => c[day] === '1' && c.start_date <= d && d <= c.end_date).map((c) => c.service_id));
  for (const x of f.dates) if (x.date === d) x.exception_type === '1' ? on.add(x.service_id) : on.delete(x.service_id);
  return on;
}
/** Where the timetable puts a trip `now`, following the published shape between the two stops. */
export function place(t: Trip, secs: number): { lat: number; lon: number; heading?: number; next: string; speed: number; dock: boolean } | undefined {
  const i = t.stops.findIndex((s, k) => k + 1 < t.stops.length && secs >= s.t && secs < t.stops[k + 1].t); if (i < 0) return;
  const a = t.stops[i], b = t.stops[i + 1], f = (secs - a.t) / (b.t - a.t);
  if (a.lat === b.lat && a.lon === b.lon) return { lat: a.lat, lon: a.lon, next: b.name, speed: 0, dock: true };
  const near = (s: { lat: number; lon: number }, from = 0) => { let best = from, d = Infinity; for (let k = from; k < t.path.length; k++) { const x = distM(s.lat, s.lon, t.path[k][0], t.path[k][1]); if (x < d) { d = x; best = k; } } return best; };
  let line: [number, number][] = [[a.lat, a.lon]];
  if (t.path.length > 1) { const s = near(a), e = near(b, s); line.push(...t.path.slice(s, e + 1)); }
  line.push([b.lat, b.lon]);
  const seg = line.slice(1).map((p, k) => distM(...line[k], ...p)), total = seg.reduce((x, y) => x + y, 0); let left = total * f;
  for (let k = 0; k < seg.length; k++) {
    if (left > seg[k]) { left -= seg[k]; continue; }
    const [p, q] = [line[k], line[k + 1]], u = seg[k] ? left / seg[k] : 0;
    return { lat: p[0] + (q[0] - p[0]) * u, lon: p[1] + (q[1] - p[1]) * u, heading: seg[k] > 1 ? bearing(...p, ...q) : undefined, next: b.name, speed: total / (b.t - a.t), dock: false };
  }
  return;
}
const feeds = new Map<string, { at: number; feed: Feed }>();
const ferries = defineAdapter({
  id: 'harbor-ferry-schedules',
  intervalMs: 30e3,
  async poll(ctx) {
    const now = Date.now(), out: Entity[] = [], events: CityEvent[] = []; let got = 0;
    for (const F of FEEDS) {
      let c = feeds.get(F.key);
      if (!c || now - c.at > 24 * 3600e3) {
        try { c = { at: now, feed: parseFeed(await ctx.buffer(F.url)) }; feeds.set(F.key, c); } catch (e: any) { ctx.log(`${F.key}: ${e.message}`); if (!c) { continue; } c.at = now - 23 * 3600e3; }
      }
      got++;
      const today = localDate(now), midnight = localTime(today + ' 12:00')! - 12 * 3600e3, on = activeServices(c.feed, today), secs = (now - midnight) / 1000;
      for (const t of c.feed.trips) {
        if (!on.has(t.service)) continue;
        const p = place(t, secs); if (!p) continue;
        out.push({ id: `harbor-ferry-schedules:${F.key}-${t.id}`, kind: 'ferry', source: 'harbor-ferry-schedules', basis: 'scheduled', label: F.name, lat: p.lat, lon: p.lon, heading: p.heading, speed: p.speed, t: now, expires: now + 120e3, props: { route: t.route, to: t.to, stop: p.next, color: t.color, class: 'ferry', status: p.dock ? 'At dock, by timetable' : 'Under way, by timetable' } });
      }
      // seasonal operators: say when the boats run again rather than showing nothing
      const starts = c.feed.cal.map((x) => x.start_date).filter((x) => x > today.replace(/-/g, '')).sort()[0];
      if (!on.size && starts) {
        const s = `${starts.slice(0, 4)}-${starts.slice(4, 6)}-${starts.slice(6)}`, st = c.feed.trips[0]?.stops[0];
        events.push({ id: `harbor-ferry-schedules:season-${F.key}-${s}`, kind: 'marine', source: 'harbor-ferry-schedules', basis: 'scheduled', title: `${F.name} resumes`, lat: st?.lat, lon: st?.lon, place: st?.name, t: now - (now % 864e5), start: localTime(s + ' 08:00'), severity: 0, expires: now + 3600e3, props: {} });
      }
    }
    if (!got) throw new Error('no ferry timetable could be read');
    ctx.setEntities(out); ctx.setEvents(events);
  },
});

export default [portwatch, flag, ferries];
