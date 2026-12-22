import { fetchJson, SOURCES, withQuery } from '@twinfile/feeds';
import { defineAdapter, ts, csv, localTime, localDate, MPS_PER_KNOT, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';

const f2c = (f: number | null | undefined) => (f == null ? undefined : (f - 32) / 1.8);

const asos = defineAdapter({
  id: 'asos',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const d = await fetchJson(withQuery(SOURCES.metar.observation, { bbox: '42.15,-71.34,42.60,-70.70', format: 'json' })) as any[], out: Entity[] = [];
    for (const m of d ?? []) {
      const t = ts(m.obsTime); if (!t || Date.now() - t > 3 * 3600e3) continue;
      const base = (m.clouds ?? []).find((c: any) => /BKN|OVC|VV/.test(c.cover))?.base, vis = /^[\d.]+/.exec(String(m.visib ?? ''))?.[0];
      out.push({
        id: 'asos:' + m.icaoId, kind: 'sensor', source: 'asos', basis: 'observed', label: `${String(m.name).split(',')[0].replace(/ (Intl|Arpt|Fld)\b/g, (x) => ({ ' Intl': ' Airport', ' Arpt': ' Airport', ' Fld': ' Field' }[x] ?? x))} weather station`, lat: m.lat, lon: m.lon, t,
        props: { readings: readings([['Temperature', m.temp, '°C'], ['Dew point', m.dewp, '°C'], ['Wind', m.wspd == null ? undefined : m.wspd * MPS_PER_KNOT, 'm/s'], ['Gust', m.wgst == null ? undefined : m.wgst * MPS_PER_KNOT, 'm/s'], ['Wind from', typeof m.wdir === 'number' ? m.wdir : undefined, '°'], ['Pressure', m.slp ?? m.altim, 'hPa'], ['Visibility', vis ? +vis * 1.609344 : undefined, 'km'], ['Ceiling', base == null ? undefined : base * 0.3048, 'm']]), status: m.fltCat, raw: m.rawOb },
      });
    }
    if (!out.length) throw new Error('no METARs in bounds');
    ctx.setEntities(out);
  },
});

/** Volunteer rain and snow gauges, once a day. Locations are coarsened: they are people's homes. */
const cocorahs = defineAdapter({
  id: 'cocorahs',
  intervalMs: 60 * 60e3,
  async poll(ctx) {
    const us = (t: number) => { const [y, m, d] = localDate(t).split('-'); return `${m}/${d}/${y}`; }, now = Date.now();
    const txt = await ctx.text(`https://data.cocorahs.org/export/exportreports.aspx?ReportType=Daily&dtf=1&Format=JSON&State=MA&ReportDateType=reportdate&StartDate=${us(now - 864e5)}&EndDate=${us(now)}&TimesInGMT=False`, { timeoutMs: 40000 });
    const d = JSON.parse(txt), latest = new Map<string, any>();
    for (const x of d.data?.reports ?? []) {
      if (!inBounds(x.lat, x.lng) || x.totalpcpn == null || +x.totalpcpn < 0) continue;
      const p = latest.get(x.st_num); if (!p || x.obs_date > p.obs_date) latest.set(x.st_num, x);
    }
    const out: Entity[] = [];
    for (const x of latest.values()) {
      const m = /(\d+):(\d+) (AM|PM)/.exec(x.obs_time) ?? ['', '7', '00', 'AM'], h = (+m[1] % 12) + (m[3] === 'PM' ? 12 : 0), t = localTime(`${x.obs_date} ${String(h).padStart(2, '0')}:${m[2]}`); if (!t) continue;
      out.push({ id: 'cocorahs:' + x.st_num, kind: 'sensor', source: 'cocorahs', basis: 'observed', label: `Rain gauge, ${String(x.st_name).replace(/ [\d.]+ [NSEW]+$/, '')}`, lat: Math.round(x.lat * 100) / 100, lon: Math.round(x.lng * 100) / 100, t, props: { readings: readings([['24-hour precipitation', +x.totalpcpn * 25.4, 'mm'], ['New snow', x.newsnow != null && x.newsnow !== 'NA' ? +x.newsnow * 25.4 : undefined, 'mm'], ['Snow depth', x.totalsnowdepth != null && x.totalsnowdepth !== 'NA' ? +x.totalsnowdepth * 25.4 : undefined, 'mm']]), status: 'CoCoRaHS volunteer (location approximate)' } });
    }
    ctx.setEntities(out.slice(0, 250));
    if (out.length) {
      const v = [...latest.values()], mean = (k: string) => { const n = v.map((x) => +x[k]).filter(Number.isFinite); return n.length ? Math.round(n.reduce((a, b) => a + b, 0) / n.length * 254) / 10 : undefined; };
      ctx.env('rainGauges', JSON.parse(JSON.stringify({ gauges: v.length, meanPrecipMm: mean('totalpcpn'), maxPrecipMm: Math.round(Math.max(...v.map((x) => +x.totalpcpn)) * 254) / 10, meanSnowDepthMm: mean('totalsnowdepth') })), Math.max(...out.map((e) => e.t)));
    }
  },
});

