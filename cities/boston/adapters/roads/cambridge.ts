import { localDate, localTime, defineAdapter, plain, redact, ts, xmlAll, xmlText } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent, type Entity } from '../../../../shared/model.ts';
import { soda } from '../civic/_util.ts';
import { blur, centroid, crossings, DAY, geocode, HOUR, title, type P } from './_util.ts';

const HOST = 'data.cambridgema.gov', day = (s: unknown, end = false) => { const t = localTime(String(s ?? '')); return t && end ? t + DAY - 1 : t; };
const street = (a: string) => String(a ?? '').replace(/,.*/, '').replace(/^[\d\s/-]+[A-Z]?\s+(?=\w)/, '').replace(/\bSt\b\.?$/, 'St');

/** Permits that put something in the street today: excavations, sidewalk and lane obstructions, parking clearances. No applicant names. */
const occupancy = defineAdapter({
  id: 'cambridge-street-permits',
  intervalMs: 6 * HOUR,
  async poll(ctx) {
    const d = localDate(), where = `end_date >= '${d}' AND start_date <= '${d}T23:59:59' AND status != 'Cancelled'`, out: CityEvent[] = [], now = Date.now();
    const put = (set: string, r: any, kind: CityEvent['kind'], name: string, detail: string | undefined, sev: 0 | 1, props: Record<string, unknown>) => {
      const lat = +r.latitude || r.coordinates?.coordinates?.[1], lon = +r.longitude || r.coordinates?.coordinates?.[0]; if (!inBounds(lat, lon)) return;
      out.push({ id: `cambridge-street-permits:${set}-${r.id}`, kind, source: 'cambridge-street-permits', basis: 'scheduled', title: `${name}, ${street(r.full_address)}`, detail: detail ? redact(plain(detail, 160)) : undefined, lat, lon, place: 'Cambridge', t: day(r.issue_date ?? r.applicant_submit_date) ?? now, start: day(r.start_date), end: day(r.end_date, true), severity: sev, expires: now + DAY, props });
    };
    for (const r of await soda(ctx, HOST, 'nuxx-d95m', { where, select: 'id,full_address,latitude,longitude,issue_date,start_date,end_date,utilities,performing_utility_work,cutting_the_street_and_or,coordinates', limit: 400 }))
      put('ex', r, 'construction', r.performing_utility_work && r.utilities && !/^other/i.test(r.utilities) ? `${plain(r.utilities, 40).split(/[,;]/)[0]} excavation` : 'Excavation', undefined, 0, { cutting: String(r.cutting_the_street_and_or ?? '').replace(/^Yes - /, '') || undefined });
    for (const r of await soda(ctx, HOST, 'vydm-qk5p', { where, select: 'id,full_address,latitude,longitude,issue_date,start_date,end_date,obstruction_into_street,obstruction_type,location_description', limit: 300 })) {
      const road = r.obstruction_into_street === 'Yes';
      put('so', r, /Closure/.test(r.obstruction_type ?? '') && road ? 'road-closure' : 'construction', road ? 'Sidewalk and street obstruction' : /Closure/.test(r.obstruction_type ?? '') ? 'Sidewalk closure' : 'Sidewalk obstruction', undefined, road ? 1 : 0, { type: r.obstruction_type });
    }
    for (const r of await soda(ctx, HOST, 'd89e-7wmt', { where, select: 'id,full_address,latitude,longitude,issue_date,start_date,end_date,total_num_spaces,parking_type', limit: 200 }))
      put('tc', r, 'parking', 'Parking lane cleared', undefined, 0, { spaces: r.total_num_spaces, type: r.parking_type });
    ctx.setEvents(out);
  },
});

