import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';
import { emit, type Raw } from './_events.ts';
import type { EventKind } from '../../../../shared/model.ts';

const iso = (d: number) => new Date(Date.now() + d * 86400e3).toISOString().slice(0, 19);
/** Ticketmaster Discovery v2: free key, 5,000 calls/day. */
const tm = defineAdapter({
  id: 'ticketmaster', intervalMs: 3600e3, requires: ['TICKETMASTER_API_KEY'],
  async poll(ctx) {
    const raws: Raw[] = [], K: Record<string, EventKind> = { Music: 'concert', 'Arts & Theatre': 'theater', Sports: 'sports', Film: 'film', Miscellaneous: 'community' };
    for (let page = 0; page < 2; page++) {
      const d = await ctx.json(`https://app.ticketmaster.com/discovery/v2/events.json?apikey=${encodeURIComponent(ctx.secret('TICKETMASTER_API_KEY')!)}&latlong=42.3554,-71.0605&radius=15&unit=miles&size=100&page=${page}&sort=date,asc&startDateTime=${iso(-0.25)}Z&endDateTime=${iso(7)}Z`);
      for (const e of d._embedded?.events ?? []) {
        const v = e._embedded?.venues?.[0], code = e.dates?.status?.code;
        raws.push({ id: e.id, title: e.name, start: ts(e.dates?.start?.dateTime), where: v?.name, city: v?.city?.name, lat: +v?.location?.latitude || undefined, lon: +v?.location?.longitude || undefined, url: e.url, kind: K[e.classifications?.[0]?.segment?.name] ?? 'community', cancelled: /cancel|postpone/.test(code ?? ''), severity: 1 });
      }
      if (!(d.page?.totalPages > page + 1)) break;
    }
    emit(ctx, 'ticketmaster', raws, { kind: 'concert', requirePlace: true });
  },
});
const sg = defineAdapter({
  id: 'seatgeek', intervalMs: 3600e3, requires: ['SEATGEEK_CLIENT_ID'],
  async poll(ctx) {
    const d = await ctx.json(`https://api.seatgeek.com/2/events?client_id=${encodeURIComponent(ctx.secret('SEATGEEK_CLIENT_ID')!)}&lat=42.3554&lon=-71.0605&range=15mi&per_page=150&sort=datetime_utc.asc&datetime_utc.gte=${iso(-0.25)}&datetime_utc.lte=${iso(7)}`);
    emit(ctx, 'seatgeek', (d.events ?? []).map((e: any): Raw => ({ id: e.id, title: e.short_title ?? e.title, start: e.time_tbd ? undefined : ts(e.datetime_utc + 'Z'), where: e.venue?.name, city: e.venue?.city, lat: e.venue?.location?.lat, lon: e.venue?.location?.lon, url: e.url, severity: 1,
      kind: /concert|music/.test(e.type) ? 'concert' : /theater|comedy|dance|broadway/.test(e.type) ? 'theater' : /sports|nba|nhl|mlb|ncaa|hockey|soccer|basketball/.test(e.type) ? 'sports' : undefined })), { kind: 'concert', requirePlace: true });
  },
});
const phq = defineAdapter({
  id: 'predicthq', intervalMs: 6 * 3600e3, requires: ['PREDICTHQ_TOKEN'],
  async poll(ctx) {
    const d = await ctx.json(`https://api.predicthq.com/v1/events/?within=15mi@42.3554,-71.0605&active.gte=${iso(0).slice(0, 10)}&active.lte=${iso(7).slice(0, 10)}&category=community,concerts,conferences,expos,festivals,performing-arts,sports&limit=150&sort=start`, { headers: { authorization: `Bearer ${ctx.secret('PREDICTHQ_TOKEN')}` } });
    const K: Record<string, EventKind> = { concerts: 'concert', 'performing-arts': 'theater', festivals: 'festival', sports: 'sports', conferences: 'lecture', expos: 'community', community: 'community' };
    emit(ctx, 'predicthq', (d.results ?? []).map((e: any): Raw => ({ id: e.id, title: e.title, start: ts(e.start), end: ts(e.end), t: ts(e.updated), kind: K[e.category], lat: e.location?.[1], lon: e.location?.[0], where: e.entities?.find((x: any) => x.type === 'venue')?.name, props: { attendance: e.phq_attendance ?? undefined } })), { kind: 'community', requirePlace: true });
  },
});
export default [tm, sg, phq];
