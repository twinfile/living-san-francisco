import { defineAdapter, ts, localTime, localDate, MPS_PER_KNOT } from '../../../../server/src/core/adapter.ts';
import { CENTER } from '../../../../shared/model.ts';

const OM = 'https://api.open-meteo.com/v1/forecast?latitude=42.3554&longitude=-71.0605&wind_speed_unit=ms&timeformat=unixtime&timezone=America%2FNew_York';
const NWS = 'https://api.weather.gov/stations/KBOS/observations/latest';
const AWC = 'https://aviationweather.gov/api/data/metar?ids=KBOS&format=json';
type Wx = 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'sleet' | 'thunder';

/** WMO weather code (Open-Meteo) → our condition. */
export function wmo(code: number, cloud: number): Wx {
  if (code >= 95) return 'thunder';
  if ([56, 57, 66, 67].includes(code)) return 'sleet';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 65) || (code >= 80 && code <= 82)) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  return cloud >= 0.5 ? 'cloudy' : 'clear';
}

const OKTA: Record<string, number> = { CLR: 0, SKC: 0, NSC: 0, CAVOK: 0, FEW: 0.19, SCT: 0.44, BKN: 0.75, OVC: 1, VV: 1 };
interface Obs {
  t: number; from: 'nws' | 'awc'; tempC?: number; dewC?: number; humidity?: number; windMps?: number; windDir?: number; gustMps?: number;
  pressureHpa?: number; visibilityM?: number; feelsC?: number; text?: string; wx?: Wx; layers: { amount: number; baseM?: number }[];
}
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

function fromNws(j: any): Obs | undefined {
  const p = j?.properties, t = ts(p?.timestamp); if (!t) return undefined;
  const val = (k: string, scale: Record<string, (x: number) => number>) => {
    const q = p[k]; const v = num(q?.value); if (v === undefined) return undefined;
    const f = scale[String(q.unitCode).replace('wmoUnit:', '')]; return f ? f(v) : undefined;
  };
  const id = (x: number) => x, speed = { 'km_h-1': (x: number) => x / 3.6, 'm_s-1': id }, pa = { Pa: (x: number) => x / 100 };
  const phenomena: any[] = p.presentWeather ?? []; const has = (re: RegExp) => phenomena.some((w) => re.test(String(w.weather)) && w.modifier !== 'vicinity');
  const wx: Wx | undefined = has(/thunder/) ? 'thunder' : has(/ice_pellets|freezing|sleet|hail|snow_pellets/) || phenomena.some((w) => w.modifier === 'freezing' && /rain|drizzle/.test(String(w.weather))) || (has(/rain/) && has(/snow/)) ? 'sleet'
    : has(/snow/) ? 'snow' : has(/rain|drizzle/) ? 'rain' : has(/fog/) ? 'fog' : undefined;
  return {
    t, from: 'nws', tempC: val('temperature', { degC: id }), dewC: val('dewpoint', { degC: id }), humidity: val('relativeHumidity', { percent: id }),
    windMps: val('windSpeed', speed), windDir: val('windDirection', { 'degree_(angle)': id }), gustMps: val('windGust', speed),
    pressureHpa: val('seaLevelPressure', pa) ?? val('barometricPressure', pa), visibilityM: val('visibility', { m: id }),
    feelsC: val('windChill', { degC: id }) ?? val('heatIndex', { degC: id }), text: p.textDescription || undefined, wx,
    layers: (p.cloudLayers ?? []).map((l: any) => ({ amount: OKTA[l.amount] ?? 0, baseM: num(l.base?.value) })),
  };
}