/** Special events and block parties that close streets or take parking. */
const events = defineAdapter({
  id: 'cambridge-street-events',
  intervalMs: 6 * HOUR,
  async poll(ctx) {
    const d = localDate(), now = Date.now(), out = new Map<string, CityEvent>();
    const clock = (t?: string, ap?: string) => { const m = /^(\d{1,2}):?(\d\d)?/.exec(t ?? ''); return m ? `${String((+m[1] % 12) + (/p/i.test(ap ?? '') ? 12 : 0)).padStart(2, '0')}:${m[2] ?? '00'}` : undefined; };
    for (const r of await soda(ctx, HOST, '4ixn-jz5x', { where: `event_date >= '${d}'`, select: 'id,full_address,latitude,longitude,status,issue_date,event_date,event_start_time,event_start_ampm,event_end_time,event_end_ampm,event_name,event_type,streets_impacted,full_street_closure', limit: 300 }).catch(() => soda(ctx, HOST, '4ixn-jz5x', { where: `event_date >= '${d}'`, limit: 300 }))) {
      const lat = +r.latitude, lon = +r.longitude, date = String(r.event_date).slice(0, 10), key = `${r.id}-${date}`; if (!inBounds(lat, lon) || /cancel|denied/i.test(r.status ?? '') || out.has(key)) continue;
      const st = plain(r.streets_impacted, 140), closes = !!st && !/^(no\b|none|n\/?a|not? )/i.test(st), s = clock(r.event_start_time, r.event_start_ampm), e = clock(r.event_end_time, r.event_end_ampm);
      const name = plain(r.event_name, 70); if (!name || /funeral|wake|memorial service/i.test(name)) continue;
      out.set(key, { id: 'cambridge-street-events:' + key, kind: closes ? 'road-closure' : 'parking', source: 'cambridge-street-events', basis: 'scheduled', title: redact(`${name}${closes ? ': streets affected' : ': parking reserved'}`), detail: closes ? redact(st) : undefined, lat, lon, place: street(r.full_address), t: day(r.issue_date) ?? now, start: localTime(`${date} ${s ?? '00:00'}`), end: e ? localTime(`${date} ${e}`) : day(date, true), severity: closes ? 1 : 0, expires: now + DAY, props: { type: r.event_type } });
    }
    for (const r of await soda(ctx, HOST, 'i2em-9w6g', { order: ':id DESC', limit: 60, select: 'id,status,issue_date,info_street_name,info_cross_street_1,info_cross_street_2,party1_date,party1_start_time,party1_start_time_am_pm,party1_end_time,party1_end_time_am_pm,latitude,longitude' })) {
      const m = /^(\d\d)\/(\d\d)\/(\d{4})/.exec(r.party1_date ?? ''), date = m && `${m[3]}-${m[1]}-${m[2]}`, lat = +r.latitude, lon = +r.longitude; if (!date || date < d || !inBounds(lat, lon) || /cancel|denied/i.test(r.status ?? '')) continue;
      out.set('bp' + r.id, { id: 'cambridge-street-events:bp' + r.id, kind: 'road-closure', source: 'cambridge-street-events', basis: 'scheduled', title: `Block party, ${plain(r.info_street_name, 40)}`, detail: `Between ${plain(r.info_cross_street_1, 40)} and ${plain(r.info_cross_street_2, 40)}`, lat, lon, place: 'Cambridge', t: day(r.issue_date) ?? now, start: localTime(`${date} ${clock(r.party1_start_time, r.party1_start_time_am_pm) ?? '12:00'}`), end: localTime(`${date} ${clock(r.party1_end_time, r.party1_end_time_am_pm) ?? '18:00'}`), severity: 0, expires: now + DAY, props: {} });
    }
    ctx.setEvents([...out.values()]);
  },
});

