import { defineAdapter, ts, FT } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent, type Entity } from '../../../../shared/model.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';

const COOPS = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter', META = 'https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations';
const r = (v: number, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
const utc = (s: string) => Date.parse(s.replace(' ', 'T') + 'Z');
const ymd = (t: number) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
const coops = (p: Record<string, string | number>) => COOPS + '?' + new URLSearchParams({ time_zone: 'gmt', units: 'metric', format: 'json', ...(p as Record<string, string>) });

const tide = defineAdapter({
  id: 'tide-boston',
  intervalMs: 6 * 60e3,
  staleAfterMs: 45 * 60e3,
  async poll(ctx) {
    const station = 8443970, now = Date.now();
    let ref = ctx.cacheGet<any>('ref');
    if (!ref) {
      const [d, f] = await Promise.all([ctx.json(`${META}/${station}/datums.json?units=metric`), ctx.json(`${META}/${station}/floodlevels.json`)]);
      const datum = (n: string): number => { const x = d.datums.find((y: any) => y.name === n); if (!x) throw new Error('missing datum ' + n); return x.value; };
      const mllw = datum('MLLW'), stage = (ft: number | null) => (typeof ft === 'number' ? r(ft * FT - mllw, 3) : undefined); // published in feet above station datum
      ref = { mslAboveMllw: datum('MSL') - mllw, mhhw: r(datum('MHHW') - mllw, 3), minor: stage(f.nws_minor ?? f.nos_minor), moderate: stage(f.nws_moderate ?? f.nos_moderate), major: stage(f.nws_major ?? f.nos_major) };
      ctx.cacheSet('ref', ref, 7 * 864e5);
    }
    let pred = ctx.cacheGet<{ six: [number, number][]; hilo: { t: number; type: 'H' | 'L'; m: number }[] }>('pred');
    if (!pred) {
      const base = { station, product: 'predictions', datum: 'MLLW', begin_date: ymd(now - 864e5), range: 96 };
      const [a, b] = await Promise.all([ctx.json(coops({ ...base, interval: 6 })), ctx.json(coops({ ...base, interval: 'hilo' }))]);
      if (!a.predictions || !b.predictions) throw new Error('CO-OPS predictions: ' + (a.error?.message ?? b.error?.message ?? 'missing'));
      pred = { six: a.predictions.map((p: any) => [utc(p.t), +p.v]), hilo: b.predictions.map((p: any) => ({ t: utc(p.t), type: p.type[0] === 'H' ? 'H' : 'L', m: r(+p.v) })) };
      ctx.cacheSet('pred', pred, 6 * 3600e3);
    }
    const at = (t: number) => {
      const i = pred!.six.findIndex((p) => p[0] > t); if (i < 1) return undefined;
      const [t0, v0] = pred!.six[i - 1], [t1, v1] = pred!.six[i]; return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    };
    const o = await ctx.json(coops({ station, product: 'water_level', datum: 'MLLW', range: 2 }));
    const last = o.data?.filter((x: any) => x.v !== '').at(-1);
    if (!last) throw new Error('CO-OPS water level: ' + (o.error?.message ?? 'no observations'));
    const t = utc(last.t), level = +last.v, p = at(t), next = pred.hilo.filter((x) => x.t > now).slice(0, 5), curve: { t: number; m: number }[] = [];
    for (let x = now - 6 * 3600e3; x <= now + 42 * 3600e3; x += 1800e3) { const m = at(x); if (m !== undefined) curve.push({ t: Math.round(x / 1000) * 1000, m: r(m) }); }
    let wt: { v: number; station: string } | undefined;
    for (const [s, name] of [['8443970', 'Boston'], ['44013', 'NDBC 44013, 16 nm offshore']]) {
      if (wt) break;
      const e = s === '44013' ? (ctx.getEnv('sea')?.value as any)?.waterTempC : undefined;
      if (e !== undefined) { wt = { v: e, station: name }; break; }
      if (s !== '44013') {
        const w = ctx.cacheGet<{ v?: number }>('wt') ?? await ctx.json(coops({ station: s, product: 'water_temperature', date: 'latest' })).then((j: any) => ({ v: j.data?.[0] ? +j.data[0].v : undefined }), () => ({ v: undefined }));
        ctx.cacheSet('wt', w, 30 * 60e3); if (w.v !== undefined) wt = { v: w.v, station: name };
      }
    }
    const value = {
      levelM: r(level, 3), levelMsl: r(level - ref.mslAboveMllw, 3), predictedM: p === undefined ? undefined : r(p, 3), surgeM: p === undefined ? undefined : r(level - p, 3),
      trend: next[0]?.type === 'H' ? 'rising' : 'falling', next, waterTempC: wt?.v, waterTempStation: wt?.station, curve,
      mhhwM: ref.mhhw, floodStageM: ref.minor, moderateFloodM: ref.moderate, majorFloodM: ref.major, datum: 'MLLW', station: 'NOAA 8443970 Boston',
    };
    ctx.env('tide', JSON.parse(JSON.stringify(value)), t);
    ctx.setEntities([{
      id: 'tide-boston:8443970', kind: 'gauge', source: 'tide-boston', basis: 'observed', label: 'Boston tide gauge', lat: 42.3539, lon: -71.0503, t,
      props: { readings: readings([['Water level', level, 'm MLLW'], ['Predicted', p, 'm MLLW'], ['Surge', p === undefined ? undefined : level - p, 'm'], ['Minor flood stage', ref.minor, 'm MLLW']]), status: value.trend, url: 'https://tidesandcurrents.noaa.gov/stationhome.html?id=8443970' },
    }]);
    const ev: CityEvent[] = [];
    for (const h of pred.hilo) {
      if (h.type !== 'H' || h.t < now || h.t > now + 36 * 3600e3 || h.m < ref.mhhw + 0.45) continue; // well above the mean higher high water: perigean "king" tides
      ev.push({ id: `tide-boston:king-${h.t}`, kind: 'flood', source: 'tide-boston', title: `Very high tide predicted: ${r(h.m / FT, 1)} ft in Boston Harbor`, detail: `Astronomical prediction ${h.m} m above MLLW; minor flooding begins near ${ref.minor} m.`, lat: 42.3539, lon: -71.0503, place: 'Boston Harbor', t: now - (now % 864e5), start: h.t - 3600e3, end: h.t + 3600e3, severity: h.m >= ref.minor ? 2 : 1, basis: 'scheduled', expires: h.t + 3 * 3600e3, props: {} });
    }
    ctx.setEvents(ev);
  },
});

const currents = defineAdapter({
  id: 'harbor-currents',
  intervalMs: 12 * 60e3,
  async poll(ctx) {
    const [c, w] = await Promise.all([
      ctx.json(coops({ station: 'bh0101', product: 'currents', date: 'latest' })),
      ctx.json(coops({ station: 8444069, product: 'wind', date: 'latest' })).catch(() => null),
    ]);
    const x = c.data?.[0]; if (!x) throw new Error('CO-OPS currents: ' + (c.error?.message ?? 'no data'));
    const t = utc(x.t), k = +x.s, wd = w?.data?.[0]; // currents come in cm/s with units=metric
    ctx.setEntities([{
      id: 'harbor-currents:bh0101', kind: 'buoy', source: 'harbor-currents', basis: 'observed', label: 'Castle Island current meter', lat: 42.34086, lon: -71.01234, t,
      heading: +x.d, props: { readings: readings([['Current', k / 100, 'm/s'], ['Current toward', +x.d, '°'], ['Wind', wd ? +wd.s : undefined, 'm/s'], ['Gust', wd ? +wd.g : undefined, 'm/s'], ['Wind from', wd ? +wd.d : undefined, '°']]), status: 'Boston Harbor PORTS', url: 'https://tidesandcurrents.noaa.gov/ports/index.html?port=bh' },
    }]);
    ctx.env('harborCurrent', { mps: r(k / 100), towardDeg: +x.d, station: 'Boston Harbor PORTS bh0101' }, t);
  },
});

const SEA_BOX = { south: 41.6, north: 43.15, west: -71.1, east: -69.8 };
const mm = (v: string | undefined) => (v === undefined || v === 'MM' ? undefined : +v);

const ndbc = defineAdapter({
  id: 'ndbc',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const parse = (txt: string) => { const L = txt.split('\n'), h = L[0].replace('#', '').trim().split(/\s+/); return L.slice(2).filter(Boolean).map((l) => Object.fromEntries(l.trim().split(/\s+/).map((v, i) => [h[i], v]))); };
    const when = (o: any) => Date.UTC(+(o.YY ?? o.YYYY), +o.MM - 1, +o.DD, +o.hh, +o.mm);
    const [main, all] = await Promise.allSettled([ctx.text('https://www.ndbc.noaa.gov/data/realtime2/44013.txt'), ctx.text('https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt')]);
    if (main.status === 'rejected' && all.status === 'rejected') throw main.reason;
    if (main.status === 'fulfilled') {
      const rows = parse(main.value).slice(0, 18).filter((o: any) => Date.now() - when(o) < 3 * 3600e3), first = (k: string) => { for (const o of rows) { const v = mm((o as any)[k]); if (v !== undefined) return v; } return undefined; };
      const vis = first('VIS');
      if (rows.length) ctx.env('sea', JSON.parse(JSON.stringify({ waveM: first('WVHT'), periodS: first('DPD'), dirDeg: first('MWD'), waterTempC: first('WTMP'), windMps: first('WSPD'), windDir: first('WDIR'), visibilityM: vis === undefined ? undefined : r(vis * 1852, 0), gustMps: first('GST'), airTempC: first('ATMP'), pressureHpa: first('PRES'), station: 'NDBC 44013, 16 nm east of Boston' })), when(rows[0]));
    }
    if (all.status !== 'fulfilled') return;
    let names = ctx.cacheGet<Record<string, string>>('names');
    if (!names) {
      names = {};
      const x = await ctx.text('https://www.ndbc.noaa.gov/activestations.xml');
      for (const m of x.matchAll(/<station id="(\w+)"[^>]*?name="([^"]*)"/g)) names[m[1].toUpperCase()] = m[2].replace(/&amp;/g, '&').replace(/&apos;|&#39;/g, '’');
      ctx.cacheSet('names', names, 7 * 864e5);
    }
    const out: Entity[] = [];
    for (const o of parse(all.value) as any[]) {
      const lat = +o.LAT, lon = +o.LON, t = when(o);
      if (lat < SEA_BOX.south || lat > SEA_BOX.north || lon < SEA_BOX.west || lon > SEA_BOX.east || Date.now() - t > 4 * 3600e3) continue;
      const rd = readings([['Waves', mm(o.WVHT), 'm'], ['Wave period', mm(o.DPD), 's'], ['Wave direction', mm(o.MWD), '°'], ['Wind', mm(o.WSPD), 'm/s'], ['Gust', mm(o.GST), 'm/s'], ['Wind from', mm(o.WDIR), '°'], ['Air', mm(o.ATMP), '°C'], ['Water', mm(o.WTMP), '°C'], ['Pressure', mm(o.PRES), 'hPa']]);
      if (!rd.length || /^(BHBM3|CSIM3)$/i.test(o.STN)) continue; // those two are tide-boston and harbor-currents
      out.push({ id: 'ndbc:' + o.STN, kind: 'buoy', source: 'ndbc', basis: 'observed', label: (names![o.STN.toUpperCase()] ?? 'NDBC ' + o.STN).replace(/^\d{7} - /, '').replace(/\b([A-Z]{3,})\b/g, (w: string) => (/^(NOS|NDBC)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase())), lat, lon, t, props: { readings: rd, status: 'Station ' + o.STN, url: `https://www.ndbc.noaa.gov/station_page.php?station=${o.STN}` } });
    }
    ctx.setEntities(out);
  },
});

