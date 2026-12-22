import { safecastAir } from '@twinfile/feeds';
import { defineAdapter } from '../../core/adapter.ts';
import { CITY } from '../../../../shared/city.ts';
import { CENTER, type Entity } from '../../../../shared/model.ts';
import { readings } from './_readings.ts';

const PM: Record<string, string> = {
  pms_pm02_5: 'PM2.5', opc_pm02_5: 'PM2.5', pm02_5: 'PM2.5',
  pms_pm01_0: 'PM1.0', opc_pm01_0: 'PM1.0', pm01_0: 'PM1.0',
  pms_pm10_0: 'PM10', opc_pm10_0: 'PM10', pm10_0: 'PM10',
};

/** Safecast Air and Airnote PM. Draw a pin only when a reading inside the city is recent. */
export default defineAdapter({
  id: 'safecast-air',
  intervalMs: 30 * 60e3,
  async poll(ctx) {
    const rows = await safecastAir({ at: CENTER, bounds: CITY.bounds, timeoutMs: 60_000 });
    const out: Entity[] = rows.map((x) => ({
      id: x.id, kind: 'sensor', source: 'safecast-air', basis: 'observed',
      label: 'Safecast air', lat: x.lat, lon: x.lon, t: x.t, expires: Date.now() + 2 * 3600e3,
      props: { readings: readings([[PM[x.parameter] ?? 'PM2.5', x.value, x.unit]]), url: x.citation.url },
    }));
    ctx.setEntities(out);
  },
});