/** Camera-based counters at about twenty signalized intersections, published the following day. */
const counts = defineAdapter({
  id: 'cambridge-traffic-counts',
  intervalMs: 3 * HOUR,
  async poll(ctx) {
    const [{ m } = { m: '' }] = await soda(ctx, HOST, 'jwtp-n65u', { select: 'max(timebin) as m' }); if (!m) throw new Error('no counts');
    const d = m.slice(0, 10);
    if (ctx.cacheGet('day') === m) { const kept = ctx.cacheGet<Entity[]>('list'); if (kept) return ctx.setEntities(kept); }
    const veh = await soda(ctx, HOST, 'jwtp-n65u', { select: 'intersection,class,sum(qty) as q,max(timebin) as t', where: `timebin >= '${d}T00:00:00'`, group: 'intersection,class', limit: 1000 });
    const ped = await soda(ctx, HOST, '7zcp-kyfg', { where: `date = '${d}'`, limit: 200 }), at = await crossings(ctx), by = new Map<string, Record<string, number>>(), last = new Map<string, string>(); let lost = 0;
    const add = (x: string, k: string, n: number) => { const o = by.get(x) ?? by.set(x, {}).get(x)!; o[k] = (o[k] ?? 0) + n; };
    for (const r of veh) { add(r.intersection, r.class === 'Bicycle' ? 'Bicycles' : r.class === 'Bus' ? 'Buses' : /Truck/.test(r.class) ? 'Trucks' : r.class === 'Pedestrian' ? '' : 'Cars', +r.q); if (r.t > (last.get(r.intersection) ?? '')) last.set(r.intersection, r.t); }
    for (const r of ped) add(r.intersection, 'Pedestrians', +r.count);
    const out: Entity[] = [];
    for (const [x, o] of by) {
      const s = x.split(/ and | at /), p = at(s[0], s[1] ?? '') ?? at(s[0], s[2] ?? '') ?? FIX[x]; if (!p) { lost++; continue; }
      out.push({ id: 'cambridge-traffic-counts:' + x.toLowerCase().replace(/\W+/g, '-'), kind: 'sensor', source: 'cambridge-traffic-counts', basis: 'historical', label: x, lat: p[0], lon: p[1], t: localTime(last.get(x) ?? d + ' 23:45') ?? Date.now(), props: { status: `Counted ${d}`, readings: Object.entries(o).filter(([k]) => k).map(([name, value]) => ({ name, value, unit: '/day' })) } });
    }
    if (!out.length) throw new Error('no counter could be located');
    if (lost) ctx.log(`${lost} counters not located`);
    ctx.setEntities(out); ctx.cacheSet('day', m, 3 * DAY); ctx.cacheSet('list', out, 3 * DAY);
  },
});
const FIX: Record<string, P> = {};

const crashes = defineAdapter({
  id: 'cambridge-crash-log',
  intervalMs: 12 * HOUR,
  async poll(ctx) {
    const now = Date.now(), rows = await soda(ctx, HOST, 'h6fp-bp8s', { where: `datetime >= '${localDate(now - 21 * DAY)}'`, order: 'datetime DESC', limit: 300 }), at = await crossings(ctx);
    const find = await geocode(ctx, rows.filter((r) => r.address_street && r.address_number).map((r) => ({ street: `${Math.floor(+r.address_number / 100) * 100 + 1} ${r.address_street}`, city: 'Cambridge' })));
    const out: CityEvent[] = [];
    for (const r of rows) {
      const t = localTime(r.datetime); if (!t || now - t < DAY) continue; // published next day or later; never sooner than 24 h here
      const p = r.intersection_street1 ? at(r.intersection_street1, r.intersection_street2 ?? '') : find(`${Math.floor(+r.address_number / 100) * 100 + 1} ${r.address_street}`, 'Cambridge'); if (!p) continue;
      const where = title(r.intersection_street1 ? `${r.intersection_street1} & ${r.intersection_street2}` : r.address_street).replace(/\bAvenue\b/g, 'Ave').replace(/\bStreet\b/g, 'St'), hour = Math.floor(t / HOUR) * HOUR;
      out.push({ id: `cambridge-crash-log:${String(r.datetime).slice(0, 16).replace(/\D/g, '')}-${where.replace(/\W+/g, '').slice(0, 24)}`, kind: 'crash', source: 'cambridge-crash-log', basis: 'historical', title: `${+r.pedestrians ? 'Crash involving a pedestrian' : +r.cyclists ? 'Crash involving a cyclist' : 'Vehicle crash'}, ${where}`, lat: blur(p[0]), lon: blur(p[1]), place: r.neighborhood ?? 'Cambridge', t: hour, start: hour, severity: 0, url: 'https://data.cambridgema.gov/d/h6fp-bp8s', expires: now + 2 * DAY, props: { location: 'approximate' } });
    }
    ctx.setEvents(out);
  },
});

