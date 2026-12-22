import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';
import { matchVenue } from '../culture/_venues.ts';
import { ckan, DAY, dayStr, fromStatePlane, HOUR, local, title } from './_util.ts';

const PERSONAL = /wedding|birthday|memorial service|funeral|reunion|shower|celebration of life|anniversary of|quincea|christening|baptism|repast|block party/i;
const clean = (s: unknown) => { const t = plain(s, 90); return t === t.toUpperCase() ? title(t) : t; };
const addr = (r: any) => title(plain(String(r.a ?? '').replace(/^(\d+)-\s+/, '$1 '), 60)).replace(/\bAv\b/, 'Ave');

/** City special event licences: dates are day-precision; located only when the address is a known venue. */
const special = defineAdapter({
  id: 'boston-special-events',
  intervalMs: 6 * HOUR,
  async poll(ctx) {
    const rows = await ckan(ctx, `SELECT "App Number" id, "App Name" n, "Location Description" l, "Street Number" sn, "Street Name" s, "Street Suffix" sx, "City" c, "Start Date and Time" a, "End Date and Time" b, "Issued Date" i, "Application Date" ap, "Status" st FROM "fb05bfda-a57e-4d97-948b-4f1949ba3c8a" WHERE "End Date and Time" >= '${dayStr(0)}' AND "Start Date and Time" <= '${dayStr(10)}' AND "Status" IN ('Open','Closed','Issued') LIMIT 300`);
    const out: CityEvent[] = [];
    for (const r of rows) {
      const start = local(r.a), last = local(r.b), t = local(r.i ?? r.ap), name = clean(r.n); if (!start || !last || !t || PERSONAL.test(name)) continue;
      const street = `${r.sn ?? ''} ${r.s ?? ''} ${/^(null|)$/.test(r.sx ?? '') ? '' : r.sx}`.trim(), v = matchVenue(`${r.s === 'City Hall' ? 'City Hall Plaza' : street}, ${r.c}`, r.c === 'Boston' ? 'boston' : undefined) ?? matchVenue(name);
      const kind = /parade|procession/i.test(name) ? 'parade' : /drone|fireworks/i.test(name) ? 'fireworks' : /market|fair/i.test(name) ? 'market' : /rally|protest|vigil/i.test(name) ? 'demonstration' : /concert|music/i.test(name) ? 'concert' : /lighting|festival|stroll|first night|rink|ferris/i.test(name) ? 'festival' : 'community';
      const long = last - start > 14 * DAY;
      out.push({ id: 'boston-special-events:' + r.id, kind, source: 'boston-special-events', title: name, detail: r.i ? 'Special event licence issued' : 'Special event licence applied for', lat: v?.lat, lon: v?.lon, place: v?.name ?? `${street}, ${r.c}`,
        t, start, end: last + DAY, expires: last + DAY, severity: !long && /parade|festival|marathon|first night|drone|lighting|5k|run\b/i.test(name) ? 1 : 0, basis: 'scheduled', props: { venue: v?.key, allDay: true } });
    }
    ctx.setEvents([...new Map(out.map((e) => [`${e.title}|${e.start}`, e])).values()].slice(0, 120));
  },
});

/** One-time entertainment licences. Applicant and manager names are never requested. */
const oneTime = defineAdapter({
  id: 'boston-one-time-entertainment',
  intervalMs: 12 * HOUR,
  async poll(ctx) {
    const rows = await ckan(ctx, `SELECT license_num id, dba_name n, address a, city c, gpsx x, gpsy y, issued i, expires e FROM "ea7f0605-ffc0-4ad4-a786-02c50b276f54" WHERE issued >= '${dayStr(-45)}' AND expires >= '${dayStr(0)}' AND status = 'Active' LIMIT 300`);
    const by = new Map<string, CityEvent>();
    for (const r of rows) {
      const p = fromStatePlane(+r.x, +r.y), t = local(r.i), end = local(r.e); if (!p || !inBounds(p.lat, p.lon) || !t || !r.n || PERSONAL.test(r.n)) continue;
      const k = `${r.n}|${r.a}`; if (by.has(k)) continue;
      by.set(k, { id: 'boston-one-time-entertainment:' + r.id, kind: 'permit', source: 'boston-one-time-entertainment', title: `One-time entertainment licence: ${clean(r.n)}`, lat: p.lat, lon: p.lon, place: `${addr(r)}, ${r.c}`, t, end: end && end + DAY,
        expires: end && end + DAY, severity: 0, basis: 'observed', props: { work: 'entertainment' } });
    }
    ctx.setEvents([...by.values()].slice(0, 120));
  },
});