/** NERACOOS BuoyBarn: UMaine buoy A01, Stone Living Lab, Scituate, Gloucester, CDIP. NDBC's own stations are skipped. */
const neracoos = defineAdapter({
  id: 'neracoos',
  intervalMs: 30 * 60e3,
  async poll(ctx) {
    const d = await ctx.json('https://buoybarn.neracoos.org/api/platforms/?format=json', { timeoutMs: 40000, maxBytes: 60e6 });
    const out: Entity[] = [], SKIP = /^(440\d\d|BHBM3|IOSN3|CDIP\d+)$/;
    for (const f of d.features ?? []) {
      const g = f.geometry?.coordinates, p = f.properties; if (!g || SKIP.test(f.id)) continue;
      const [lon, lat] = g; if (lat < 42 || lat > 42.85 || lon < -71.34 || lon > -70.1) continue;
      const fresh = (p.readings ?? []).filter((x: any) => x.value != null && x.time && x.type !== 'Forecast' && Date.now() - Date.parse(x.time) < 8 * 3600e3 && Date.parse(x.time) <= Date.now() + 600e3);
      const seen = new Set<string>(), rows: [string, number, string][] = []; let t = 0;
      for (const x of fresh.sort((a: any, b: any) => (a.depth ?? 0) - (b.depth ?? 0))) {
        const n = x.data_type.long_name; if (seen.has(n)) continue; seen.add(n);
        // BuoyBarn mislabels two units; the ERDDAP metadata of the datasets themselves says cm/s and °C
        const cms = x.dataset === 'A01_surface_currents' && x.variable === 'current_speed', degC = x.data_type.units === 'F' && x.dataset === 'SLL-rainsford';
        if (x.data_type.units === 'F' && !degC) continue;
        rows.push([SHORT(n) + (x.depth ? ` at ${x.depth} m` : ''), cms ? x.value / 100 : x.value, degC ? '°C' : unit(x.data_type.units)]); t = Math.max(t, Date.parse(x.time));
      }
      const rd = readings(rows.slice(0, 12)); if (!rd.length) continue;
      const by = p.attribution?.[0]?.program?.name;
      out.push({ id: 'neracoos:' + f.id.replace(/\s+/g, '_'), kind: /gauge|harbor$/i.test(String(p.station_name)) ? 'gauge' : 'buoy', source: 'neracoos', basis: 'observed', label: f.id === 'A01' ? 'Massachusetts Bay buoy A01' : /^SLL/.test(f.id) ? `${String(p.mooring_site_desc || p.station_name).replace(/_/g, ' ')}` : String(p.station_name || f.id).replace(/_/g, ' '), lat, lon, t, props: { readings: rd, status: by, url: `https://mariners.neracoos.org/platform/${encodeURIComponent(f.id)}` } });
    }
    ctx.setEntities(out);
  },
});
const SHORT = (n: string) => (/^Sea (water level|surface height)/.test(n) ? (/NAVD/.test(n) ? 'Water level, NAVD88' : 'Water level above mean') : n.replace(/ Temperature$/, ' temperature'));
const unit = (u: string) => ({ Meters: 'm', meter: 'm', hPa: 'hPa', mbar: 'hPa' } as Record<string, string>)[u] ?? ({ celsius: '°C', degrees: '°', degrees_true: '°', angular_degrees: '°', 'm/s': 'm/s', 'm.s-1': 'm/s', 'm s-1': 'm/s', seconds: 's', second: 's', percent: '%', millibars: 'hPa', meters: 'm' } as Record<string, string>)[u] ?? u ?? '';

