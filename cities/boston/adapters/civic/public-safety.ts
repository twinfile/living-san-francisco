import { alertsActive, fetchIpawsArchive, ipawsArchiveRows } from '@twinfile/feeds';
import { defineAdapter, plain, ts } from '../../../../server/src/core/adapter.ts';
import type { CityEvent } from '../../../../shared/model.ts';
import { add, blur, ckan, DAY, dayStr, HOUR, local, sentence, shortDay, soda, top, zipCentroids } from './_util.ts';

/** Only these groups are ever counted. Assault, sexual, domestic, juvenile, medical, death, drug, missing-person and
 *  investigative records are never fetched into the output at all. */
const GROUPS: [RegExp, string][] = [
  [/^LARCENY/i, 'larceny'], [/^AUTO THEFT|^MOTOR VEHICLE THEFT|STOLEN MV/i, 'vehicle theft'], [/^BURGLARY|BREAKING AND ENTERING|^B&E/i, 'break-ins'],
  [/^ROBBERY/i, 'robbery'], [/^VANDALISM|GRAFFITI|MALICIOUS|DESTRUCTION/i, 'vandalism'], [/^M\/V (ACCIDENT|- LEAVING)|CRASH|ACCIDENT|HIT AND RUN|LEAVING SCENE/i, 'traffic collisions'],
  [/FRAUD|FORGERY|COUNTERFEIT|LARCENY BY/i, 'fraud'], [/SHOPLIFT|THEFT/i, 'larceny'],
];
const group = (s: string) => /^M\/V ACCIDENT - POLICE/.test(s) ? undefined : GROUPS.find(([re]) => re.test(s))?.[1];

const DISTRICT: Record<string, string> = {
  A1: 'Downtown', A15: 'Charlestown', A7: 'East Boston', B2: 'Roxbury', B3: 'Mattapan', C6: 'South Boston', C11: 'Dorchester',
  D4: 'South End and Back Bay', D14: 'Brighton', E5: 'West Roxbury', E13: 'Jamaica Plain', E18: 'Hyde Park',
};
const CRIME = '"b973d8cb-eeb2-4e7e-99da-c92938efc9c0"';

const bpd = defineAdapter({
  id: 'boston-police-reports',
  intervalMs: 6 * HOUR,
  async poll(ctx) {
    // OCCURRED_ON_DATE is Boston wall-clock time mislabelled +00
    const rows = await ckan(ctx, `SELECT "DISTRICT" d, "OFFENSE_DESCRIPTION" o, count(*) n, max("OCCURRED_ON_DATE") m FROM ${CRIME} WHERE "OCCURRED_ON_DATE" >= '${dayStr(-8)}' AND "OCCURRED_ON_DATE" < '${dayStr(-1)}' GROUP BY 1, 2`);
    let cent = ctx.cacheGet<Record<string, [number, number]>>('centroids');
    if (!cent) {
      cent = {};
      for (const r of await ckan(ctx, `SELECT "DISTRICT" d, avg("Lat"::float) la, avg("Long"::float) lo FROM ${CRIME} WHERE "Lat" LIKE '42%' GROUP BY 1`)) cent[r.d] = [blur(+r.la), blur(+r.lo)];
      ctx.cacheSet('centroids', cent, 30 * DAY);
    }
    const by = new Map<string, { c: Map<string, number>; m: number }>();
    for (const r of rows) {
      const g = group(r.o); if (!g || !DISTRICT[r.d]) continue;
      const x = by.get(r.d) ?? { c: new Map(), m: 0 }; by.set(r.d, x);
      add(x.c, g, +r.n); x.m = Math.max(x.m, local(r.m) ?? 0);
    }
    const out: CityEvent[] = [];
    for (const [d, { c, m }] of by) {
      const n = [...c.values()].reduce((a, b) => a + b, 0), at = cent[d];
      out.push({ id: 'boston-police-reports:' + d, kind: 'crime-report', source: 'boston-police-reports', basis: 'historical', severity: 0, t: m,
        title: `${DISTRICT[d]}: ${n} property and traffic reports in the week to ${shortDay(m)}`, detail: top(c, 6), place: `${DISTRICT[d]} (${d})`,
        lat: at?.[0], lon: at?.[1], props: { count: n, district: d, approx: true } });
    }
    ctx.setEvents(out);
  },
});

