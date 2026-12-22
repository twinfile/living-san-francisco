import { holidays } from '@twinfile/feeds';
import { defineAdapter, localDate, localTime } from '../../core/adapter.ts';
import { CITY } from '../../../../shared/city.ts';
import { CENTER, type CityEvent } from '../../../../shared/model.ts';

/** Public holidays for the city's country and optional subdivision codes. */
export default defineAdapter({
  id: 'us-holidays',
  intervalMs: 12 * 3600e3,
  async poll(ctx) {
    const country = CITY.feeds?.holidays?.country ?? 'US';
    const counties = CITY.feeds?.holidays?.counties;
    const year = +localDate().slice(0, 4);
    const rows = (await Promise.all([year, year + 1].map((y) => holidays({ country, year: y, counties })))).flat();
    const now = Date.now(), out: CityEvent[] = [], seen = new Set<string>();
    for (const h of rows) {
      const title = h.localName || h.name, key = h.date + ':' + title;
      if (seen.has(key)) continue; seen.add(key);
      const start = localTime(`${h.date} 00:00`);
      if (!start || start < now - 864e5 || start > now + 400 * 864e5) continue;
      out.push({
        id: 'us-holidays:' + key, kind: 'community', source: 'us-holidays', title,
        detail: h.types.join(', ') || undefined,
        lat: CENTER.lat, lon: CENTER.lon, t: now, start, end: start + 864e5 - 1,
        severity: 0, basis: 'scheduled', url: h.citation.url, expires: start + 864e5,
        props: { types: h.types, allDay: true },
      });
    }
    ctx.setEvents(out);
  },
});
