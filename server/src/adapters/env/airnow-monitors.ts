import { airNowMonitors, SOURCES } from '@twinfile/feeds';
import { defineAdapter } from '../../core/adapter.ts';
import { BOUNDS, type Entity } from '../../../../shared/model.ts';
import { readings } from './_readings.ts';

const NAME: Record<string, string> = { 'PM2.5': 'PM2.5', PM10: 'PM10', OZONE: 'Ozone', NO2: 'NO2', SO2: 'SO2', CO: 'CO' };

/** Local AirNow monitors, from the public hourly files. No key. */
export default defineAdapter({
  id: 'airnow-monitors',
  intervalMs: 20 * 60e3,
  async poll(ctx) {
    const rows = await airNowMonitors({ bounds: BOUNDS, timeoutMs: 60_000 });
    const out: Entity[] = rows.map((row) => ({
      id: 'airnow-monitors:' + row.id.replace(/^airnow:/, ''), kind: 'sensor', source: 'airnow-monitors', basis: 'observed',
      label: `Air monitor, ${row.name}`, lat: row.lat, lon: row.lon, t: row.t,
      props: {
        readings: readings(row.readings.map((x) => [NAME[x.param] ?? x.param, x.value, x.unit])),
        status: row.agency || 'EPA AirNow',
        url: SOURCES.airnow.citation.url,
      },
    }));
    if (!out.length) throw new Error('no current AirNow monitors in bounds');
    ctx.setEntities(out);
  },
});
