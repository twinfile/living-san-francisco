import { fetchJson, SOURCES, withQuery } from '@twinfile/feeds';
import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';
import type { CityEvent } from '../../../../shared/model.ts';
import { clock, day, sunEl } from '../../../../server/src/adapters/science/sky.ts';

// What the sky means from Boston in particular. Satellites, the Moon and planets, asteroids and space weather are engine feeds.

/** Only launches a Bostonian could plausibly see: Wallops, and the Cape when it climbs the coast. */
export default defineAdapter({
  id: 'launch-library',
  intervalMs: 2 * 3600e3, // free tier: 15 requests an hour
  async poll(ctx) {
    const d = await fetchJson(withQuery(SOURCES.launchLibrary.upcoming, { limit: 30, mode: 'normal' }), { timeoutMs: 40000 }) as { results?: any[] }, now = Date.now(), ev: CityEvent[] = [];
    for (const l of d.results ?? []) {
      const loc = String(l.pad?.location?.name ?? ''), net = ts(l.net), precise = /Second|Minute|Hour/.test(l.net_precision?.name ?? ''); if (!net || net < now - 2 * 36e5 || net > now + 14 * 864e5 || !precise) continue;
      const wallops = /Wallops/.test(loc), cape = /Cape Canaveral|Kennedy/.test(loc); if (!wallops && !cape) continue;
      const night = sunEl(net + 5 * 60e3), name = String(l.name).replace(/\s*\|\s*/, ': ');
      ev.push({
        id: 'launch-library:' + l.id, kind: 'launch', source: 'launch-library', title: `${name} from ${wallops ? 'Wallops Island' : 'Cape Canaveral'}, ${day(net)} ${clock(net)}`,
        detail: wallops ? 'Wallops launches climb out over the Atlantic and can be seen low in the south from Boston in a dark, clear sky.' : `Seen from Boston only when the rocket flies up the coast${night < -4 && night > -20 ? '; the twilight timing would favour it' : ''}. Orbit: ${l.mission?.orbit?.name ?? 'not published'}.`,
        t: ts(l.last_updated) ?? now, start: ts(l.window_start) ?? net, end: Math.max(ts(l.window_end) ?? 0, net + 15 * 60e3), severity: wallops && night < 0 && net - now < 2 * 864e5 ? 1 : 0, basis: 'scheduled', url: 'https://thespacedevs.com/', expires: net + 3 * 36e5,
        props: { status: l.status?.abbrev, net, sunElevationBoston: Math.round(night), orbit: l.mission?.orbit?.abbrev },
      });
    }
    ctx.setEvents(ev);
  },
});
