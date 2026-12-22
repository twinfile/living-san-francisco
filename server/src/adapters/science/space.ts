import { SOURCES, spaceWeather } from '@twinfile/feeds';
import { defineAdapter, localDate } from '../../core/adapter.ts';
import { CENTER, type CityEvent } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';
import { clock, day, sunEl } from './sky.ts';

/** NOAA SWPC: Kp, the auroral oval over the city, flares and solar wind. */
export default defineAdapter({
  id: 'space-weather',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const rec = await spaceWeather({ at: CENTER });
    const now = Date.now();
    const auroraKp = CITY.feeds?.space?.auroraKp ?? (CENTER.lat >= 42 ? 6 : 7);
    ctx.env('aurora', JSON.parse(JSON.stringify({
      kp: rec.kp, kpPeakNext36h: rec.kpPeakNext36h, kpPeakAt: rec.kpPeakAt,
      probabilityOverhead: rec.probabilityOverhead, probabilityNorthHorizon: rec.probabilityNorth,
      solarWindKmS: rec.solarWindKmS, bzNt: rec.bzNt, xrayClass: rec.xrayClass, lastFlare: rec.lastFlare, scales: rec.scales,
    })), rec.t);
    const ev: CityEvent[] = [];
    if (rec.kpPeakNext36h !== undefined && rec.kpPeakAt && rec.kpPeakNext36h >= auroraKp) {
      ev.push({
        id: 'space-weather:aurora-' + localDate(rec.kpPeakAt), kind: 'astronomy', source: 'space-weather',
        title: `Aurora possible: Kp ${Math.round(rec.kpPeakNext36h)} forecast ${day(rec.kpPeakAt)} near ${clock(rec.kpPeakAt)}`,
        detail: `NOAA forecasts a geomagnetic storm strong enough that aurora may reach the northern horizon from ${CITY.name}. Needs clear, dark sky.`,
        t: now, start: rec.kpPeakAt, end: rec.kpPeakAt + 3 * 36e5, severity: rec.kpPeakNext36h >= auroraKp + 1.5 ? 2 : 1,
        basis: 'estimated', url: SOURCES.swpc.auroraPage, expires: rec.kpPeakAt + 6 * 36e5, props: { kp: rec.kpPeakNext36h },
      });
    }
    if ((rec.probabilityNorth ?? 0) >= 30 && sunEl(now) < -8) {
      ev.push({
        id: 'space-weather:oval-' + localDate(now), kind: 'astronomy', source: 'space-weather',
        title: `The auroral oval is within sight of ${CITY.name}`,
        detail: `NOAA’s model puts the chance of aurora at ${rec.probabilityNorth}% just north of the city.`,
        t: rec.observationTime ?? now, severity: 2, basis: 'estimated', expires: now + 3600e3,
        props: { north: rec.probabilityNorth, overhead: rec.probabilityOverhead },
      });
    }
    const flare = rec.lastFlare, big = /^(X|M[5-9])/.test(flare?.class ?? '');
    if (big && flare && now - flare.t < 24 * 36e5) {
      ev.push({
        id: 'space-weather:flare-' + flare.t, kind: 'astronomy', source: 'space-weather', title: `Solar flare, class ${flare.class}`,
        detail: 'Peak X-ray flux measured by NOAA GOES.', t: flare.t, start: flare.start, end: flare.end,
        severity: flare.class[0] === 'X' ? 1 : 0, basis: 'observed', expires: flare.t + 24 * 36e5, props: { class: flare.class },
      });
    }
    ctx.setEvents(ev);
  },
});
