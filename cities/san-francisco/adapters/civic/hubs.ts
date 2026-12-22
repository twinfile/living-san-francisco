import { arcgisFeatures, SOURCES } from '@twinfile/feeds';
import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { BOUNDS, type Entity } from '../../../../shared/model.ts';

const labelOf = (row: Record<string, unknown>) => String(row.raw_name ?? row.hct_stn_nm ?? 'Mobility hub');

/** MTC regional mobility hubs, clipped to the city. */
export default defineAdapter({
  id: 'mtc-mobility-hubs',
  intervalMs: 24 * 3600e3,
  async poll(ctx) {
    const rows = (await arcgisFeatures({ source: 'mtcMobilityHubs', bounds: BOUNDS, timeoutMs: 40_000 }))
      .filter((row) => String(row.attributes.hub_type ?? '').startsWith('1.'));
    const out: Entity[] = rows.map((row) => ({
      id: 'mtc-mobility-hubs:' + row.id.replace(/^arcgis:/, ''), kind: 'station', source: 'mtc-mobility-hubs',
      basis: 'historical', label: labelOf(row.attributes), lat: row.lat, lon: row.lon, t: row.t,
      props: { hubType: row.attributes.hub_type, system: row.attributes.system_typ, station: row.attributes.hct_stn_nm, url: SOURCES.mtcMobilityHubs.citation.url },
    }));
    if (!out.length) throw new Error('no MTC mobility hubs in bounds');
    ctx.setEntities(out);
  },
});
