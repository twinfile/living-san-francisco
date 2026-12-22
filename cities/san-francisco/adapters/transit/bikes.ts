import { gbfsStations, SOURCES } from '@twinfile/feeds';
import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { BOUNDS, type Entity } from '../../../../shared/model.ts';

/** Bay Wheels docks (GBFS 2.3), from the catalogued Lyft Bay Area feed. */
export default defineAdapter({
  id: 'bay-wheels',
  intervalMs: 60e3,
  async poll(ctx) {
    const rows = await gbfsStations({ system: 'bayWheels', bounds: BOUNDS });
    const out: Entity[] = rows.map((row) => {
      const out0 = !row.renting && !row.returning;
      return {
        id: 'bay-wheels:' + row.id.replace(/^gbfs:/, ''), kind: 'bikeshare', source: 'bay-wheels', label: row.name, lat: row.lat, lon: row.lon, t: row.t, basis: 'observed', expires: Date.now() + 15 * 60e3,
        props: { bikes: row.bikes, ebikes: row.ebikes, docks: row.docks, status: out0 ? 'Out of service' : !row.renting ? 'Returns only' : !row.returning ? 'Rentals only' : undefined, url: SOURCES.gbfs.systems.bayWheels.page },
      };
    });
    if (!out.length) throw new Error('no Bay Wheels stations in bounds');
    ctx.setEntities(out);
  },
});
