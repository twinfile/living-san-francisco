import { weatherNow, fromWmo } from '@twinfile/feeds';
import { defineAdapter } from '../../core/adapter.ts';
import { CENTER } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';

/**
 * Current weather at the city centre. Station observations blend with Open-Meteo when the city
 * file or airport names an ICAO station. A city folder can still replace this feed by id.
 */
export function condition(code: number, cloud: number) {
  return fromWmo(code, cloud);
}

const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)) as T;

export default defineAdapter({
  id: 'weather-now',
  intervalMs: 5 * 60e3,
  staleAfterMs: 40 * 60e3,
  async poll(ctx) {
    const rec = await weatherNow({
      at: CENTER,
      tz: CITY.tz,
      station: CITY.feeds?.weather?.station ?? CITY.airport?.icao,
    });
    ctx.env('weather', clean({
      tempC: rec.tempC, feelsC: rec.feelsC, dewC: rec.dewC, humidity: rec.humidity,
      windMps: rec.windMps, windDir: rec.windDir, gustMps: rec.gustMps, pressureHpa: rec.pressureHpa, visibilityM: rec.visibilityM,
      cloud: rec.cloud, cloudLow: rec.cloudLow, cloudMid: rec.cloudMid, cloudHigh: rec.cloudHigh,
      precipMmH: rec.precipMmH, rainMmH: rec.rainMmH, snowMmH: rec.snowMmH, snowDepthM: rec.snowDepthM,
      text: rec.text, isDay: rec.isDay, wx: rec.wx,
      sources: rec.citations.map((c) => c.attribution),
    }), rec.t, rec.basis);
  },
});
