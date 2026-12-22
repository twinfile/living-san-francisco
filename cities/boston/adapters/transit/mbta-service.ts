import { defineAdapter, plain, ts } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent, type Entity } from '../../../../shared/model.ts';
import { mbta, network } from './_mbta.ts';

const ACCESS = new Set(['ELEVATOR_CLOSURE', 'ESCALATOR_CLOSURE', 'ACCESS_ISSUE']);
const nice = (s: string) => s.toLowerCase().replace(/_/g, ' ');

/** MBTA sev is 0..10; rail problems outrank bus ones, and long-planned work is not news. */
function severity(effect: string, sev: number, rail: boolean, start: number | undefined): CityEvent['severity'] {
  if (effect === 'DELAY') return rail ? (sev >= 8 ? 3 : sev >= 5 ? 2 : sev >= 3 ? 1 : 0) : sev >= 7 ? 1 : 0;
  if (effect === 'ELEVATOR_CLOSURE') return 1;
  if (effect === 'ESCALATOR_CLOSURE') return 0;
  const fresh = start == null || Date.now() - start < 3 * 86400e3;
  if (rail && effect === 'SUSPENSION') return fresh ? 3 : 2;
  if (rail && (effect === 'SHUTTLE' || effect === 'STATION_CLOSURE' || effect === 'CANCELLATION')) return fresh ? 2 : 1;
  return sev >= 7 && rail && fresh ? 1 : 0;
}

/** Long notices are cut at the end of their first sentence. */
const headline = (h: string) => { const s = plain(h, 400); return s.length <= 140 ? s : plain(/^.{30,160}?[.!?](?=\s)/.exec(s)?.[0] ?? s, 160).replace(/\.$/, ''); };

export default defineAdapter([
  {
    id: 'mbta-alerts',
    intervalMs: 60e3,
    optional: ['MBTA_API_KEY'],
    async poll(ctx) {
      const net = await network(ctx);
      const d = await mbta(ctx, '/alerts?filter[activity]=ALL&filter[datetime]=NOW&fields[alert]=effect,cause,severity,header,service_effect,timeframe,active_period,informed_entity,lifecycle,created_at,updated_at,url');
      // coordinates for street stops are looked up a few dozen at a time and remembered
      const street: Record<string, [number, number, string]> = ctx.cacheGet('stops') ?? {};
      const picked = d.data.map((x: any) => (x.attributes.informed_entity ?? []).map((e: any) => e.stop).filter(Boolean) as string[]) as string[][];
      const unknown = [...new Set(picked.filter((s) => s.length && !s.some((i) => net.stations[i] || street[i])).map((s) => s[0]))].slice(0, 40);
      if (unknown.length) {
        const s = await mbta(ctx, `/stops?filter[id]=${unknown.join(',')}&fields[stop]=name,latitude,longitude`);
        for (const id of unknown) street[id] ??= [NaN, NaN, ''];
        for (const x of s.data) if (x.attributes.latitude != null) street[x.id] = [x.attributes.latitude, x.attributes.longitude, x.attributes.name];
        ctx.cacheSet('stops', street, 14 * 86400e3);
      }
      const out: CityEvent[] = [];
      d.data.forEach((x: any, i: number) => {
        const a = x.attributes, ents: any[] = a.informed_entity ?? [], stops = picked[i];
        const routes = [...new Set(ents.map((e) => e.route).filter(Boolean) as string[])], rail = ents.some((e) => e.route_type != null && e.route_type !== 3) || routes.some((r) => net.lines[r]);
        const st = stops.map((s) => net.stations[s]).find(Boolean), bus = stops.map((s) => street[s]).find((s) => s && Number.isFinite(s[0]));
        const at = st ? { lat: st.lat, lon: st.lon, place: st.name } : bus ? { lat: bus[0], lon: bus[1], place: bus[2] } : {};
        if ('lat' in at && !inBounds(at.lat!, at.lon!, 0.05)) return;
        const now = Date.now(), period = (a.active_period ?? []).find((p: any) => (ts(p.start) ?? 0) <= now && (ts(p.end) ?? Infinity) >= now) ?? a.active_period?.[0];
        const start = ts(period?.start), end = ts(period?.end), access = ACCESS.has(a.effect), line = routes.map((r) => net.lines[r]).find(Boolean);
        out.push({
          id: 'mbta-alerts:' + x.id, kind: access ? 'elevator-outage' : 'transit-alert', source: 'mbta-alerts', title: headline(a.header),
          detail: [a.service_effect && plain(a.service_effect, 120), a.timeframe, a.cause && a.cause !== 'UNKNOWN_CAUSE' ? `Cause: ${nice(a.cause)}` : ''].filter(Boolean).join(' · ') || undefined,
          ...at, t: ts(a.created_at) ?? now, start, end, severity: severity(a.effect, a.severity ?? 0, rail, start), basis: 'observed', url: a.url ?? undefined, expires: now + 10 * 60e3,
          props: {
            effect: nice(a.effect), routes: routes.slice(0, 12), color: line?.color, stops: [...new Set(stops.filter((s) => s.startsWith('place-')))].slice(0, 30),
            updated: ts(a.updated_at), lifecycle: a.lifecycle ? nice(a.lifecycle) : undefined, accessibility: access || undefined,
          },
        });
      });
      ctx.setEvents(out);
    },
  },
  {
    id: 'mbta-stations',
    intervalMs: 3 * 3600e3,
    optional: ['MBTA_API_KEY'],
    async poll(ctx) {
      const net = await network(ctx), out: Entity[] = [];
      for (const s of Object.values(net.stations)) {
        if (!inBounds(s.lat, s.lon)) continue;
        const ls = s.lines.map((l) => net.lines[l]);
        out.push({
          id: 'mbta-stations:' + s.id, kind: 'station', source: 'mbta-stations', label: s.name, lat: s.lat, lon: s.lon, t: net.at, basis: 'observed',
          props: {
            stopId: s.id, lines: s.lines, names: ls.map((l) => l.name), colors: [...new Set(ls.map((l) => l.color))], color: ls[0]?.color,
            modes: [...new Set(ls.map((l) => l.type))], accessible: s.accessible, town: s.town,
          },
        });
      }
      ctx.setEntities(out);
    },
  },
]);