const sweeping = defineAdapter({
  id: 'cambridge-street-sweeping',
  intervalMs: 12 * HOUR,
  async poll(ctx) {
    const today = localDate(), col = ['', '', '', '', 'april', 'may', 'june', 'july', 'aug', 'sep', 'oct', 'nov', 'dec'][+today.slice(5, 7)];
    const rows = await soda(ctx, HOST, 'uvf3-2xt3', { limit: 60 }), out: CityEvent[] = [];
    const due = rows.filter((r) => ['april', 'may', 'june', 'july', 'aug', 'sep', 'oct', 'nov', 'dec'].some((m) => String(r[m] ?? '').slice(0, 10) === today));
    if (due.length) {
      let at = ctx.cacheGet<Record<string, P>>('districts');
      if (!at) { at = {}; const size: Record<string, number> = {}; for (const r of await soda(ctx, HOST, 'qd7s-qntb', { limit: 60 })) { const c = centroid(r.the_geom); if (c && +r.shape_star > (size[r.district] ?? 0)) { at[r.district] = c; size[r.district] = +r.shape_star; } } ctx.cacheSet('districts', at, 60 * DAY); }
      for (const r of due) { const p = at[r.district]; out.push({ id: `cambridge-street-sweeping:${today}-${r.district}-${r.side}`, kind: 'street-cleaning', source: 'cambridge-street-sweeping', basis: 'scheduled', title: `Street sweeping, Cambridge district ${r.district}, ${String(r.side).toLowerCase()} side`, lat: p?.[0], lon: p?.[1], place: 'Cambridge', t: localTime(today + ' 00:00')!, start: localTime(today + ' 00:00'), end: localTime(today + ' 00:00')! + DAY - 1, severity: 0, expires: localTime(today + ' 00:00')! + DAY, props: { weather: 'Weather permitting' } }); }
    }
    if (!rows.length) throw new Error('empty sweeping schedule for ' + col);
    ctx.setEvents(out);
  },
});

/** Brookline's alert center is empty except during snow emergencies, closures and similar. */
const brookline = defineAdapter({
  id: 'brookline-alerts',
  intervalMs: 20 * 60e3,
  async poll(ctx) {
    const xml = await ctx.text('https://www.brooklinema.gov/RSSFeed.aspx?ModID=63&CID=All-0'); if (!/<rss/i.test(xml)) throw new Error('not an RSS feed');
    const out: CityEvent[] = [];
    for (const { inner } of xmlAll(xml, 'item')) {
      const name = redact(plain(xmlText(inner, 'title'), 110)), text = redact(plain(xmlText(inner, 'description'), 300)), t = ts(xmlText(inner, 'pubDate')), all = name + ' ' + text; if (!t || Date.now() - t > 10 * DAY) continue;
      const kind = /snow emergency|parking ban/i.test(all) ? 'snow-emergency' : /road|street|traffic|detour/i.test(all) && /clos|detour/i.test(all) ? 'road-closure' : /parking/i.test(all) ? 'parking' : /water main/i.test(all) ? 'water-main' : undefined; if (!kind) continue;
      out.push({ id: 'brookline-alerts:' + (plain(xmlText(inner, 'guid')) || t).toString().replace(/\W+/g, '-').slice(-60), kind, source: 'brookline-alerts', basis: 'observed', title: `Brookline: ${name}`, detail: text || undefined, lat: 42.3335, lon: -71.1209, place: 'Brookline', t, severity: kind === 'snow-emergency' ? 2 : 1, url: plain(xmlText(inner, 'link')), expires: Date.now() + 2 * HOUR, props: {} });
    }
    ctx.setEvents(out);
  },
});

export default [occupancy, events, counts, crashes, sweeping, brookline];