const radnet = defineAdapter({
  id: 'epa-radnet',
  intervalMs: 60 * 60e3,
  async poll(ctx) {
    const y = new Date().getUTCFullYear(), rows = csv(await ctx.text(`https://radnet.epa.gov/cdx-radnet-rest/api/rest/csv/${y}/fixed/MA/BOSTON`, { timeoutMs: 45000 }));
    const x = rows.filter((q) => q['DOSE EQUIVALENT RATE (nSv/h)']).at(-1); if (!x) throw new Error('RadNet has no dose rate');
    const m = /(\d+)\/(\d+)\/(\d+) (\d+):(\d+)/.exec(x['SAMPLE COLLECTION TIME'])!, t = Date.UTC(+m[3], +m[1] - 1, +m[2], +m[4], +m[5]), dose = +x['DOSE EQUIVALENT RATE (nSv/h)'];
    const month = rows.slice(-720).map((q) => +q['DOSE EQUIVALENT RATE (nSv/h)']).filter((v) => v > 0).sort((a, b) => a - b), med = month[Math.floor(month.length / 2)];
    // EPA publishes the monitor as "Boston" without street coordinates, so this is city-wide rather than a pin.
    ctx.env('radiation', { doseNsvH: dose, medianNsvH: med, station: 'EPA RadNet Boston', status: x.STATUS }, t);
  },
});

const sensorCommunity = defineAdapter({
  id: 'sensor-community',
  intervalMs: 5 * 60e3,
  async poll(ctx) {
    const d = await ctx.json<any[]>('https://data.sensor.community/airrohr/v1/filter/area=42.365,-71.04,35', { timeoutMs: 30000 });
    const NAME: Record<string, [string, string, number]> = { P1: ['PM10', 'µg/m³', 1], P2: ['PM2.5', 'µg/m³', 1], temperature: ['Temperature', '°C', 1], humidity: ['Humidity', '%', 1], pressure_at_sealevel: ['Pressure', 'hPa', 0.01], noise_LAeq: ['Noise', 'dB(A)', 1] };
    const by = new Map<string, { lat: number; lon: number; t: number; rows: Map<string, [string, number, string]> }>();
    for (const s of d.sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1))) {
      const lat = +s.location.latitude, lon = +s.location.longitude, t = Date.parse(s.timestamp.replace(' ', 'T') + 'Z'); if (s.location.indoor || !inBounds(lat, lon, 0.02)) continue;
      const e = by.get(s.location.id) ?? { lat, lon, t, rows: new Map() }; e.t = Math.max(e.t, t);
      for (const v of s.sensordatavalues) { const n = NAME[v.value_type]; if (n && Number.isFinite(+v.value)) e.rows.set(n[0], [n[0], +v.value * n[2], n[1]]); }
      by.set(s.location.id, e);
    }
    // an empty list is a truthful answer: there are very few of these in Boston
    ctx.setEntities([...by].map(([id, e]): Entity => ({ id: 'sensor-community:' + id, kind: 'sensor', source: 'sensor-community', basis: 'observed', label: 'Community air sensor', lat: e.lat, lon: e.lon, t: e.t, props: { readings: readings([...e.rows.values()]), status: 'Sensor.Community (location rounded by provider)' } })));
  },
});

/** Keyed networks. Each is dormant until its key exists. Shapes follow the providers' published API docs. */
const purpleair = defineAdapter({
  id: 'purpleair',
  intervalMs: 20 * 60e3, // points-metered API: fetch sparingly
  requires: ['PURPLEAIR_API_KEY'],
  async poll(ctx) {
    const d = await ctx.json('https://api.purpleair.com/v1/sensors?fields=name,latitude,longitude,last_seen,pm2.5_10minute,humidity,temperature,confidence&location_type=0&max_age=3600&nwlng=-71.34&nwlat=42.58&selng=-70.74&selat=42.15', { headers: { 'x-api-key': ctx.secret('PURPLEAIR_API_KEY')! } });
    const ix = (n: string) => d.fields.indexOf(n), out: Entity[] = [];
    for (const r of d.data) {
      const lat = r[ix('latitude')], lon = r[ix('longitude')], pm = r[ix('pm2.5_10minute')], rh = r[ix('humidity')]; if (lat == null || pm == null || (r[ix('confidence')] ?? 100) < 70) continue;
      out.push({ id: 'purpleair:' + r[ix('sensor_index')], kind: 'sensor', source: 'purpleair', basis: 'observed', label: 'PurpleAir sensor', lat: Math.round(lat * 500) / 500, lon: Math.round(lon * 500) / 500, t: r[ix('last_seen')] * 1000, props: { readings: readings([['PM2.5, EPA corrected', rh == null ? undefined : Math.max(0, 0.524 * pm - 0.0862 * rh + 5.75), 'µg/m³'], ['PM2.5, raw', pm, 'µg/m³'], ['Humidity', rh, '%']]) } });
    }
    ctx.setEntities(out.slice(0, 400));
  },
});