const PARAM: Record<string, [string, string, (v: number) => number]> = {
  '00060': ['Flow', 'm³/s', (v) => v * 0.0283168], '00065': ['Gauge height', 'm', (v) => v * FT], '00062': ['Reservoir elevation', 'm', (v) => v * FT],
  '62623': ['Estuary elevation', 'm', (v) => v * FT], '63160': ['Elevation', 'm NAVD88', (v) => v * FT], '00010': ['Water', '°C', (v) => v], '00020': ['Air', '°C', (v) => v],
  '00095': ['Conductance', 'µS/cm', (v) => v], '00300': ['Dissolved oxygen', 'mg/L', (v) => v], '00400': ['pH', '', (v) => v], '63680': ['Turbidity', 'FNU', (v) => v],
  '00045': ['Rain', 'mm', (v) => v * 25.4], '72019': ['Depth to groundwater', 'm', (v) => v * FT], '00035': ['Wind', 'm/s', (v) => v * 0.44704], '00036': ['Wind from', '°', (v) => v],
};
const title = (s: string) => s.toLowerCase().replace(/(^|[\s,(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(At|Near|Nr|In|Of|On|To|The|Below|Above)\b/g, (w) => (w === 'Nr' ? 'near' : w.toLowerCase())).replace(/,?\s+(Ma|MA)$/, '').replace(/\bR\b/, 'River').replace(/\bBk\b|\bBrk\b/, 'Brook').replace(/\bRes\.?(?=[,\s]|$)/, 'Reservoir').replace(/,(?=\S)/g, ', ');

const usgs = defineAdapter({
  id: 'usgs-water',
  intervalMs: 15 * 60e3,
  optional: ['USGS_API_KEY'],
  async poll(ctx) {
    const B = 'https://api.waterdata.usgs.gov/ogcapi/v0/collections', bbox = 'bbox=-71.34,42.15,-70.74,42.58', key = ctx.secret('USGS_API_KEY'), headers: Record<string, string> = key ? { 'x-api-key': key } : {};
    const d = await ctx.json(`${B}/latest-continuous/items?f=json&${bbox}&limit=2000`, { headers, timeoutMs: 45000 });
    let names = ctx.cacheGet<Record<string, [string, string]>>('names');
    if (!names) {
      names = {};
      for (let off = 0; off < 10000; off += 5000) {
        const m = await ctx.json(`${B}/monitoring-locations/items?f=json&${bbox}&limit=5000&offset=${off}&properties=monitoring_location_name,site_type&skipGeometry=true`, { headers, timeoutMs: 60000 });
        for (const f of m.features) names[f.id] = [f.properties.monitoring_location_name, f.properties.site_type];
        if (m.features.length < 5000) break;
      }
      ctx.cacheSet('names', names, 30 * 864e5);
    }
    const by = new Map<string, { lat: number; lon: number; t: number; r: [string, number, string][] }>();
    for (const f of d.features) {
      const p = f.properties, def = PARAM[p.parameter_code], t = ts(p.time), v = p.value == null || p.value === '' ? NaN : +p.value;
      if (!def || !t || Date.now() - t > 12 * 3600e3 || !Number.isFinite(v) || v < -9000 || !f.geometry) continue;
      const e: { lat: number; lon: number; t: number; r: [string, number, string][] } = by.get(p.monitoring_location_id) ?? { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], t: 0, r: [] };
      if (!e.r.some((x) => x[0] === def[0])) e.r.push([def[0], def[2](v), def[1]]);
      e.t = Math.max(e.t, t); by.set(p.monitoring_location_id, e);
    }
    const out: Entity[] = [];
    for (const [id, e] of by) {
      const n = names[id]; if (!inBounds(e.lat, e.lon)) continue;
      out.push({ id: 'usgs-water:' + id, kind: 'gauge', source: 'usgs-water', basis: 'observed', label: n ? title(n[0]) : 'USGS ' + id.replace('USGS-', ''), lat: e.lat, lon: e.lon, t: e.t, props: { readings: readings(e.r), status: n?.[1], url: `https://waterdata.usgs.gov/monitoring-location/${id}/` } });
    }
    if (!out.length) throw new Error('no current USGS readings in bounds');
    ctx.setEntities(out);
  },
});

const FLOOD: Record<string, 1 | 2 | 3> = { action: 1, minor: 2, moderate: 3, major: 3 };
const nwps = defineAdapter({
  id: 'nwps',
  intervalMs: 20 * 60e3,
  async poll(ctx) {
    const d = await ctx.json('https://api.water.noaa.gov/nwps/v1/gauges?bbox.xmin=-71.34&bbox.ymin=42.15&bbox.xmax=-70.74&bbox.ymax=42.58&srid=EPSG_4326', { timeoutMs: 40000 });
    const gauges: object[] = [], ev: CityEvent[] = []; let newest = 0;
    for (const g of d.gauges ?? []) {
      const o = g.status?.observed, f = g.status?.forecast, t = ts(o?.validTime); if (!o || !t || o.primary === -999 || Date.now() - t > 6 * 3600e3) continue;
      const u = o.primaryUnit === 'ft', m = (x: number) => (u ? x * FT : x), fc = f && f.primary !== -999 && ts(f.validTime)! > Date.now() ? f : null;
      const name = g.name.replace(/ \(IN MLLW\)/, '');
      gauges.push({ id: g.lid, name, lat: g.latitude, lon: g.longitude, stageM: r(m(o.primary)), category: String(o.floodCategory).replace(/_/g, ' '), forecastPeakM: fc ? r(m(fc.primary)) : undefined, t }); newest = Math.max(newest, t);
      const sev = FLOOD[o.floodCategory], fsev = fc ? FLOOD[fc.floodCategory] : undefined;
      if (sev || fsev) ev.push({
        id: 'nwps:flood-' + g.lid, kind: 'flood', source: 'nwps', title: `${name}: ${sev ? `at ${o.floodCategory} stage` : `forecast to reach ${fc.floodCategory} stage`}`, lat: g.latitude, lon: g.longitude, t,
        start: sev ? t : ts(fc.validTime), severity: (sev ?? fsev)!, basis: sev ? 'observed' : 'estimated', url: `https://water.noaa.gov/gauges/${g.lid}`, props: { stage: o.primary + ' ' + o.primaryUnit },
      });
    }
    if (!gauges.length) throw new Error('no current NWPS gauges');
    // the gauges themselves are drawn by usgs-water and tide-boston; this adds the flood categories
    ctx.env('rivers', JSON.parse(JSON.stringify({ gauges })), newest); ctx.setEvents(ev);
  },
});

const cso = defineAdapter({
  id: 'mwra-cso',
  intervalMs: 30 * 60e3,
  async poll(ctx) {
    const h = await ctx.text('https://www.mwra.com/harbor/html/cso_reporting.htm');
    // the page's map carries each outfall's published position, titled by outfall id
    const pos = new Map<string, [number, number]>();
    for (const m of h.matchAll(/"lat":(-?[\d.]+),"lon":(-?[\d.]+),"entity_id":"\d+","weight":\d+,"popup":\{"value":"((?:[^"\\]|\\.)*)"/g)) {
      const id = /\b(?:BOS|CAM|CHE|SOM|MWR)\d{3}[A-Z]?\b/.exec(m[3])?.[0]; if (id) pos.set(id, [+m[1], +m[2]]);
    }
    const ev: CityEvent[] = [], strip = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#039;/g, '’').replace(/\s+/g, ' ').trim();
    const rows = h.split('<div class="views-row">').slice(1); if (!rows.length && !/Discharge Details/.test(h)) throw new Error('MWRA page layout changed');
    for (const row of rows) {
      const times = [...row.matchAll(/<time datetime="([^"]+)"/g)].map((m) => ts(m[1])), field = (n: string) => strip(new RegExp(`<strong>${n}:?\\s*</strong>([\\s\\S]*?)</div>`).exec(row)?.[1] ?? '');
      const num = field('CSO Number'), m = /^(\S+?):\s*(.+)$/.exec(num); if (!m || !times[0]) continue;
      const start = times[0], end = times[1], now = Date.now(); if (now - (end ?? start) > 5 * 864e5) continue;
      const vol = field('Volume \\(million gallons\\)'), area = field('Potentially Affected Area'), open = !end, name = m[2].replace(/ Outfall.*$/, '').replace(/ CSO (Storage and )?Treatment Facility/, ''), at = pos.get(m[1]), recent = now - (end ?? now) < 2 * 864e5;
      ev.push({
        id: `mwra-cso:${m[1]}-${start}`, kind: 'water-quality', source: 'mwra-cso', title: open ? `Sewer overflow under way at ${name}` : `Sewer overflow at ${name}`,
        detail: `Combined sewer discharge, ${/untreated/i.test(vol) ? 'untreated' : 'treated'}${/^[\d.]+/.test(vol) ? `, ${/^[\d.]+/.exec(vol)![0]} million gallons` : ', volume not yet reported'}. ${recent ? 'Avoid contact with the water for 48 hours. ' : ''}Affects ${area.replace(/-/, ': ')}.`,
        ...(at ? { lat: at[0], lon: at[1] } : {}), place: area.split('-').slice(1).join('-').trim() || area, t: start, start, end, severity: recent ? 2 : 0,
        basis: recent ? 'observed' : 'historical', url: 'https://www.mwra.com/harbor/html/cso_reporting.htm', props: { outfall: m[1], at: field('Outfall Location'), rainIn: field('Event Rainfall \\(inches\\)'), volume: vol },
      });
    }
    ctx.setEvents(ev.slice(0, 40));
  },
});

const reservoirs = defineAdapter({
  id: 'mwra-reservoirs',
  intervalMs: 24 * 3600e3,
  async poll(ctx) {
    const h = await ctx.text('https://www.mwra.com/your-water-system/reservoirs-watersheds/water-supply-demand'), text = h.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' '), out: Record<string, unknown> = {}; let t = 0;
    for (const name of ['Quabbin', 'Wachusett']) {
      const m = new RegExp(`${name} Reservoir Levels On (\\w+ \\d+) ?, (\\d{4}): Elevation: ([\\d.]+) feet Volume: [\\d.]+ billion gallons \\(([\\d,]+) million gallons\\) Capacity: ([\\d.]+) ?%`).exec(text); if (!m) continue;
      const at = Date.parse(`${m[1]} ${m[2]} 12:00 UTC`); t = Math.max(t, at); out[name.toLowerCase()] = { elevationM: r(+m[3] * FT), volumeMgal: +m[4].replace(/,/g, ''), capacityPct: +m[5], date: m[1] + ' ' + m[2] };
    }
    if (!t) throw new Error('reservoir figures not found on MWRA page');
    const dem = /In (\w+ \d{4}) ?, overall demand on the MWRA system was ([\d.]+) million gallons per day/.exec(text);
    ctx.env('reservoirs', { ...out, ...(dem ? { demandMgd: +dem[2], demandMonth: dem[1] } : {}) }, t);
  },
});

export default [tide, currents, ndbc, neracoos, usgs, nwps, cso, reservoirs];