function fromMetar(m: any): Obs | undefined {
  const t = ts(m?.obsTime); if (!t) return undefined;
  const w = String(m.wxString ?? '').split(/\s+/).filter((x) => x && !x.startsWith('VC')), has = (re: RegExp) => w.some((x) => re.test(x));
  const wx: Wx | undefined = has(/TS/) ? 'thunder' : has(/PL|FZRA|FZDZ|GS|GR/) || (has(/RA/) && has(/SN/)) ? 'sleet' : has(/SN|SG/) ? 'snow' : has(/RA|DZ|UP/) ? 'rain' : has(/FG/) ? 'fog' : undefined;
  const vis = /^([\d.]+)/.exec(String(m.visib ?? ''));
  return {
    t, from: 'awc', tempC: num(m.temp), dewC: num(m.dewp), windMps: num(m.wspd) !== undefined ? m.wspd * MPS_PER_KNOT : undefined,
    windDir: num(m.wdir), gustMps: num(m.wgst) !== undefined ? m.wgst * MPS_PER_KNOT : undefined,
    pressureHpa: num(m.slp) ?? num(m.altim), visibilityM: vis ? Math.round(+vis[1] * 1609.344) : undefined, wx,
    layers: (m.clouds ?? []).map((l: any) => ({ amount: OKTA[l.cover] ?? 0, baseM: num(l.base) !== undefined ? l.base * 0.3048 : undefined })),
  };
}
/** Magnus formula. */
const rh = (t?: number, d?: number) => (t === undefined || d === undefined ? undefined
  : Math.min(100, 100 * Math.exp((17.625 * d) / (243.04 + d) - (17.625 * t) / (243.04 + t))));
/** NWS feels-like: wind chill when cold, heat index only where the NWS reports it, otherwise the air temperature. */
const feels = (o: Obs) => {
  const t = o.tempC, kmh = (o.windMps ?? 0) * 3.6; if (t === undefined) return undefined;
  if (t <= 10 && kmh > 4.8) return 13.12 + 0.6215 * t - 11.37 * kmh ** 0.16 + 0.3965 * t * kmh ** 0.16;
  return o.feelsC ?? (t < 26.7 ? t : undefined);
};
const r = (v: number | undefined, n = 1) => (v === undefined ? undefined : Math.round(v * 10 ** n) / 10 ** n);
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)) as T;

const weather = defineAdapter({
  id: 'weather-now',
  intervalMs: 5 * 60e3,
  staleAfterMs: 40 * 60e3,
  async poll(ctx) {
    const [a, b, c] = await Promise.allSettled([
      ctx.json(NWS, { headers: { accept: 'application/geo+json' } }), ctx.json(AWC),
      ctx.json(OM + '&current=temperature_2m,apparent_temperature,dew_point_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl,visibility,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation,rain,snowfall,snow_depth,weather_code,is_day'),
    ]);
    const obsList = [a.status === 'fulfilled' ? fromNws(a.value) : undefined, b.status === 'fulfilled' ? fromMetar(b.value?.[0]) : undefined]
      .filter((o): o is Obs => !!o && Date.now() - o.t < 100 * 60e3).sort((x, y) => y.t - x.t);
    const o = obsList[0], om = c.status === 'fulfilled' ? c.value?.current : undefined;
    if (!o && !om) throw (c as PromiseRejectedResult).reason ?? new Error('no current weather from any source');
    const per = om ? 3600 / (om.interval || 900) : 0, pct = (v: any) => (num(v) !== undefined ? v / 100 : undefined);
    // Ceilometers see only the lowest ~3.7 km: above that, trust the model.
    const band = (lo: number, hi: number) => {
      const l = o?.layers.filter((x) => x.baseM !== undefined && x.baseM >= lo && x.baseM < hi); return l?.length ? Math.max(...l.map((x) => x.amount)) : undefined;
    };
    const sky = !!o?.layers.length, low = band(0, 2000) ?? (sky ? 0 : pct(om?.cloud_cover_low)), mid = band(2000, 6000) ?? pct(om?.cloud_cover_mid), high = band(6000, 2e4) ?? pct(om?.cloud_cover_high);
    const cloud = sky ? Math.max(...o!.layers.map((l) => l.amount), mid ?? 0, high ?? 0) : pct(om?.cloud_cover);
    const sn = num(om?.snowfall), depth = num(om?.snow_depth);
    ctx.env('weather', clean({
      tempC: r(o?.tempC ?? om?.temperature_2m), feelsC: r((o && feels(o)) ?? om?.apparent_temperature), dewC: r(o?.dewC ?? om?.dew_point_2m),
      humidity: r(o?.humidity ?? rh(o?.tempC, o?.dewC) ?? om?.relative_humidity_2m, 0),
      windMps: r(o?.windMps ?? om?.wind_speed_10m), windDir: r(o?.windDir ?? om?.wind_direction_10m, 0),
      gustMps: r(o ? o.gustMps : om?.wind_gusts_10m), pressureHpa: r(o?.pressureHpa ?? om?.pressure_msl), visibilityM: r(o?.visibilityM ?? om?.visibility, 0),
      cloud: r(cloud, 2), cloudLow: r(low, 2), cloudMid: r(mid, 2), cloudHigh: r(high, 2),
      precipMmH: r(num(om?.precipitation) !== undefined ? om.precipitation * per : undefined, 2),
      rainMmH: r(num(om?.rain) !== undefined ? om.rain * per : undefined, 2),
      snowMmH: r(sn !== undefined ? sn * 10 * per : undefined, 2), // depth of new snow, mm/h
      snowDepthM: r(depth, 3),
      text: o?.text ?? obsList.find((x) => x.text)?.text, isDay: om ? om.is_day === 1 : undefined,
      wx: o?.wx ?? (om ? wmo(om.weather_code, cloud ?? 0) : cloud !== undefined && cloud >= 0.5 ? 'cloudy' : 'clear'),
      sources: [o ? (o.from === 'nws' ? 'NWS KBOS observation' : 'KBOS METAR via aviationweather.gov') : undefined, om ? 'Open-Meteo current' + (o ? ' (upper cloud, precipitation, snow depth, gaps)' : '') : undefined].filter(Boolean),
    }), o?.t ?? ts(om.time)!, o ? 'observed' : 'estimated');
  },
});