const openaq = defineAdapter({
  id: 'openaq',
  intervalMs: 30 * 60e3,
  requires: ['OPENAQ_API_KEY'],
  async poll(ctx) {
    const headers = { 'x-api-key': ctx.secret('OPENAQ_API_KEY')! }, B = 'https://api.openaq.org/v3';
    const l = await ctx.json(`${B}/locations?bbox=-71.34,42.15,-70.74,42.58&limit=100`, { headers }), out: Entity[] = [];
    const recent = l.results.filter((x: any) => x.isMonitor && ts(x.datetimeLast?.utc)! > Date.now() - 12 * 3600e3).slice(0, 25);
    for (const x of recent) {
      const s = new Map<number, any>(x.sensors.map((q: any) => [q.id, q.parameter])), m = await ctx.json(`${B}/locations/${x.id}/latest`, { headers });
      const ok = m.results.filter((r: any) => ts(r.datetime.utc)! > Date.now() - 12 * 3600e3); if (!ok.length) continue;
      out.push({ id: 'openaq:' + x.id, kind: 'sensor', source: 'openaq', basis: 'observed', label: `Air monitor, ${x.name}`, lat: x.coordinates.latitude, lon: x.coordinates.longitude, t: Math.max(...ok.map((r: any) => ts(r.datetime.utc)!)), props: { readings: readings(ok.map((r: any) => [s.get(r.sensorsId)?.displayName ?? '?', r.value, s.get(r.sensorsId)?.units ?? ''])), status: x.provider?.name } });
    }
    ctx.setEntities(out);
  },
});

const airnow = defineAdapter({
  id: 'airnow-sites',
  intervalMs: 30 * 60e3,
  requires: ['AIRNOW_API_KEY'],
  async poll(ctx) {
    const h = (t: number) => new Date(t).toISOString().slice(0, 13), now = Date.now();
    const d = await ctx.json<any[]>(`https://www.airnowapi.org/aq/data/?startDate=${h(now - 3 * 3600e3)}&endDate=${h(now)}&parameters=OZONE,PM25,PM10,NO2,CO,SO2&BBOX=-71.34,42.15,-70.74,42.58&dataType=B&format=application/json&verbose=1&API_KEY=${encodeURIComponent(ctx.secret('AIRNOW_API_KEY')!)}`);
    const by = new Map<string, any[]>(); for (const x of d) by.set(x.FullAQSCode, [...(by.get(x.FullAQSCode) ?? []), x]);
    ctx.setEntities([...by].map(([id, xs]): Entity => {
      const latest = new Map<string, any>(); for (const x of xs.sort((a, b) => (a.UTC < b.UTC ? -1 : 1))) latest.set(x.Parameter, x);
      const v = [...latest.values()]; return { id: 'airnow-sites:' + id, kind: 'sensor', source: 'airnow-sites', basis: 'observed', label: `Air monitor, ${v[0].SiteName}`, lat: v[0].Latitude, lon: v[0].Longitude, t: Date.parse(v.at(-1).UTC + 'Z'), props: { readings: readings(v.map((x) => [x.Parameter, x.Value, String(x.Unit).toLowerCase()])), aqi: Math.max(...v.map((x) => x.AQI ?? 0)) } };
    }));
  },
});

const phenocam = defineAdapter({
  id: 'phenocam',
  intervalMs: 30 * 60e3,
  async poll(ctx) {
    let cams = ctx.cacheGet<any[]>('cams');
    if (!cams) {
      cams = [];
      let url: string | null = 'https://phenocam.nau.edu/api/cameras/?format=json&limit=1000';
      while (url && url.startsWith('https://phenocam.nau.edu/')) {
        const d: any = await ctx.json(url, { timeoutMs: 120000 });
        // keep only site facts: the API also carries contact details, which we do not retain
        for (const c of d.results) if (c.active && c.Lat && inBounds(c.Lat, c.Lon, 0.02)) cams.push({ id: c.Sitename, lat: c.Lat, lon: c.Lon, last: c.date_last, name: c.sitemetadata?.site_description });
        url = d.next ? String(d.next).replace(/^http:/, 'https:') : null;
      }
      if (cams.length) ctx.cacheSet('cams', cams, 7 * 864e5);
    }
    if (!cams.length) throw new Error('no active PhenoCams in bounds');
    ctx.setEntities(cams.map((c): Entity => ({ id: 'phenocam:' + c.id, kind: 'camera', source: 'phenocam', basis: 'observed', label: `PhenoCam, ${plain(c.name || c.id, 70)}`, lat: c.lat, lon: c.lon, t: localTime(c.last + ' 12:00') ?? Date.now(), props: { image: `https://phenocam.nau.edu/data/latest/${c.id}.jpg`, url: `https://phenocam.nau.edu/webcam/sites/${c.id}/`, status: 'Watches leaves change with the season' } })));
  },
});

export default [asos, cocorahs, radnet, sensorCommunity, purpleair, openaq, airnow, phenocam];