const bfd = defineAdapter({
  id: 'boston-fire-incidents',
  intervalMs: 12 * HOUR,
  async poll(ctx) {
    const T = '"91a38b1f-8439-46df-ba47-a30c48845e06"';
    const rows = await ckan(ctx, `SELECT zip, neighborhood h, incident_category c, incident_description d, count(*) n, max(alarm_date) m FROM ${T} WHERE alarm_date >= '${dayStr(-8)}' AND alarm_date < '${dayStr(-1)}' AND incident_category IN ('Fire','Hazardous Situation','Rescue') GROUP BY 1,2,3,4`);
    const zips = await zipCentroids(ctx), by = new Map<string, { c: Map<string, number>; m: number; fires: number; h: string }>();
    for (const r of rows) {
      if (!zips[r.zip]) continue;
      const x = by.get(r.zip) ?? { c: new Map(), m: 0, fires: 0, h: r.h ?? 'Boston' }; by.set(r.zip, x);
      add(x.c, r.c === 'Rescue' ? 'technical rescue' : sentence(r.d ?? r.c).toLowerCase(), +r.n); if (r.c === 'Fire') x.fires += +r.n; x.m = Math.max(x.m, local(r.m) ?? 0);
    }
    ctx.setEvents([...by].map(([zip, x]): CityEvent => ({
      id: 'boston-fire-incidents:' + zip, kind: 'fire-report', source: 'boston-fire-incidents', basis: 'historical', severity: 0, t: x.m,
      title: `${x.h} ${zip}: ${x.fires ? `${x.fires} fire call${x.fires > 1 ? 's' : ''}` : 'fire department hazard calls'} in the week to ${shortDay(x.m)}`, detail: top(x.c, 5),
      place: `${x.h} ${zip}`, ...zips[zip], props: { fires: x.fires, approx: true },
    })));
  },
});

const cambridge = defineAdapter({
  id: 'cambridge-police-log',
  intervalMs: 12 * HOUR,
  async poll(ctx) {
    // narrative descriptions are deliberately not requested; the log itself runs a week or so behind
    const last = (await soda(ctx, 'data.cambridgema.gov', '3gki-wyrb', { select: 'max(date_time) as m', where: `date_time < '${dayStr(-1)}T00:00:00'` }))[0]?.m;
    const from = new Date(Date.parse(String(last).slice(0, 10)) - 7 * DAY).toISOString().slice(0, 10);
    const rows = await soda(ctx, 'data.cambridgema.gov', '3gki-wyrb', { select: 'subtype,count(*) as n,max(date_time) as m', group: 'subtype', limit: 500,
      where: `date_time > '${from}T00:00:00' AND date_time < '${dayStr(-1)}T00:00:00'` });
    const c = new Map<string, number>(); let m = 0, n = 0;
    for (const r of rows) { const g = group(String(r.subtype ?? '').toUpperCase().replace(/^TRAFFIC INVESTIGATION.*/, 'CRASH')); if (g) { add(c, g, +r.n); n += +r.n; m = Math.max(m, local(r.m) ?? 0); } }
    if (!n) { ctx.setEvents([]); return; }
    ctx.setEvents([{ id: 'cambridge-police-log:week', kind: 'crime-report', source: 'cambridge-police-log', basis: 'historical', severity: 0, t: m,
      title: `Cambridge: ${n} property and traffic police log entries in the week to ${shortDay(m)}`, detail: top(c, 6), place: 'Cambridge', lat: 42.367, lon: -71.106, props: { count: n, approx: true } }]);
  },
});

