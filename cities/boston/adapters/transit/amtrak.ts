import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';

const DIR: Record<string, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };

/**
 * Amtrak trains via Amtraker. Amtraker asks for attribution, and its published usage note says map displays of train
 * locations should send people to Amtraker.com instead, so this stays off until whoever runs the site has cleared it.
 */
export default defineAdapter({
  id: 'amtrak',
  intervalMs: 60e3,
  requires: ['AMTRAKER_PERMISSION'],
  async poll(ctx) {
    const d = await ctx.json<Record<string, any[]>>('https://api-v3.amtraker.com/v3/trains'), out: Entity[] = [], now = Date.now();
    for (const x of Object.values(d).flat()) {
      if (x.providerShort !== 'AMTK' || x.lat == null || !inBounds(x.lat, x.lon, 0.3) || x.trainState === 'Completed') continue;
      // trains waiting to leave carry their departure time here, which can be in the future
      const t = Math.min(ts(x.lastValTS) ?? 0, now); if (now - t > 45 * 60e3) continue;
      const next = (x.stations ?? []).find((s: any) => s.code === x.eventCode), late = next ? Math.round(((ts(next.arr) ?? 0) - (ts(next.schArr) ?? 0)) / 60e3) : 0;
      out.push({
        id: 'amtrak:' + x.trainID, kind: 'amtrak', source: 'amtrak', label: `${x.routeName} ${x.trainNum}`, lat: x.lat, lon: x.lon, heading: DIR[x.heading],
        speed: x.velocity != null ? +(x.velocity * 0.44704).toFixed(1) : undefined, t, basis: 'observed', expires: now + 10 * 60e3,
        props: {
          route: x.routeName, train: x.trainNum, to: x.destName, stop: next?.name, color: '#1C5F8A', url: `https://amtraker.com/trains/${x.trainNum}`,
          status: x.trainState === 'Predeparture' ? 'Not yet departed' : next && next.arr && next.schArr ? (late >= 5 ? `${late} min late` : 'On time') : undefined,
        },
      });
    }
    ctx.setEntities(out);
  },
});
