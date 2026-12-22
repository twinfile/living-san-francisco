import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';
import type { Entity, EntityKind } from '../../../../shared/model.ts';
import { boatKey, transitBoats } from '../../../../server/src/adapters/sea/_ais.ts';

const BASE = 'https://api-v3.mbta.com';
const KIND: Record<number, EntityKind> = { 0: 'lightrail', 1: 'subway', 2: 'commuter', 3: 'bus', 4: 'ferry' };
const SILVER = new Set(['741', '742', '743', '746', '749', '751']);
type Route = { id: string; type: number; color: string; textColor: string; name: string; dests: string[] };

/** Every MBTA vehicle: subway, trolley, commuter rail, bus, Silver Line and ferry. */
export default defineAdapter({
  id: 'mbta-vehicles',
  intervalMs: 5000,
  optional: ['MBTA_API_KEY'],
  staleAfterMs: 60e3,
  async poll(ctx) {
    const key = ctx.secret('MBTA_API_KEY'), headers: Record<string, string> = key ? { 'x-api-key': key } : {};
    let routes = ctx.cacheGet<Record<string, Route>>('routes');
    if (!routes) {
      const r = await ctx.json(`${BASE}/routes`, { headers });
      routes = {};
      for (const x of r.data) routes[x.id] = {
        id: x.id, type: x.attributes.type, color: '#' + x.attributes.color, textColor: '#' + x.attributes.text_color,
        name: x.attributes.short_name || x.attributes.long_name, dests: x.attributes.direction_destinations ?? [],
      };
      ctx.cacheSet('routes', routes, 12 * 3600e3);
    }
    // sparse fieldsets keep this ~200 kB instead of ~860 kB
    const d = await ctx.json(`${BASE}/vehicles?include=trip,stop&fields[trip]=headsign,name&fields[stop]=name`, { headers });
    const inc = new Map<string, any>((d.included ?? []).map((i: any) => [i.type + i.id, i.attributes]));
    const out: Entity[] = [];
    for (const v of d.data) {
      const a = v.attributes, rid: string | undefined = v.relationships.route?.data?.id;
      if (a.latitude == null || !rid) continue;
      const r = routes[rid]; const t = ts(a.updated_at); if (!t || Date.now() - t > 20 * 60e3) continue;
      const trip = inc.get('trip' + v.relationships.trip?.data?.id), stop = inc.get('stop' + v.relationships.stop?.data?.id);
      const silver = SILVER.has(rid), kind: EntityKind = silver ? 'silverline' : (KIND[r?.type ?? 3] ?? 'bus');
      if (kind === 'ferry' && a.label) transitBoats.set(boatKey(a.label), t);
      out.push({
        id: 'mbta-vehicles:' + v.id, kind, source: 'mbta-vehicles', basis: 'observed',
        label: `${kind === 'bus' ? 'Route ' : ''}${r?.name ?? rid}`,
        lat: a.latitude, lon: a.longitude, heading: a.bearing ?? undefined, speed: a.speed ?? undefined, t,
        expires: Date.now() + 5 * 60e3,
        props: {
          route: rid, color: silver ? '#7C878E' : (r?.color ?? '#FFC72C'), textColor: r?.textColor,
          to: trip?.headsign ?? r?.dests?.[a.direction_id] ?? undefined, train: trip?.name || undefined, vehicle: a.label,
          status: a.current_status, stop: stop?.name, occupancy: a.occupancy_status ?? undefined,
          cars: Math.max(1, a.carriages?.length || 0), dir: a.direction_id, revenue: a.revenue !== 'NON_REVENUE',
        },
      });
    }
    ctx.setEntities(out);
  },
});
