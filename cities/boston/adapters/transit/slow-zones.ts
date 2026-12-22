import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';
import type { CityEvent } from '../../../../shared/model.ts';
import { network } from './_mbta.ts';

/** Stretches of the T running slower than their own baseline, as computed nightly by TransitMatters from MBTA performance data. */
export default defineAdapter({
  id: 'transit-slow-zones',
  intervalMs: 6 * 3600e3,
  optional: ['MBTA_API_KEY'],
  async poll(ctx) {
    const d = await ctx.json<any>('https://dashboard.transitmatters.org/static/slowzones/all_slow.json'), net = await network(ctx);
    const t = ts(d.updated_on) ?? Date.now(), out: CityEvent[] = [];
    if (Date.now() - t > 7 * 86400e3) throw new Error('slow zone file is more than a week old');
    for (const z of d.data) {
      const end = ts(z.end), start = ts(z.start); if (!end || !start || t - end > 3 * 86400e3 || !(z.delay >= 8)) continue;
      const a = net.stations[net.platform[z.fr_id]], b = net.stations[net.platform[z.to_id]]; if (!a || !b) continue;
      const days = Math.round((end - start) / 86400e3), sec = Math.round(z.latest_delay ?? z.delay), line = z.color === 'Mattapan' ? 'Mattapan Line' : `${z.color} Line`;
      out.push({
        id: `transit-slow-zones:${z.fr_id}-${z.to_id}`, kind: 'transit-alert', source: 'transit-slow-zones', title: `${line}: trains about ${sec} seconds slow from ${a.name} to ${b.name}`,
        detail: `Slower than the usual ${Math.round(z.baseline)} seconds for ${days} days, according to TransitMatters.`, lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2, place: `${a.name} to ${b.name}`,
        t, start, severity: sec >= 45 ? 1 : 0, basis: 'estimated', url: 'https://dashboard.transitmatters.org/', props: { effect: 'slow zone', seconds: sec, days, path: [[a.lat, a.lon], [b.lat, b.lon]], color: net.lines[a.lines.find((l) => b.lines.includes(l)) ?? '']?.color },
      });
    }
    ctx.setEvents(out);
  },
});
