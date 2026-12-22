import { gbfsStations, SOURCES } from '@twinfile/feeds';
import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { BOUNDS, type Entity } from '../../../../shared/model.ts';

/** Bluebikes docks (GBFS). The feed regenerates about once a minute. */
export default defineAdapter({
  id: 'bluebikes',
  intervalMs: 60e3,
  async poll(ctx) {
    const rows = await gbfsStations({ system: 'bluebikes', bounds: BOUNDS });
    const out: Entity[] = rows.map((row) => {
      const out0 = !row.renting && !row.returning;
      return {
        id: 'bluebikes:' + row.id.replace(/^gbfs:/, ''), kind: 'bikeshare', source: 'bluebikes', label: row.name, lat: row.lat, lon: row.lon, t: row.t, basis: 'observed', expires: Date.now() + 15 * 60e3,
        props: { bikes: row.bikes, ebikes: row.ebikes, docks: row.docks, capacity: row.capacity, status: out0 ? 'Out of service' : !row.renting ? 'Returns only' : !row.returning ? 'Rentals only' : undefined, url: SOURCES.gbfs.systems.bluebikes.page },
      };
    });
    if (!out.length) throw new Error('no Bluebikes stations in feed');
    ctx.setEntities(out);
  },
});
