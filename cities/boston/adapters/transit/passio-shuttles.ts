import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { gtfsRoutes, vehiclePositions, type GtfsRoute } from '../../../../server/src/adapters/transit/_gtfs.ts';

/** Agencies with a public GTFS-realtime feed on Passio's server, as listed by Transitland. */
const FEEDS: { slug: string; name: string; kind: 'shuttle' | 'bus' }[] = [
  { slug: 'harvard', name: 'Harvard', kind: 'shuttle' },
  { slug: 'mit', name: 'MIT', kind: 'shuttle' },
  { slug: 'tufts', name: 'Tufts', kind: 'shuttle' },
  { slug: 'brockton', name: 'Brockton Area Transit', kind: 'bus' }, // its Ashmont route reaches Boston
];
const OCC = ['EMPTY', 'MANY_SEATS_AVAILABLE', 'FEW_SEATS_AVAILABLE', 'STANDING_ROOM_ONLY', 'CRUSHED_STANDING_ROOM_ONLY', 'FULL', 'NOT_ACCEPTING_PASSENGERS'];
const routes = new Map<string, { at: number; r: Record<string, GtfsRoute> }>();

export default defineAdapter({
  id: 'passio-shuttles',
  intervalMs: 15e3,
  staleAfterMs: 90e3,
  async poll(ctx) {
    let failed = 0, last: unknown;
    await Promise.all(FEEDS.map(async (f) => {
      const base = `https://passio3.com/${f.slug}/passioTransit/gtfs`;
      try {
        const d = vehiclePositions(await ctx.buffer(`${base}/realtime/vehiclePositions`, { timeoutMs: 12e3 })), now = Date.now();
        let rt = routes.get(f.slug);
        if (d.vehicles.length && (!rt || now - rt.at > 24 * 3600e3)) {
          const r = await ctx.buffer(`${base}/google_transit.zip`).then(gtfsRoutes).catch(() => rt?.r ?? {});
          routes.set(f.slug, rt = { at: now, r });
        }
        const out: Entity[] = [];
        for (const v of d.vehicles) {
          const t = v.t ?? d.t; if (!t || now - t > 10 * 60e3 || !inBounds(v.lat, v.lon)) continue;
          const r = rt?.r[v.route ?? '']; if (/out of service|\bOOS\b/i.test(r?.name ?? '')) continue;
          out.push({
            id: `passio-shuttles:${f.slug}:${v.id}`, kind: f.kind, source: 'passio-shuttles', label: r?.name ? `${f.name} ${r.name}` : f.kind === 'bus' ? f.name : `${f.name} shuttle`,
            lat: v.lat, lon: v.lon, heading: v.bearing, speed: v.speed, t, basis: 'observed', expires: now + 2 * 60e3,
            props: { agency: f.name, route: r?.name, color: r?.color, vehicle: v.label, occupancy: v.occupancy != null ? OCC[v.occupancy] : undefined },
          });
        }
        ctx.setEntities(out, f.slug);
      } catch (e) { failed++; last = e; }
    }));
    if (failed === FEEDS.length) throw last;
  },
});
