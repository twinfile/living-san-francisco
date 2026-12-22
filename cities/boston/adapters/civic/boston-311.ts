import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';
import { blur, DAY, HOUR, street, soda, local, sentenceCase } from './_util.ts';

/** Anything touching a vulnerable person, a health matter or a named individual is dropped. */
export const SENSITIVE = /needle|syringe|encamp|outreach|unshelter|homeless|human|overdose|drug|medical|health|loiter|panhandl|noise|animal|dog|elder|disab|bedbug|discriminat|employee|police|tenant|heat|no utilities|squalid|breathe|rental|housing/i;
/** Public infrastructure: safe to show at the reported spot. Everything else is rounded to ~100 m without a street. */
const TOPIC: [RegExp, string, 0 | 1][] = [
  [/wire|electrical/i, 'wires', 1], [/flood|catch ?basin|drain|water|sewer|hydrant|sinkhole/i, 'water', 1],
  [/fallen tree|tree emergency|branches|tree/i, 'tree', 0], [/street ?light/i, 'light', 0], [/signal/i, 'signal', 1],
  [/pothole|road|pavement/i, 'pothole', 0], [/snow|ice|plow/i, 'snow', 0], [/sidewalk|crosswalk|curb|marking/i, 'sidewalk', 0],
  [/\bsign\b|signs/i, 'sign', 0], [/bike|bicycle/i, 'bike', 0], [/litter|trash|dump|debris|waste|receptacle|recycl/i, 'litter', 0], [/park|playground|bench/i, 'park', 0],
];
const PRIVATE = /parking|rat|rodent|pest|unsanitary|permit|residential|improper|too early|early|missed|illegal|violation|abandoned|private/i;
export function classify(service: string) {
  const hit = PRIVATE.test(service) ? undefined : TOPIC.find(([re]) => re.test(service));
  return { topic: hit?.[1] ?? 'other', exact: !!hit, severity: /fallen tree|knock ?down|tree emergency|flood|sinkhole|main break/i.test(service) ? 1 as const : (hit?.[2] ?? 0) };
}
export function event311(source: string, city: string, r: { id: string; service: string; t: number; status: string; address?: string; area?: string; lat: number; lon: number }): CityEvent | null {
  if (!r.service || /^other\b/i.test(r.service) || SENSITIVE.test(r.service) || !inBounds(r.lat, r.lon)) return null;
  const c = classify(r.service), st = c.exact ? street(r.address) : '', area = r.area || city;
  return {
    id: `${source}:${r.id}`, kind: '311', source, title: `${sentenceCase(r.service)}${st ? ': ' + st : ''}`,
    detail: `Reported to ${city} 311, ${r.status}`, lat: c.exact ? r.lat : blur(r.lat), lon: c.exact ? r.lon : blur(r.lon),
    place: st ? `${st}, ${area}` : area, t: r.t, start: r.t, severity: r.status === 'closed' ? 0 : c.severity, basis: 'observed',
    expires: r.t + 26 * HOUR, props: { topic: c.topic, status: r.status, approx: c.exact ? undefined : true },
  };
}

const seen = new Map<string, any>();
const boston = defineAdapter({
  id: 'boston-311',
  intervalMs: 180e3,
  async poll(ctx) {
    const since = Date.now() - DAY, start = new Date(Math.floor(since / 6e4) * 6e4).toISOString().replace('.000', '');
    const first = seen.size === 0;
    // newest-updated first; a day is roughly 5-8 pages, after that the first page or two is enough
    for (let page = 1; page <= (first ? 10 : 2); page++) {
      const d = await ctx.json<any[]>(`https://311.boston.gov/open311/v2/requests.json?per_page=100&page=${page}&start_date=${start}`);
      for (const r of d) seen.set(r.service_request_id, r);
      if (d.length < 100) break;
      await new Promise((ok) => setTimeout(ok, 1500));
    }
    const out: CityEvent[] = [];
    for (const [id, r] of seen) {
      const t = ts(r.requested_datetime);
      if (!t || t < since) { seen.delete(id); continue; }
      if (r.lat == null || r.long == null) continue;
      const parts = String(r.address ?? '').split(','), area = parts.length >= 3 ? parts[parts.length - 2].trim() : undefined;
      const e = event311('boston-311', 'Boston', { id, service: r.service_name, t, status: r.status, address: r.address, area: area && !/\d/.test(area) ? area : undefined, lat: +r.lat, lon: +r.long });
      if (e) out.push(e);
    }
    out.sort((a, b) => b.t - a.t);
    ctx.setEvents(out.slice(0, 800));
  },
});

/** Cambridge publishes its SeeClickFix queue to Socrata (PDDL) once a day. */
const cambridge = defineAdapter({
  id: 'cambridge-311',
  intervalMs: 3600e3,
  async poll(ctx) {
    const rows = await soda(ctx, 'data.cambridgema.gov', '2z9k-mv9g', {
      select: 'ticket_id,issue_category,ticket_status,ticket_created_date_time,address,lat,lng', order: 'ticket_created_date_time DESC', limit: 250 });
    const since = Date.now() - 48 * HOUR, out: CityEvent[] = [];
    for (const r of rows) {
      const t = local(r.ticket_created_date_time); if (!t || t < since || !r.lat) continue;
      const e = event311('cambridge-311', 'Cambridge', { id: r.ticket_id, service: r.issue_category, t, status: String(r.ticket_status).toLowerCase(), address: r.address, lat: +r.lat, lon: +r.lng });
      if (e) out.push({ ...e, expires: t + 60 * HOUR });
    }
    ctx.setEvents(out);
  },
});

/** Somerville removes locations, so this is one city-wide summary of the latest published day. */
const somerville = defineAdapter({
  id: 'somerville-311',
  intervalMs: 6 * 3600e3,
  async poll(ctx) {
    const rows = await soda(ctx, 'data.somervillema.gov', '4pyi-uqq6', { select: 'date_created,type,classification', order: 'date_created DESC', limit: 600 });
    const newest = local(rows[0]?.date_created); if (!newest) throw new Error('no rows');
    const c = new Map<string, number>(); let n = 0;
    for (const r of rows) {
      const t = local(r.date_created); if (!t || t < newest - DAY || /^information$/i.test(r.classification)) continue;
      n++; if (!SENSITIVE.test(r.type)) c.set(r.type, (c.get(r.type) ?? 0) + 1);
    }
    const top = [...c].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k.toLowerCase()} ${v}`).join(', ');
    ctx.setEvents(n ? [{ id: 'somerville-311:day', kind: '311', source: 'somerville-311', title: `Somerville 311: ${n} service requests in a day`, detail: top && `Most common: ${top}`,
      place: 'Somerville', t: newest, severity: 0, basis: 'historical', props: { count: n } }] : []);
  },
});
export default [boston, cambridge, somerville];