const forecast = defineAdapter({
  id: 'weather-forecast',
  intervalMs: 30 * 60e3,
  async poll(ctx) {
    const d = await ctx.json(OM + '&forecast_days=4&past_days=10&hourly=temperature_2m,cloud_cover,precipitation,snowfall,wind_speed_10m,wind_direction_10m,weather_code,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum');
    const h = d.hourly, now = Date.now(), hourly: any[] = [];
    for (let i = 0; i < h.time.length && hourly.length < 48; i++) {
      const t = h.time[i] * 1000; if (t < now - 3600e3) continue;
      const c = (h.cloud_cover[i] ?? 0) / 100;
      hourly.push(clean({
        t, tempC: h.temperature_2m[i], cloud: c, precipMmH: h.precipitation[i], snowMmH: h.snowfall[i] == null ? undefined : h.snowfall[i] * 10,
        windMps: h.wind_speed_10m[i], windDir: h.wind_direction_10m[i], wx: wmo(h.weather_code[i] ?? 0, c),
        pop: h.precipitation_probability[i] == null ? undefined : h.precipitation_probability[i] / 100,
      }));
    }
    if (!hourly.length) throw new Error('forecast has no future hours');
    const days = new Map<string, any>();
    for (let i = 0; i < d.daily.time.length; i++) {
      const date = localDate(d.daily.time[i] * 1000 + 6 * 3600e3); if (date >= localDate(now)) continue;
      days.set(date, { date, minC: d.daily.temperature_2m_min[i], maxC: d.daily.temperature_2m_max[i], precipMm: d.daily.precipitation_sum[i], snowMm: r(d.daily.snowfall_sum[i] * 10), source: 'Open-Meteo' });
    }
    // The observed climate record replaces the model where Logan has reported.
    let climate: string | undefined;
    try {
      const params = JSON.stringify({ sid: 'KBOS', sdate: localDate(now - 10 * 864e5), edate: localDate(now - 864e5), elems: ['maxt', 'mint', 'pcpn', 'snow', 'snwd'] });
      const a = await ctx.json('https://data.rcc-acis.org/StnData?params=' + encodeURIComponent(params));
      const f = (v: string, k: (x: number) => number) => (v === 'T' ? 0 : /^-?[\d.]+$/.test(v) ? r(k(+v)) : undefined);
      for (const [date, maxt, mint, pcpn, snow, snwd] of a.data ?? []) {
        const row = clean({ minC: f(mint, (x) => (x - 32) / 1.8), maxC: f(maxt, (x) => (x - 32) / 1.8), precipMm: f(pcpn, (x) => x * 25.4), snowMm: f(snow, (x) => x * 25.4), snowDepthMm: f(snwd, (x) => x * 25.4), trace: snow === 'T' || snwd === 'T' || undefined });
        if (row.maxC !== undefined) { days.set(date, { ...days.get(date), date, ...row, source: 'NWS climate record, Logan' }); climate = 'RCC-ACIS KBOS'; }
      }
    } catch (e: any) { ctx.log('climate record unavailable: ' + e.message); }
    ctx.env('forecast', { hourly, historyDays: [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-10), sources: ['Open-Meteo', climate].filter(Boolean) }, now, 'estimated');
  },
});