const somerville = defineAdapter({
  id: 'somerville-police-reports',
  intervalMs: 6 * HOUR,
  async poll(ctx) {
    const rows = await soda(ctx, 'data.somervillema.gov', 'aghs-hqvg', { select: 'offense,category,day_and_month,year', order: 'incnum DESC', limit: 700 });
    const day = (r: any) => { const [a, b] = String(r.day_and_month).split('/'); return local(`${r.year}-${a?.padStart(2, '0')}-${b?.padStart(2, '0')}`) ?? 0; };
    const m = Math.max(0, ...rows.map(day).filter((t) => t < Date.now() - DAY)), c = new Map<string, number>(); let n = 0;
    for (const r of rows) { if (!(day(r) > m - 7 * DAY)) continue; const g = group(String(r.offense).toUpperCase().replace(/^ALL OTHER LARCENY/, 'LARCENY')); if (g) { add(c, g); n++; } }
    ctx.setEvents(n ? [{ id: 'somerville-police-reports:week', kind: 'crime-report', source: 'somerville-police-reports', basis: 'historical', severity: 0, t: m,
      title: `Somerville: ${n} property reports in the week to ${shortDay(m)}`, detail: `${top(c, 6)}. The city publishes about a month late.`, place: 'Somerville', lat: 42.387, lon: -71.098, props: { count: n, approx: true } }] : []);
  },
});

/** Non-weather official alerts. Descriptions can name people, so only the event type, area and times are used. */
const CIVIL = /child abduction|blue alert|civil|evacuat|hazardous material|law enforcement|local area emergency|911|nuclear|radiolog|shelter|fire warning|missing|endangered|silver alert|public safety/i;
const nws = defineAdapter({
  id: 'nws-civil-alerts',
  intervalMs: 120e3,
  async poll(ctx) {
    const rows = await alertsActive({ areas: ['MA'] });
    const out: CityEvent[] = [];
    for (const a of rows) {
      if (!CIVIL.test(a.event)) continue;
      out.push({ id: 'nws-civil-alerts:' + a.id.replace(/^nws:/, ''), kind: 'emergency-alert', source: 'nws-civil-alerts', title: sentence(a.event), detail: `Issued by ${plain(a.office ?? '', 60)} for ${plain(a.area, 160)}`,
        place: plain(a.area, 80), t: a.t, start: a.start, end: a.end, expires: a.expires, severity: 3, basis: 'observed', url: a.url, props: {} });
    }
    ctx.setEvents(out);
  },
});

const COUNTY: Record<string, string> = { '025009': 'Essex', '025017': 'Middlesex', '025021': 'Norfolk', '025025': 'Suffolk', '025000': 'Massachusetts' };
const ipaws = defineAdapter({
  id: 'fema-ipaws-archive',
  intervalMs: 6 * HOUR,
  async poll(ctx) {
    const raw = await fetchIpawsArchive({
      filter: `sent gt '${new Date(Date.now() - 14 * DAY).toISOString()}'`,
      orderby: 'sent desc',
      top: 1000,
      select: 'identifier,sender,sent,status,msgType,info',
      timeoutMs: 40000,
    });
    const out: CityEvent[] = [];
    for (const a of ipawsArchiveRows(raw) as { identifier?: string; sent?: string; status?: string; msgType?: string; info?: unknown }[]) {
      const info = [a.info].flat().filter(Boolean) as { event?: string; expires?: string; area?: { geocode?: { value?: string }[] }[] }[], t = ts(a.sent); if (a.status !== 'Actual' || a.msgType === 'Cancel' || !t || t > Date.now() - DAY) continue;
      const areas = new Set<string>();
      for (const i of info) for (const ar of i.area ?? []) for (const g of ar.geocode ?? []) if (g.value && COUNTY[g.value]) areas.add(COUNTY[g.value]);
      const ev = String(info[0]?.event ?? '');
      if (!areas.size || !ev || /test|demo/i.test(ev) || /weather|flood|storm|snow|wind|tornado|marine|rip|thunder|winter/i.test(ev)) continue;
      const where = areas.has('Massachusetts') ? 'Massachusetts' : `${[...areas].join(', ')} ${areas.size > 1 ? 'counties' : 'County'}`;
      out.push({ id: 'fema-ipaws-archive:' + a.identifier, kind: 'emergency-alert', source: 'fema-ipaws-archive', title: `Past public alert: ${sentence(ev).toLowerCase()}`, detail: `Sent ${shortDay(t)} to phones and broadcasters in ${where}`,
        place: where, t, start: t, end: ts(info[0]?.expires), severity: 1, basis: 'historical', props: { msgType: a.msgType } });
    }
    ctx.setEvents(out.slice(0, 40));
  },
});
export default [bpd, bfd, cambridge, somerville, nws, ipaws];
