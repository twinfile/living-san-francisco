import { caltransClosures, SOURCES } from '@twinfile/feeds';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { BOUNDS, type CityEvent } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';

/** Caltrans District 4 lane and road closures, clipped to the city. */
export default defineAdapter({
  id: 'caltrans-lcs',
  intervalMs: 5 * 60e3,
  async poll(ctx) {
    const rows = await caltransClosures({ district: 4, tz: CITY.tz, bounds: BOUNDS, timeoutMs: 40_000, maxBytes: 20_000_000 });
    const out: CityEvent[] = rows.map((c) => {
      const closed = /full/i.test(String(c.type ?? ''));
      const road = [c.route, c.direction].filter(Boolean).join(' ');
      return {
        id: 'caltrans-lcs:' + c.closureId, kind: closed ? 'road-closure' : 'traffic', source: 'caltrans-lcs',
        title: plain(`${c.type || 'Lane'} closure${road ? ' on ' + road : ''}${c.place ? ' at ' + c.place : ''}`, 140),
        detail: plain([c.work, c.facility, c.nearby].filter(Boolean).join(' · '), 240) || undefined,
        lat: c.lat, lon: c.lon, place: c.nearby, t: c.t, start: c.start, end: c.end, severity: closed ? 2 : 1, basis: c.basis,
        url: SOURCES.caltrans.citation.url, props: { type: c.type, work: c.work, lanes: c.lanes },
      };
    });
    ctx.setEvents(out);
  },
});
