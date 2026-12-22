import { fill, gtfsRoutes, SOURCES, vehiclePositions, type GtfsRoute } from '@twinfile/feeds';
import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { kindOf } from '../../../../server/src/adapters/transit/gtfs-rt.ts';

const OCC = ['EMPTY', 'MANY_SEATS_AVAILABLE', 'FEW_SEATS_AVAILABLE', 'STANDING_ROOM_ONLY', 'CRUSHED_STANDING_ROOM_ONLY', 'FULL', 'NOT_ACCEPTING_PASSENGERS'];
const vehiclesUrl = (key: string) => fill(SOURCES.sf511.vehicles, { apiKey: key });
const zipUrl = (key: string) => fill(SOURCES.sf511.zip, { apiKey: key });

/** Bay Area 511 regional GTFS-realtime. The default key allows 60 requests an hour, so this polls every 90 s. */
export default defineAdapter({
  id: 'transit-511',
  intervalMs: 90e3,
  staleAfterMs: 180e3,
  requires: ['API_511_KEY'],
  async poll(ctx) {
    const key = ctx.secret('API_511_KEY'); if (!key) throw new Error('API_511_KEY is missing');
    const d = await vehiclePositions({ url: vehiclesUrl(key), timeoutMs: 12e3 }), now = Date.now();
    let routes = ctx.cacheGet<{ at: number; r: Record<string, GtfsRoute> }>('gtfs-511');
    if (!routes || now - routes.at > 24 * 3600e3) {
      const r = await gtfsRoutes({ url: zipUrl(key), timeoutMs: 60e3 }).catch(() => undefined);
      routes = r ? { at: now, r } : { at: now - 23 * 3600e3, r: routes?.r ?? {} };
      ctx.cacheSet('gtfs-511', routes, 24 * 3600e3);
    }
    const out: Entity[] = [];
    for (const v of d.vehicles) {
      if (!v.vehicleId || !inBounds(v.lat, v.lon, 0.05)) continue;
      const t = v.t ?? d.t ?? now; if (now - t > 10 * 60e3) continue;
      const r = v.route ? routes?.r[v.route] : undefined, kind = kindOf(r?.type);
      const short = r?.short ?? v.route ?? '', name = r?.name || short;
      out.push({
        id: `transit-511:${v.vehicleId}`, kind, source: 'transit-511', basis: 'observed', label: name || short || 'Bay Area transit',
        lat: v.lat, lon: v.lon, heading: v.bearing, speed: v.speed, t, expires: now + 180e3,
        props: {
          route: kind === 'bus' ? short || v.route : v.route, routeName: name || undefined, agency: '511 SF Bay', vehicle: v.label ?? v.vehicleId, color: r?.color, trip: v.trip,
          occupancy: v.occupancy == null ? undefined : OCC[v.occupancy]?.toLowerCase().replace(/_/g, ' '),
        },
      });
    }
    ctx.setEntities(out);
  },
});
