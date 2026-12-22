import { fill, ndbcLatest, ndbcStation, SOURCES } from '@twinfile/feeds';
import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';
import type { Entity } from '../../../../shared/model.ts';

/** Sea box around the Gate and the bay, wider than the baked streets so offshore buoys still appear. */
export const SEA = { south: 37.50, west: -123.05, north: 37.95, east: -122.28 };
const SKIP = ['FTPC1']; // the Golden Gate tide gauge
const WAVE_FIRST = ['46237', '46026'];
const KEEP = new Set(['N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW', 'NNE', 'NNW', 'ENE', 'ESE', 'SSE', 'SSW', 'WNW', 'WSW', 'NM', 'CA']);
const labelOf = (name: string | undefined, station: string) => {
  const s = (name ?? `NDBC ${station}`).replace(/^\d{7} - /, '').replace(/\s+/g, ' ').trim();
  if (/^[A-Z0-9]{3,8}$/.test(s)) return s;
  return s.replace(/\b[A-Z]{2,}\b/g, (w) => KEEP.has(w) ? w : w[0] + w.slice(1).toLowerCase());
};

export default defineAdapter({
  id: 'ndbc',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const rows = await ndbcLatest({ bounds: SEA, skipIds: SKIP, maxAgeMs: 4 * 3600e3 });
    const out: Entity[] = [];
    for (const o of rows) {
      const rd = readings([
        ['Waves', o.waveM, 'm'], ['Wave period', o.periodS, 's'], ['Wave direction', o.dirDeg, '°'],
        ['Wind', o.windMps, 'm/s'], ['Gust', o.gustMps, 'm/s'], ['Wind from', o.windDir, '°'],
        ['Air', o.airTempC, '°C'], ['Water', o.waterTempC, '°C'], ['Pressure', o.pressureHpa, 'hPa'],
      ]);
      if (!rd.length) continue;
      out.push({
        id: 'ndbc:' + o.station, kind: 'buoy', source: 'ndbc', basis: 'observed', label: labelOf(o.name, o.station),
        lat: o.lat, lon: o.lon, t: o.t,
        props: { readings: rd, status: 'Station ' + o.station, url: fill(SOURCES.ndbc.stationPage, { station: o.station }, false) },
      });
    }
    if (!out.length) throw new Error('no current NDBC stations around San Francisco');
    ctx.setEntities(out);

    for (const id of WAVE_FIRST) {
      const latest = rows.find((r) => r.station === id);
      let waveM = latest?.waveM, periodS = latest?.periodS, dirDeg = latest?.dirDeg, waterTempC = latest?.waterTempC;
      let windMps = latest?.windMps, windDir = latest?.windDir, gustMps = latest?.gustMps, airTempC = latest?.airTempC, pressureHpa = latest?.pressureHpa, t = latest?.t;
      if (waveM == null) {
        const hist = await ndbcStation({ station: id, maxAgeMs: 6 * 3600e3 }).catch(() => []);
        const hit = hist.find((r) => r.waveM != null) ?? hist[0];
        if (hit) { waveM = hit.waveM ?? waveM; periodS = hit.periodS ?? periodS; dirDeg = hit.dirDeg ?? dirDeg; waterTempC = hit.waterTempC ?? waterTempC; windMps = hit.windMps ?? windMps; windDir = hit.windDir ?? windDir; gustMps = hit.gustMps ?? gustMps; airTempC = hit.airTempC ?? airTempC; pressureHpa = hit.pressureHpa ?? pressureHpa; t = hit.t; }
      }
      if (waveM == null && waterTempC == null) continue;
      ctx.env('sea', JSON.parse(JSON.stringify({
        waveM, periodS, dirDeg, waterTempC, windMps, windDir, gustMps, airTempC, pressureHpa,
        station: `NDBC ${id}`,
      })), t ?? Date.now());
      break;
    }
  },
});
