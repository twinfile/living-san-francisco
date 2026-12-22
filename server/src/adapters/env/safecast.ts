import { radiation } from '@twinfile/feeds';
import { defineAdapter } from '../../core/adapter.ts';
import { CITY } from '../../../../shared/city.ts';
import { CENTER, type Entity } from '../../../../shared/model.ts';
import { readings } from './_readings.ts';

/** Safecast radiation. Draw a pin only when a reading inside the city is recent. */
export default defineAdapter({
  id: 'safecast',
  intervalMs: 30 * 60e3,
  async poll(ctx) {
    const rows = await radiation({ at: CENTER, bounds: CITY.bounds });
    const out: Entity[] = rows.map((x) => ({
      id: x.id, kind: 'sensor', source: 'safecast', basis: 'observed',
      label: 'Safecast radiation', lat: x.lat, lon: x.lon, t: x.t, expires: Date.now() + 2 * 3600e3,
      props: { readings: readings([['Radiation', x.value, x.unit]]), url: x.citation.url },
    }));
    ctx.setEntities(out);
  },
});