/** Logan daily normals and records give "today is N° above normal" its baseline. */
const normals = defineAdapter({
  id: 'climate-normals',
  intervalMs: 12 * 3600e3,
  async poll(ctx) {
    const day = localDate(), md = day.slice(5);
    const q = (elems: unknown, extra: object) => ctx.json('https://data.rcc-acis.org/StnData?params=' + encodeURIComponent(JSON.stringify({ sid: 'BOSthr 9', elems, ...extra })), { timeoutMs: 40000 });
    const n = await q([{ name: 'maxt', normal: '1' }, { name: 'mint', normal: '1' }, { name: 'pcpn', normal: '1' }, { name: 'snow', normal: '1' }], { sdate: day, edate: day });
    const smry = { reduce: 'max', add: 'date' }, low = { reduce: 'min', add: 'date' };
    const rec = await q([
      { name: 'maxt', interval: [1, 0, 0], duration: 1, smry, smry_only: 1 }, { name: 'mint', interval: [1, 0, 0], duration: 1, smry: low, smry_only: 1 },
      { name: 'snow', interval: [1, 0, 0], duration: 1, smry, smry_only: 1 },
    ], { sdate: '1872-' + md, edate: `${+day.slice(0, 4) - 1}-${md}` });
    const c = (f: any) => (/^-?[\d.]+$/.test(String(f)) ? r((+f - 32) / 1.8) : undefined), y = (d: any) => (d ? +String(d).slice(0, 4) : undefined);
    const [, nx, nn, np, ns] = n.data[0], [hi, lo, sn] = rec.smry ?? [];
    ctx.env('normals', clean({
      date: day, station: 'Boston (NWS climate record since 1872)', highC: c(nx), lowC: c(nn),
      precipMm: np === 'M' ? undefined : r(+np * 25.4), snowMm: ns === 'M' ? undefined : r(+ns * 25.4),
      recordHighC: c(hi?.[0]), recordHighYear: y(hi?.[1]), recordLowC: c(lo?.[0]), recordLowYear: y(lo?.[1]),
      recordSnowMm: sn?.[0] > 0 ? r(+sn[0] * 25.4) : undefined, recordSnowYear: sn?.[0] > 0 ? y(sn[1]) : undefined,
    }), localTime(day + ' 00:00')!, 'historical');
  },
});

