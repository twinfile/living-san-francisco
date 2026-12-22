import { defineAdapter } from '../../core/adapter.ts';
import { inBounds, type Entity, type EntityKind } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';
import { gtfsRoutes, vehiclePositions, type GtfsRoute } from '@twinfile/feeds';

/**
 * Buses, trains and trams from any agency that publishes GTFS-realtime vehicle positions. A city lists its agencies in
 * city.json ("transit") and each becomes a feed, transit-<id>. Route names, colours and kinds come from the agency's
 * static GTFS, fetched once a day; without it vehicles are drawn as buses and labelled with the route id.
 *
 * `props.route` matches the keys tools/bake/shapes.py writes (route_id for rail, the short name for buses), so vehicles
 * follow their baked lines. An agency with a richer API of its own deserves its own feed in the city's folder.
 */
const OCC = ['EMPTY', 'MANY_SEATS_AVAILABLE', 'FEW_SEATS_AVAILABLE', 'STANDING_ROOM_ONLY', 'CRUSHED_STANDING_ROOM_ONLY', 'FULL', 'NOT_ACCEPTING_PASSENGERS'];
/** GTFS route_type, basic and extended, to the kind of vehicle drawn. */
export function kindOf(t: number | undefined): EntityKind {
  if (t == null) return 'bus';
  if (t === 0 || t === 5 || t === 12 || (t >= 900 && t < 1000)) return 'lightrail';
  if (t === 1 || (t >= 400 && t < 500)) return 'subway';
  if (t === 2 || (t >= 100 && t < 200)) return 'commuter';
  if (t === 4 || (t >= 1000 && t < 1100)) return 'ferry';
  return 'bus';
}

export default (CITY.transit ?? []).map((f) => {
  const id = 'transit-' + f.id; let routes: { at: number; r: Record<string, GtfsRoute> } | undefined;
  return defineAdapter({
    id,
    intervalMs: 15e3,
    staleAfterMs: 120e3,
    async poll(ctx) {
      const d = await vehiclePositions({ agency: f.id, timeoutMs: 12e3 }), now = Date.now();
      if (!routes || now - routes.at > 24 * 3600e3) {
        // a failed download keeps yesterday's names and is tried again in an hour
        const r = await gtfsRoutes({ agency: f.id, timeoutMs: 60e3 }).catch(() => undefined);
        routes = r ? { at: now, r } : { at: now - 23 * 3600e3, r: routes?.r ?? {} };
      }
      const out: Entity[] = [];
      for (const v of d.vehicles) {
        if (!v.vehicleId || !inBounds(v.lat, v.lon, 0.05)) continue;
        const t = v.t ?? d.t ?? now; if (now - t > 10 * 60e3) continue;
        const r = v.route ? routes?.r[v.route] : undefined, kind = kindOf(r?.type), rail = kind !== 'bus';
        const short = r?.short ?? v.route ?? '', name = r?.name || short;
        out.push({
          id: `${id}:${v.vehicleId}`, kind, source: id, basis: 'observed', label: rail ? name || f.name : short ? `${short}` : f.name,
          lat: v.lat, lon: v.lon, heading: v.bearing, speed: v.speed, t, expires: now + 90e3,
          props: {
            route: rail ? v.route : short || v.route, routeName: name || undefined, agency: f.name, vehicle: v.label ?? v.vehicleId, color: r?.color, trip: v.trip,
            occupancy: v.occupancy == null ? undefined : OCC[v.occupancy]?.toLowerCase().replace(/_/g, ' '),
          },
        });
      }
      ctx.setEntities(out);
    },
  });
});
