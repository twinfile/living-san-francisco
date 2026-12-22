import { airNowAreas, airQuality, climateHistory, climateNormals, radarAgeMs, radarComposite, weatherForecast } from '@twinfile/feeds';
import { defineAdapter, localDate, localTime } from '../../core/adapter.ts';
import { BOUNDS, CENTER } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';

const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)) as T;
const weather = CITY.feeds?.weather ?? {};

const forecast = defineAdapter({
  id: 'weather-forecast',
  intervalMs: 30 * 60e3,
  async poll(ctx) {
    const now = Date.now();
    const rec = await weatherForecast({ at: CENTER, tz: CITY.tz, hours: 48, pastDays: 10, forecastDays: 4 });
    const hourly = rec.hourly.map((h) => clean({
      t: h.t, tempC: h.tempC, cloud: h.cloud, precipMmH: h.precipMmH, snowMmH: h.snowMmH,
      windMps: h.windMps, windDir: h.windDir, wx: h.wx, pop: h.pop,
    }));
    const days = new Map<string, any>();
    for (const day of rec.daily) {
      if (day.date >= localDate(now)) continue;
      days.set(day.date, { date: day.date, minC: day.minC, maxC: day.maxC, precipMm: day.precipMm, snowMm: day.snowMm, source: 'Open-Meteo' });
    }
    let climate: string | undefined;
    const station = weather.climateStation ?? weather.station;
    if (station) {
      try {
        const rows = await climateHistory({ station, startDate: localDate(now - 10 * 864e5), endDate: localDate(now - 864e5) });
        for (const row of rows) {
          days.set(row.date, { ...days.get(row.date), date: row.date, minC: row.minC, maxC: row.maxC, precipMm: row.precipMm, snowMm: row.snowMm, snowDepthMm: row.snowDepthMm, trace: row.trace, source: `NWS climate record, ${weather.climateLabel ?? station}` });
        }
        if (rows.length) climate = 'RCC-ACIS ' + station;
      } catch (e: any) { ctx.log('climate record unavailable: ' + e.message); }
    }
    ctx.env('forecast', { hourly, historyDays: [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-10), sources: ['Open-Meteo', climate].filter(Boolean) }, rec.t, rec.basis);
  },
});

const normals = defineAdapter({
  id: 'climate-normals',
  intervalMs: 12 * 3600e3,
  async poll(ctx) {
    const station = weather.normalsStation; if (!station) return;
    const day = localDate();
    const rec = await climateNormals({ station, date: day, recordsFromYear: weather.recordsFromYear ?? 1890, timeoutMs: 40_000 });
    ctx.env('normals', clean({
      date: rec.date, station: weather.normalsLabel ?? station, highC: rec.highC, lowC: rec.lowC,
      precipMm: rec.precipMm, snowMm: rec.snowMm,
      recordHighC: rec.recordHighC, recordHighYear: rec.recordHighYear, recordLowC: rec.recordLowC, recordLowYear: rec.recordLowYear,
      recordSnowMm: rec.recordSnowMm, recordSnowYear: rec.recordSnowYear,
    }), localTime(day + ' 00:00')!, 'historical');
  },
});

const air = defineAdapter({
  id: 'air-quality',
  intervalMs: 20 * 60e3,
  async poll(ctx) {
    const rec = await airQuality({ at: CENTER, tz: CITY.tz });
    const cat = (a: number) => ['Good', 'Moderate', 'Unhealthy for sensitive groups', 'Unhealthy', 'Very unhealthy', 'Hazardous'][a <= 50 ? 0 : a <= 100 ? 1 : a <= 150 ? 2 : a <= 200 ? 3 : a <= 300 ? 4 : 5];
    let stations: { name: string; pollutant: string; aqi: number; category: string; t: number }[] = [], source = 'CAMS model via Open-Meteo', basis: 'observed' | 'estimated' = 'estimated', t = rec.t;
    const airnow = weather.airnow;
    if (airnow) {
      let rows = ctx.cacheGet<typeof stations>('airnow');
      if (!rows) {
        try {
          rows = (await airNowAreas({ state: airnow.state, areas: airnow.areas, tz: CITY.tz, timeoutMs: 40_000 })).map((row) => ({ name: airnow.label ?? row.name, pollutant: row.pollutant, aqi: row.aqi, category: row.category, t: row.t }));
          ctx.cacheSet('airnow', rows, 55 * 60e3);
        } catch (e: any) { ctx.log('AirNow file unavailable: ' + e.message); rows = []; }
      }
      stations = rows.filter((x) => Date.now() - x.t < 4 * 3600e3);
    }
    let aqi = rec.aqi, pm25Aqi: number | undefined, category = aqi == null ? undefined : cat(aqi);
    if (stations.length) {
      const top = stations.reduce((m, x) => (x.aqi > m.aqi ? x : m));
      aqi = top.aqi; category = top.category; pm25Aqi = stations.find((x) => x.pollutant === 'PM2.5')?.aqi; source = weather.airSource ?? source; basis = 'observed'; t = top.t;
    }
    ctx.env('air', clean({ aqi, category, pm25: rec.pm25, pm10: rec.pm10, ozone: rec.ozone, no2: rec.no2, pm25Aqi, dust: rec.dust, aod: rec.aod, unit: 'µg/m³', stations, sources: [source] }), t, basis);
    ctx.env('uv', clean({ uv: rec.uv, clearSky: rec.uvClearSky, maxToday: rec.uvMaxToday, source: 'CAMS model via Open-Meteo' }), rec.t, rec.basis);
  },
});

const radar = defineAdapter({
  id: 'radar',
  intervalMs: 4 * 60e3,
  staleAfterMs: 25 * 60e3,
  async poll(ctx) {
    const bounds = weather.radar ?? { west: BOUNDS.west - 0.4, south: BOUNDS.south - 0.3, east: BOUNDS.east + 0.4, north: BOUNDS.north + 0.3 };
    const rec = await radarComposite({ bounds, width: 560, height: 400, frames: 13, timeoutMs: 30_000 });
    if (radarAgeMs(rec) > 45 * 60e3) throw new Error('radar composite is ' + Math.round(radarAgeMs(rec) / 60e3) + ' minutes old');
    ctx.env('radar', {
      provider: 'IEM NEXRAD composite (base reflectivity n0q)', url: rec.url, tiles: rec.tiles, tileScheme: 'xyz', tileZoom: [1, 10],
      bounds: rec.bounds, width: rec.width, height: rec.height, cors: { tiles: true, url: false }, frames: rec.frames, units: 'dBZ color table n0q',
      attribution: 'NEXRAD: NOAA/NWS, composite by Iowa Environmental Mesonet',
    }, rec.t);
  },
});

export default [forecast, normals, air, radar];
