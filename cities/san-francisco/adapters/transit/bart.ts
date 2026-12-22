import { fetchGtfsZip, parseGtfsRoutes, parseGtfsStops, SOURCES, tripUpdates, unzip, type GtfsRoute, type GtfsStop } from '@twinfile/feeds';
import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';

const DELAY_S = 120;

function tripRoutes(zip: Uint8Array): Record<string, string> {
  const text = unzip(zip, ['trips.txt'])['trips.txt'] ?? '';
  const [head, ...lines] = text.split(/\r?\n/).filter(Boolean);
  const cols = (head ?? '').split(','), tripI = cols.indexOf('trip_id'), routeI = cols.indexOf('route_id');
  const out: Record<string, string> = {};
  if (tripI < 0 || routeI < 0) return out;
  for (const line of lines) {
    const cells = line.split(',');
    const trip = cells[tripI], route = cells[routeI];
    if (trip && route) out[trip] = route;
  }
  return out;
}

async function bartStatic(ctx: { cacheGet<T>(key: string): T | undefined; cacheSet(key: string, value: unknown, ttlMs?: number): void }) {
  const cached = ctx.cacheGet<{ at: number; stops: GtfsStop[]; routes: Record<string, GtfsRoute>; trips: Record<string, string> }>('bart-gtfs');
  if (cached && Date.now() - cached.at < 24 * 3600e3) return cached;
  const zip = await fetchGtfsZip({ agency: 'bart' });
  const next = { at: Date.now(), stops: parseGtfsStops(zip), routes: parseGtfsRoutes(zip), trips: tripRoutes(zip) };
  ctx.cacheSet('bart-gtfs', next, 24 * 3600e3);
  return next;
}

/** BART trip updates are public. Live car positions still need the 511 key. */
export default defineAdapter({
  id: 'bart-trip-updates',
  intervalMs: 60e3,
  staleAfterMs: 180e3,
  async poll(ctx) {
    const [{ stops, routes, trips }, live] = await Promise.all([bartStatic(ctx), tripUpdates({ agency: 'bart', timeoutMs: 12_000 })]);
    const byStop = new Map(stops.map((stop) => [stop.id, stop]));
    const now = Date.now(), out: CityEvent[] = [];
    for (const trip of live.trips) {
      const next = trip.stops.find((stop) => (stop.t ?? 0) >= now - 60e3) ?? trip.stops[0];
      const delay = next?.delay ?? 0;
      if (!next || delay < DELAY_S) continue;
      const stop = byStop.get(next.stop);
      if (!stop || !inBounds(stop.lat, stop.lon, 0.02)) continue;
      const routeId = trip.route ?? (trip.trip ? trips[trip.trip] : undefined);
      const route = routeId ? routes[routeId] : undefined;
      const mins = Math.round(delay / 60);
      out.push({
        id: `bart-trip-updates:${trip.trip ?? trip.id}`, kind: 'transit-alert', source: 'bart-trip-updates',
        title: `${route?.name ?? 'BART'} is ${mins} min late at ${stop.name}`,
        lat: stop.lat, lon: stop.lon, place: stop.name, t: trip.t ?? live.t ?? now,
        severity: delay >= 600 ? 2 : 1, basis: 'estimated',
        url: SOURCES.gtfs.agencies.bart?.page,
        props: { route: routeId, delayS: delay, stop: stop.id },
      });
    }
    ctx.setEvents(out);
  },
});