const air = defineAdapter({
  id: 'air-quality',
  intervalMs: 20 * 60e3,
  async poll(ctx) {
    const d = await ctx.json(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${CENTER.lat}&longitude=${CENTER.lon}&timeformat=unixtime&current=us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,carbon_monoxide,aerosol_optical_depth,dust,uv_index,uv_index_clear_sky&hourly=uv_index&forecast_days=1&timezone=America%2FNew_York`);
    const c = d.current, cat = (a: number) => ['Good', 'Moderate', 'Unhealthy for sensitive groups', 'Unhealthy', 'Very unhealthy', 'Hazardous'][a <= 50 ? 0 : a <= 100 ? 1 : a <= 150 ? 2 : a <= 200 ? 3 : a <= 300 ? 4 : 5];
    let stations: { name: string; pollutant: string; aqi: number; category: string; t: number }[] = [], source = 'CAMS model via Open-Meteo', basis: 'observed' | 'estimated' = 'estimated', t = c.time * 1000;
    // AirNow's public hourly file: keyless, but a national file, so once an hour is plenty.
    let rows = ctx.cacheGet<typeof stations>('airnow');
    if (!rows) {
      try {
        rows = [];
        const txt = await ctx.text('https://s3-us-west-1.amazonaws.com/files.airnowtech.org/airnow/today/reportingarea.dat', { timeoutMs: 40000 });
        for (const l of txt.split('\n')) {
          const f = l.split('|'); if (f[8] !== 'MA' || f[7] !== 'Boston Metro' || f[5] !== 'O') continue;
          const m = /(\d+)\/(\d+)\/(\d+)/.exec(f[1]), u = m && localTime(`20${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')} ${f[2]}`);
          if (u && +f[12] >= 0) rows.push({ name: 'Boston Metro', pollutant: f[11], aqi: +f[12], category: f[13], t: u });
        }
        ctx.cacheSet('airnow', rows, 55 * 60e3);
      } catch (e: any) { ctx.log('AirNow file unavailable: ' + e.message); rows = []; }
    }
    stations = rows.filter((x) => Date.now() - x.t < 4 * 3600e3);
    let aqi = c.us_aqi, pm25Aqi: number | undefined, category = cat(aqi);
    if (stations.length) {
      const top = stations.reduce((m, x) => (x.aqi > m.aqi ? x : m));
      aqi = top.aqi; category = top.category; pm25Aqi = stations.find((x) => x.pollutant === 'PM2.5')?.aqi; source = 'EPA AirNow (Boston Metro), with CAMS model concentrations via Open-Meteo'; basis = 'observed'; t = top.t;
    }
    ctx.env('air', clean({ aqi, category, pm25: c.pm2_5, pm10: c.pm10, ozone: c.ozone, no2: c.nitrogen_dioxide, pm25Aqi, dust: c.dust, aod: c.aerosol_optical_depth, unit: 'µg/m³', stations, sources: [source] }), t, basis);
    const max = Math.max(...(d.hourly?.uv_index ?? []).filter((v: any) => v != null));
    ctx.env('uv', clean({ uv: c.uv_index, clearSky: c.uv_index_clear_sky, maxToday: Number.isFinite(max) ? max : undefined, source: 'CAMS model via Open-Meteo' }), c.time * 1000, 'estimated');
  },
});

const BBOX = { west: -72.4, south: 41.4, east: -69.6, north: 43.4 };
/** Radar frames as tiles (CORS *) plus single WMS-T images (no CORS header: draw server-side or via proxy). */
const radar = defineAdapter({
  id: 'radar',
  intervalMs: 4 * 60e3,
  staleAfterMs: 25 * 60e3,
  async poll(ctx) {
    const d = await ctx.json('https://mesonet.agron.iastate.edu/data/gis/images/4326/USCOMP/n0q_0.json', { timeoutMs: 30000 });
    const t = ts(d.meta?.valid); if (!t) throw new Error('no radar valid time');
    if (Date.now() - t > 45 * 60e3) throw new Error('radar composite is ' + Math.round((Date.now() - t) / 60e3) + ' minutes old');
    const stamp = (x: number) => new Date(x).toISOString().replace(/\D/g, '').slice(0, 12);
    const tiles = (x: number) => `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/ridge::USCOMP-N0Q-${stamp(x)}/{z}/{x}/{y}.png`;
    const image = (x: number) => `https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0q-t.cgi?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=nexrad-n0q-wmst&STYLES=&SRS=EPSG:4326&BBOX=${BBOX.west},${BBOX.south},${BBOX.east},${BBOX.north}&WIDTH=560&HEIGHT=400&FORMAT=image/png&TRANSPARENT=TRUE&TIME=${new Date(x).toISOString().slice(0, 19)}Z`;
    const frames = Array.from({ length: 13 }, (_, i) => t - (12 - i) * 5 * 60e3).map((x) => ({ t: x, url: image(x), tiles: tiles(x) }));
    ctx.env('radar', {
      provider: 'IEM NEXRAD composite (base reflectivity n0q)', url: image(t), tiles: tiles(t), tileScheme: 'xyz', tileZoom: [1, 10],
      bounds: BBOX, width: 560, height: 400, cors: { tiles: true, url: false }, frames, units: 'dBZ color table n0q',
      attribution: 'NEXRAD: NOAA/NWS, composite by Iowa Environmental Mesonet',
    }, t);
  },
});

export default [weather, forecast, normals, air, radar];
