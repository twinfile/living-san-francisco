import { localDate, localTime, defineAdapter, plain, ts } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent, type Entity } from '../../../../shared/model.ts';
import { ckan } from '../civic/_util.ts';
import { blur, DAY, geocode, HOODS, HOUR, title, type P } from './_util.ts';

const DOW = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const weekday = (d = localDate()) => new Date(d + 'T12:00Z').getUTCDay();

// ---- public works -------------------------------------------------------------------------
const CITY: Record<string, string> = { 'WEST ROXBURY/ROSLINDALE': 'West Roxbury', 'SOUTH DORCHESTER/MATTAPAN': 'Dorchester', 'NORTH DORCHESTER': 'Dorchester', 'SOUTH END/BACK BAY': 'Boston', 'NORTH END/BEACON HILL': 'Boston', 'ALLSTON/BRIGHTON': 'Allston', 'BOSTON PROPER': 'Boston', 'MISSION HILL/FENWAY': 'Boston' };
const NEAR: Record<string, string> = { 'WEST ROXBURY/ROSLINDALE': 'Roslindale/West Roxbury', 'SOUTH DORCHESTER/MATTAPAN': 'Mattapan/Dorchester south', 'SOUTH END/BACK BAY': 'South End', 'NORTH END/BEACON HILL': 'West End', 'MISSION HILL/FENWAY': 'Fenway' };
const WORK: Record<string, string> = { EMERGENCY: 'Emergency utility work', SINKHOLE: 'Sinkhole repair', SERVICE: 'Utility service work', MAINTENANCE: 'Utility maintenance', CAPITAL: 'Capital project', 'TEST PITS': 'Test pits' };
const workzones = defineAdapter({
  id: 'boston-work-zones',
  intervalMs: 3 * HOUR,
  async poll(ctx) {
    const rows = await ckan(ctx, 'SELECT "Neighborhood" n,"Street" s,"Address_1" a,"Intersection" x,"Permittee" p,"Permit" id,"Project_Category" c,"Construction_Notes" k,"Work_Schedule" w,"ExpirationDate" e,"Estimated_Completion_Date" f,"Status" st,"Roadway_Plates_In_Use" pl FROM "36fcf981-e414-4891-93ea-f5905cec46fc" LIMIT 3000');
    // city lists for a street name disambiguate the many duplicate names across neighborhoods
    const spots = rows.flatMap((r) => r.a && r.s ? [{ street: `${parseInt(r.a)} ${title(r.s)}`, city: CITY[r.n] ?? title(r.n), near: HOODS[NEAR[r.n] ?? title(r.n)] }] : []);
    const find = await geocode(ctx, spots), out = new Map<string, CityEvent>(), now = Date.now(); let hidden = 0;
    for (const r of rows) {
      const city = CITY[r.n] ?? title(r.n), p = r.a ? find(`${parseInt(r.a)} ${title(r.s)}`, city) : undefined;
      if (!p) { hidden++; continue; }
      const until = localTime(r.f ?? r.e ?? ''), expires = localTime(r.e ?? ''), street = title(r.s).replace(/\bAv\b/, 'Ave'), what = WORK[r.c] ?? (/CONDUIT/.test(r.c ?? '') ? 'New conduit or main' : /SEWER|DRAIN|WATER/.test(r.c ?? '') ? 'Water and sewer work' : 'Street work');
      const id = 'boston-work-zones:' + (r.id ? r.id + '-' + r.s + (parseInt(r.a) || '') : `${r.n}-${r.s}-${r.a}`).replace(/\W+/g, '-').toLowerCase();
      out.set(id, {
        id, kind: 'construction', source: 'boston-work-zones', basis: 'scheduled', title: `${what}, ${street}`, detail: r.k ? plain(String(r.k).replace(/\s*\/?\s*(EMER|EXCA|OCCU)-\d+/g, ''), 160).replace(/^([A-Z])([A-Z ,/&'-]+)$/, (_, a, b) => a + b.toLowerCase()) : undefined,
        lat: p[0], lon: p[1], place: title(r.n), t: now - (now % DAY), end: until && until > now ? until + DAY - 1 : undefined, severity: r.c === 'EMERGENCY' || r.c === 'SINKHOLE' ? 1 : 0, expires: now + 12 * HOUR,
        props: { by: plain(r.p, 50) || undefined, hours: r.w || undefined, plates: r.pl || undefined, status: /PLATE/.test(r.st ?? '') ? 'Street plates in place' : /TOPPED|SECURED/.test(r.st ?? '') ? 'Open, surfaced to grade' : undefined, permit: expires && expires < now ? 'Expired, still listed' : undefined },
      });
    }
    if (rows.length && !out.size) throw new Error('no work zones could be located');
    // newest and most disruptive first, bounded
    const score = (e: CityEvent) => e.severity * 4 + (e.props.status === 'Street plates in place' ? 2 : 0) + (e.end ? 2 : 0) + (e.props.permit ? 0 : 1);
    ctx.setEvents([...out.values()].sort((a, b) => score(b) - score(a)).slice(0, 450));
    if (hidden) ctx.log(`${rows.length} zones listed, ${hidden} without a locatable address`);
  },
});

// ---- boston.gov ---------------------------------------------------------------------------
const J = 'https://www.boston.gov/jsonapi/node/';
const MON = 'january february march april may june july august september october november december'.split(' ');
/** Every "December 4[, 2026]" in a heading, as YYYY-MM-DD; missing years come from the next date that has one. */
function days(h: string, ref: number): string[] {
  const m = [...h.matchAll(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:,?\s+(20\d\d))?/gi)]; let y = new Date(ref).getUTCFullYear().toString();
  return m.reverse().map((x) => { y = x[3] ?? y; return `${y}-${String(MON.indexOf(x[1].toLowerCase()) + 1).padStart(2, '0')}-${x[2].padStart(2, '0')}`; }).reverse();
}
export function parseAdvisory(html: string, t: number): { hood: string; name: string; from?: string; to?: string; open: boolean; text: string[] }[] {
  const out: ReturnType<typeof parseAdvisory> = []; let hood = '', cur: (typeof out)[number] | undefined;
  for (const m of html.matchAll(/<(h[1-6]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const s = plain(m[2], 900); if (!s) continue;
    if (/^h/i.test(m[1])) { hood = title(s.replace(/[:\s]+$/, '')); cur = undefined; continue; }
    const d = days(s, t), bold = plain((/<(strong|b)\b[^>]*>([\s\S]*)<\/\1>/i.exec(m[2]) ?? [])[2], 900);
    if (m[1].toLowerCase() === 'p' && d.length && bold.length > s.length * 0.8 && s.length < 220) {
      const cut = s.search(/\s+[-–—]\s+(?=[^-–—]*(?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day|[^-–—]*\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\b|Effective)/i);
      cur = { hood, name: (cut > 0 ? s.slice(0, cut) : s).trim(), from: d[0], to: d.at(-1), open: /until further notice/i.test(s), text: [] }; out.push(cur);
    } else cur?.text.push(s);
  }
  return out;
}
const advisories = defineAdapter({
  id: 'boston-traffic-advisories',
  intervalMs: 2 * HOUR,
  async poll(ctx) {
    const d = await ctx.json(J + 'post?filter[t][condition][path]=title&filter[t][condition][operator]=STARTS_WITH&filter[t][condition][value]=Traffic%20Advisory&sort=-created&page[limit]=3&fields[node--post]=title,created,changed,body,path');
    const out = new Map<string, CityEvent>(), now = Date.now();
    for (const p of d.data ?? []) {
      const a = p.attributes, t = ts(a.changed ?? a.created); if (!t || now - t > 21 * DAY) continue;
      for (const e of parseAdvisory(a.body?.processed ?? a.body?.value ?? '', t)) {
        const start = e.from ? localTime(e.from + ' 00:00') : undefined, end = e.open || !e.to ? undefined : localTime(e.to + ' 00:00')! + DAY - 1;
        if (end ? end < now : start! < now - 400 * DAY || now - t > 9 * DAY) continue;
        const text = e.text.join(' '), closed = /\bclos(ed|ure|ing)\b/i.test(e.name + ' ' + text), key = `${e.name}-${e.from}`.toLowerCase().replace(/\W+/g, '-').slice(0, 80);
        if (out.has(key)) continue; // newest advisory wins
        const hood = Object.keys(HOODS).find((h) => e.hood.startsWith(h)), at: P | undefined = hood ? HOODS[hood] : undefined;
        out.set(key, {
          id: 'boston-traffic-advisories:' + key, kind: closed ? 'road-closure' : 'parking', source: 'boston-traffic-advisories', basis: 'scheduled', title: `${e.name}: ${closed ? 'street closures' : 'parking restrictions'}`.replace(/(closures?): street closures$/i, '$1'),
          detail: plain(text, 380) || undefined, lat: at?.[0], lon: at?.[1], place: e.hood || undefined, t, start, end, severity: closed ? 1 : 0, url: 'https://www.boston.gov' + (a.path?.alias ?? '/news'), expires: now + 8 * HOUR, props: at ? { location: 'neighborhood only' } : {},
        });
      }
    }
    ctx.setEvents([...out.values()]);
  },
});

interface Rec { value: string; end_value?: string; rrule?: string | null }
/** Does a Drupal recurring date cover today in Boston? Daily/weekly rules with BYDAY and UNTIL, which is all the city uses. */
export function covers(r: Rec | undefined, now: number): boolean {
  if (!r?.value) return false;
  const s = ts(r.value)!, e = ts(r.end_value) ?? s + DAY, today = localDate(now);
  if (!r.rrule) return localDate(s) <= today && today <= localDate(e);
  const rule = Object.fromEntries(r.rrule.replace(/^RRULE:/, '').split(';').map((x) => x.split('='))), u = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d))?/.exec(rule.UNTIL ?? '');
  if (localDate(s) > today || u && Date.UTC(+u[1], +u[2] - 1, +u[3], +(u[4] ?? 23), +(u[5] ?? 59)) < now || +(rule.INTERVAL ?? 1) > 1) return false;
  const by = rule.BYDAY ? rule.BYDAY.split(',') : rule.FREQ === 'WEEKLY' ? [['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][weekday(localDate(s))]] : undefined;
  return !by || by.includes(['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][weekday(today)]);
}
const status = defineAdapter({
  id: 'boston-city-status',
  intervalMs: 15 * 60e3,
  async poll(ctx) {
    const d = await ctx.json(J + 'status_item?page[limit]=50&fields[node--status_item]=title,field_title,field_messages,field_enabled,changed&include=field_messages');
    const inc = new Map<string, any>((d.included ?? []).map((i: any) => [i.id, i.attributes])), now = Date.now(), env: Record<string, string> = {}, out: CityEvent[] = [];
    for (const s of d.data ?? []) {
      if (!s.attributes.field_enabled) continue;
      const list = (s.relationships?.field_messages?.data ?? []).map((m: any) => inc.get(m.id)).filter((m: any) => m && m.field_enabled !== false);
      const m = list.find((x: any) => covers(x.field_recurrence, now)); if (!m) continue;
      const name = plain(s.attributes.field_title ?? s.attributes.title, 80).replace(/\s*\(translated\)/i, ''), text = plain(m.field_message?.processed ?? m.field_message?.value, 300); env[name] = text;
      const kind = /snow|parking ban/i.test(name) ? 'snow-emergency' : /street cleaning/i.test(name) ? 'street-cleaning' : /meter/i.test(name) ? 'parking' : /trash/i.test(name) ? 'public-works' : undefined;
      if (!kind || !m.field_recurrence || (kind !== 'snow-emergency' && m.field_recurrence.rrule)) continue; // the everyday message is state, not news
      out.push({ id: `boston-city-status:${kind}-${localDate(now)}`, kind, source: 'boston-city-status', basis: 'scheduled', title: kind === 'snow-emergency' ? name : `${name}: ${text.split(/(?<=\.)\s/)[0].replace(/\.$/, '').toLowerCase().slice(0, 90)}`, detail: text, t: ts(s.attributes.changed) ?? now, severity: kind === 'snow-emergency' ? 2 : 0, url: 'https://www.boston.gov/', expires: now + HOUR, props: {} });
    }
    if (!Object.keys(env).length) throw new Error('no current city status messages');
    const a = await ctx.json(J + 'emergency_alert?page[limit]=10&sort=-changed&fields[node--emergency_alert]=title,changed,field_date_range,path');
    for (const x of a.data ?? []) {
      const p = x.attributes, r = p.field_date_range, s = ts(r?.value), e = ts(r?.end_value), t = ts(p.changed) ?? now;
      if (!/snow|parking ban/i.test(p.title) || !s || s > now || (e ? e < now : now - t > 4 * DAY)) continue;
      const over = /\bend(s|ed|ing)\b|lifted/i.test(p.title);
      out.push({ id: 'boston-city-status:alert-' + x.id, kind: 'snow-emergency', source: 'boston-city-status', basis: 'observed', title: plain(p.title, 110), t, start: s, end: e, severity: over ? 1 : 3, url: 'https://www.boston.gov/managing-winter-and-snow', expires: now + HOUR, props: { status: over ? 'Ending' : 'In effect' } });
      if (!over) env['Snow emergency'] = plain(p.title, 110);
    }
    ctx.env('cityServices', { date: localDate(now), snowEmergency: !!env['Snow emergency'], ...env }, now);
    ctx.setEvents(out);
  },
});

const sweeping = defineAdapter({
  id: 'boston-street-sweeping',
  intervalMs: 6 * HOUR,
  async poll(ctx) {
    const today = localDate(), [, mo, dd] = today.split('-').map(Number), day = DOW[weekday(today)], week = Math.ceil(dd / 7);
    // ordinary routes run April through November; the North End from March through December
    const season = mo >= 4 && mo <= 11 ? 'TRUE' : mo === 3 || mo === 12 ? "dist_name = 'North End' OR year_round = 't'" : "year_round = 't'";
    const rows = await ckan(ctx, `SELECT dist_name d, start_time s, end_time e, count(*) n, count(distinct st_name) st, sum(miles::float) mi FROM "9fdbdcad-67c8-4b23-b6ec-861e77d56227" WHERE (every_day = 't' OR (${day} = 't' AND week_${week} = 't')) AND (${season}) GROUP BY 1,2,3`);
    const svc = ctx.getEnv('cityServices')?.value as any, msg = svc?.date === today ? String(svc['Street Cleaning'] ?? '') : '';
    const noDay = /daytime(?: and overnight)? street cleaning (?:is|are|has been) cancell?ed|^street cleaning (?:is|has been) cancell?ed|daytime and overnight/i.test(msg) && /cancel/i.test(msg), noNight = /overnight street cleaning (?:is|are|has been) cancell?ed|^street cleaning (?:is|has been) cancell?ed|daytime and overnight/i.test(msg) && /cancel/i.test(msg);
    const out: CityEvent[] = [], hoods = new Map<string, any[]>(); for (const r of rows) if (HOODS[r.d]) (hoods.get(r.d) ?? hoods.set(r.d, []).get(r.d)!).push(r);
    for (const [h, l] of hoods) for (const night of [false, true]) {
      const g = l.filter((r) => (+r.s.split(':')[0] < 5) === night); if (!g.length || (night ? noNight : noDay)) continue;
      const s = g.map((r) => r.s).sort()[0], e = g.map((r) => r.e).sort().at(-1), n = g.reduce((a, r) => a + +r.n, 0), mi = g.reduce((a, r) => a + +r.mi, 0);
      out.push({ id: `boston-street-sweeping:${today}-${h}-${night ? 'night' : 'day'}`.replace(/\s/g, '_'), kind: 'street-cleaning', source: 'boston-street-sweeping', basis: 'scheduled', title: `${night ? 'Overnight street' : 'Street'} sweeping, ${h}`, detail: `${n} posted block${n > 1 ? 's' : ''}, about ${mi < 10 ? mi.toFixed(1) : Math.round(mi)} miles of curb.`, lat: HOODS[h][0], lon: HOODS[h][1], place: h, t: localTime(today + ' 00:00')!, start: localTime(`${today} ${s === '00:01' ? '00:00' : s}`), end: localTime(`${today} ${e}`), severity: 0, url: 'https://www.boston.gov/departments/public-works/street-sweeping-city', expires: localTime(today + ' 00:00')! + DAY, props: { blocks: n, miles: +mi.toFixed(1) } });
    }
    ctx.setEvents(out);
  },
});

// ---- records ------------------------------------------------------------------------------
const MODE: Record<string, string> = { mv: 'Vehicle crash', bike: 'Crash involving a cyclist', ped: 'Crash involving a pedestrian' };
const crashes = defineAdapter({
  id: 'boston-crash-records',
  intervalMs: 24 * HOUR,
  async poll(ctx) {
    const rows = await ckan(ctx, `SELECT dispatch_ts t, mode_type m, street s, xstreet1 a, xstreet2 b, lat, long FROM "e4bfe397-6bfc-49c5-9367-c879fac7401d" WHERE dispatch_ts >= '${localDate(Date.now() - 75 * DAY)}' ORDER BY dispatch_ts DESC LIMIT 1200`);
    const last = rows.reduce((m, r) => (r.t > m ? r.t : m), ''); if (!last) throw new Error('no recent crash records');
    const cut = ts(last.slice(0, 10) + 'T12:00:00Z')! - 10 * DAY, out: CityEvent[] = [];
    for (const r of rows) {
      const t = localTime(r.t.slice(0, 19)), la = blur(+r.lat), lo = blur(+r.long); if (!t || t < cut || !inBounds(la, lo)) continue;
      const where = title(r.a && r.b ? `${r.a} & ${r.b}` : r.s ?? r.a ?? ''), hour = Math.floor(t / HOUR) * HOUR;
      out.push({ id: `boston-crash-records:${r.t.slice(0, 19).replace(/\D/g, '')}-${r.m}-${la}-${lo}`, kind: 'crash', source: 'boston-crash-records', basis: 'historical', title: `${MODE[r.m] ?? 'Crash'}${where ? ', ' + where : ''}`, lat: la, lon: lo, place: where || undefined, t: hour, start: hour, severity: 0, url: 'https://data.boston.gov/dataset/vision-zero-crash-records', expires: Date.now() + 2 * DAY, props: { location: 'approximate' } });
    }
    ctx.setEvents(out.slice(0, 250));
  },
});
const bikes = defineAdapter({
  id: 'boston-bike-counts',
  intervalMs: 24 * HOUR,
  async poll(ctx) {
    const rows = await ckan(ctx, `SELECT count_id c, location_name n, date d, lat, long lo, day_bikes b, day_veh v, am_bike a, pm_bike p FROM "9c3c421e-5764-4d8d-8a6c-a4d5fa4a67c9" LIMIT 6000`);
    const by = new Map<string, { r: any; t: number }>();
    for (const r of rows) {
      const m = /^(\d+)\/(\d+)\/(\d{4})/.exec(r.d ?? ''), t = m ? localTime(`${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')} 12:00`) : undefined;
      if (t && t > Date.now() - 800 * DAY && inBounds(+r.lat, +r.lo) && +r.b >= 0 && t > (by.get(r.c)?.t ?? 0)) by.set(r.c, { r, t });
    }
    ctx.setEntities([...by.values()].map(({ r, t }): Entity => ({
      id: 'boston-bike-counts:' + r.c, kind: 'sensor', source: 'boston-bike-counts', basis: 'historical', label: `Bike count, ${plain(r.n, 80)}`, lat: +r.lat, lon: +r.lo, t,
      props: { status: 'Counted ' + localDate(t), readings: [{ name: 'Bikes that day', value: +r.b, unit: '' }, { name: 'Vehicles that day', value: +r.v || 0, unit: '' }, { name: 'Morning peak bikes', value: +r.a || 0, unit: '' }, { name: 'Evening peak bikes', value: +r.p || 0, unit: '' }] },
    })));
  },
});

export default [workzones, advisories, status, sweeping, crashes, bikes];
