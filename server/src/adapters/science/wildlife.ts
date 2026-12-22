import { ebirdObservations, inaturalistObservations } from '@twinfile/feeds';
import { defineAdapter, plain, localDate } from '../../core/adapter.ts';
import { BOUNDS, CENTER, type CityEvent, type Entity } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * iNaturalist, last 48 hours. People are excluded, positions are rounded to about 100 m, and whatever iNaturalist
 * obscured (threatened species, observer's choice) stays obscured. No observer names; photos only when CC0.
 */
const inat = defineAdapter({
  id: 'inaturalist',
  intervalMs: 15 * 60e3,
  async poll(ctx) {
    const now = Date.now();
    const rec = await inaturalistObservations({ bounds: BOUNDS, days: 2, timeoutMs: 40_000 });
    const out: Entity[] = rec.observations.map((o) => ({
      id: o.id, kind: 'wildlife', source: 'inaturalist', basis: 'observed', label: o.name,
      lat: o.obscured ? Math.round(o.lat * 10) / 10 : r3(o.lat), lon: o.obscured ? Math.round(o.lon * 10) / 10 : r3(o.lon),
      t: o.t, expires: o.t + 50 * 36e5,
      props: {
        group: o.group, species: o.species, status: o.quality === 'research' ? 'Identification confirmed' : 'Awaiting identification',
        threatened: o.threatened, obscured: o.obscured, precision: o.obscured ? 'hidden within about 20 km' : 'about 100 m',
        image: o.image, url: o.url,
      },
    }));
    ctx.setEntities(out);
    const groups: Record<string, number> = {}; for (const e of out) groups[e.props.group as string] = (groups[e.props.group as string] ?? 0) + 1;
    ctx.env('wildlife', { observations48h: rec.total, shown: out.length, groups }, out.length ? Math.max(...out.map((e) => e.t)) : now);
  },
});

const ebird = defineAdapter({
  id: 'ebird',
  intervalMs: 30 * 60e3,
  requires: ['EBIRD_API_KEY'],
  async poll(ctx) {
    const rows = await ebirdObservations({ at: CENTER, tz: CITY.tz, apiKey: ctx.secret('EBIRD_API_KEY')!, bounds: BOUNDS, distKm: 30, backDays: 2, maxResults: 400 });
    const out: Entity[] = [], ev: CityEvent[] = [];
    for (const o of rows) {
      out.push({
        id: o.id, kind: 'wildlife', source: 'ebird', basis: 'observed', label: o.name, lat: o.lat, lon: o.lon, t: o.t, expires: o.t + 50 * 36e5,
        props: { group: 'Bird', species: o.species, count: o.count, place: o.place ? plain(o.place, 60) : undefined, notable: o.notable, url: o.url },
      });
      if (o.notable && !ev.some((x) => x.props.species === o.species)) {
        ev.push({
          id: `ebird:rare-${(o.species ?? o.name).replace(/\s+/g, '-')}-${localDate(o.t)}`, kind: 'wildlife', source: 'ebird',
          title: `Rare bird: ${o.name} at ${plain(o.place ?? '', 50)}`, lat: o.lat, lon: o.lon, place: o.place ? plain(o.place, 60) : undefined,
          t: o.t, severity: 1, basis: 'observed', expires: o.t + 2 * 864e5, url: o.url, props: { species: o.species },
        });
      }
    }
    ctx.setEntities(out.slice(0, 400)); ctx.setEvents(ev.slice(0, 30));
  },
});

export default [inat, ebird];