/** Newly licensed restaurants, bars and shops: business name and address only. */
const business = defineAdapter({
  id: 'boston-new-businesses',
  intervalMs: 12 * HOUR,
  async poll(ctx) {
    const out: CityEvent[] = [];
    for (const r of await ckan(ctx, `SELECT property_id p, businessname n, dbaname d, address a, city c, descript k, license_add_dt_tm i, latitude la, longitude lo FROM "f1e13724-284d-478c-b8bc-ef042aa5b70b" WHERE license_add_dt_tm >= '${dayStr(-45)}' AND licstatus = 'Active' LIMIT 200`)) {
      const t = local(r.i), la = +r.la, lo = +r.lo; if (!t || !inBounds(la, lo)) continue;
      out.push({ id: `boston-new-businesses:food-${r.p}-${String(r.n).replace(/\W+/g, '').slice(0, 24)}`, kind: 'business', source: 'boston-new-businesses', title: `Food licence added: ${clean(r.d || r.n)}`, detail: plain(r.k, 60), lat: la, lon: lo, place: `${addr(r)}, ${r.c}`, t, severity: 0, basis: 'observed', props: {} });
    }
    for (const r of await ckan(ctx, `SELECT license_num id, license_category k, business_name n, dba_name d, address a, city c, gpsx x, gpsy y, issued i FROM "04dc653b-1789-4374-9669-b07df7233344" WHERE issued >= '${dayStr(-45)}' AND status = 'Active' LIMIT 200`)) {
      const t = local(r.i), p = fromStatePlane(+r.x, +r.y); if (!t || !p || !inBounds(p.lat, p.lon)) continue;
      out.push({ id: 'boston-new-businesses:' + r.id, kind: 'business', source: 'boston-new-businesses', title: `New ${String(r.k).toLowerCase()} licence: ${clean(r.d || r.n)}`, lat: p.lat, lon: p.lon, place: `${addr(r)}, ${r.c}`, t, severity: 0, basis: 'observed', props: {} });
    }
    ctx.setEvents([...new Map(out.map((e) => [e.id, e])).values()].slice(0, 200));
  },
});

/** The city's weekly food truck pitches, expanded to today and tomorrow. */
const trucks = defineAdapter({
  id: 'boston-food-trucks',
  intervalMs: 3 * HOUR,
  async poll(ctx) {
    const rows = await ckan(ctx, 'SELECT "Day" d, "Truck" n, "Location" l, "Pinpoint" p, "Hours" h, "Link" u, "x" lo, "y" la FROM "f56ce26c-d020-495a-9c6a-3f3ad41b5425"'), out: CityEvent[] = [], now = Date.now();
    const clock = (s: string, pm?: boolean) => { const m = /(\d+)(?::(\d\d))?\s*(am|pm)?/i.exec(s); if (!m) return undefined; const p = m[3] ? /pm/i.test(m[3]) : pm; return `${String((+m[1] % 12) + (p ? 12 : 0)).padStart(2, '0')}:${m[2] ?? '00'}`; };
    for (const off of [0, 1]) {
      const date = dayStr(off), wd = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(new Date(date));
      for (const r of rows) {
        const la = +r.la, lo = +r.lo, [a, b] = String(r.h ?? '').split(/\s*[-–]\s*/); if (!String(r.d ?? '').startsWith(wd) || !inBounds(la, lo) || !a || !b || !r.n) continue;
        const end = local(`${date} ${clock(b)}`), start = local(`${date} ${clock(a, /pm/i.test(b) && parseInt(a) < 8)}`); if (!start || !end || end < now - HOUR || end < start) continue;
        out.push({ id: `boston-food-trucks:${date}:${String(r.n + r.l).replace(/\W+/g, '')}:${String(r.h).replace(/\W/g, '')}`, kind: 'business', source: 'boston-food-trucks', title: `${clean(r.n)} food truck`, detail: plain(`${r.h} at ${r.l}`, 100), lat: la, lon: lo, place: plain(r.p || r.l, 60),
          t: start, start, end, expires: end + HOUR, severity: 0, basis: 'scheduled', url: /^https?:/.test(r.u ?? '') ? r.u : undefined, props: { foodtruck: true } });
      }
    }
    ctx.setEvents([...new Map(out.map((e) => [e.id, e])).values()].slice(0, 200));
  },
});
export default [special, oneTime, business, trucks];
