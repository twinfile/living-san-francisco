import { fill, harborCurrent, harborWind, ndbcLatest, ndbcStation, neracoosPlatforms, riverGauges, SOURCES, tideDatums, tideFloodLevels, tideLevel, tidePredictions, waterGauges, waterTemperature } from '@twinfile/feeds';
import { defineAdapter, ts, FT } from '../../../../server/src/core/adapter.ts';
import { BOUNDS, inBounds, type CityEvent, type Entity } from '../../../../shared/model.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';

const STATION = 8443970, AT = { lat: 42.3539, lon: -71.0503 };
const r = (v: number, n = 2) => Math.round(v * 10 ** n) / 10 ** n;

const tide = defineAdapter({
  id: 'tide-boston',
  intervalMs: 6 * 60e3,
  staleAfterMs: 45 * 60e3,
  async poll(ctx) {
    const now = Date.now();
    let ref = ctx.cacheGet<any>('ref');
    if (!ref) {
      const [d, f] = await Promise.all([tideDatums({ station: STATION }), tideFloodLevels({ station: STATION })]);
      const stage = (m: number | undefined) => (m === undefined ? undefined : r(m - d.mllwM, 3)); // published above station datum
      ref = { mslAboveMllw: d.mslM - d.mllwM, mhhw: r(d.mhhwM - d.mllwM, 3), minor: stage(f.minorM), moderate: stage(f.moderateM), major: stage(f.majorM) };
      ctx.cacheSet('ref', ref, 7 * 864e5);
    }
    let pred = ctx.cacheGet<{ six: [number, number][]; hilo: { t: number; type: 'H' | 'L'; m: number }[] }>('pred');
    if (!pred) {
      const p = await tidePredictions({ station: STATION, datum: 'MLLW', hours: 96, intervalMin: 6 });
      pred = { six: p.samples.map((row) => [row.t, row.levelM]), hilo: p.highLow.map((row) => ({ t: row.t, type: row.type, m: r(row.levelM) })) };
      ctx.cacheSet('pred', pred, 6 * 3600e3);
    }
    const at = (t: number) => {
      const i = pred!.six.findIndex((p) => p[0] > t); if (i < 1) return undefined;
      const [t0, v0] = pred!.six[i - 1], [t1, v1] = pred!.six[i]; return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    };
    const o = await tideLevel({ station: STATION, datum: 'MLLW', rangeHours: 2 });
    const last = o.samples.at(-1); if (!last) throw new Error('CO-OPS water level: no observations');
    const t = last.t, level = last.levelM, p = at(t), next = pred.hilo.filter((x) => x.t > now).slice(0, 5), curve: { t: number; m: number }[] = [];
    for (let x = now - 6 * 3600e3; x <= now + 42 * 3600e3; x += 1800e3) { const m = at(x); if (m !== undefined) curve.push({ t: Math.round(x / 1000) * 1000, m: r(m) }); }
    let wt: { v: number; station: string } | undefined;
    for (const [s, name] of [['8443970', 'Boston'], ['44013', 'NDBC 44013, 16 nm offshore']]) {
      if (wt) break;
      const e = s === '44013' ? (ctx.getEnv('sea')?.value as any)?.waterTempC : undefined;
      if (e !== undefined) { wt = { v: e, station: name }; break; }
      if (s !== '44013') {
        const w = ctx.cacheGet<{ v?: number }>('wt') ?? await waterTemperature({ station: s }).then((j) => ({ v: j.valueC }), () => ({ v: undefined }));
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
      id: 'tide-boston:8443970', kind: 'gauge', source: 'tide-boston', basis: 'observed', label: 'Boston tide gauge', ...AT, t,
      props: { readings: readings([['Water level', level, 'm MLLW'], ['Predicted', p, 'm MLLW'], ['Surge', p === undefined ? undefined : level - p, 'm'], ['Minor flood stage', ref.minor, 'm MLLW']]), status: value.trend, url: fill(SOURCES.coops.stationPage, { station: STATION }, false) },
    }]);
    const ev: CityEvent[] = [];
    for (const h of pred.hilo) {
      if (h.type !== 'H' || h.t < now || h.t > now + 36 * 3600e3 || h.m < ref.mhhw + 0.45) continue; // well above the mean higher high water: perigean "king" tides
      ev.push({ id: `tide-boston:king-${h.t}`, kind: 'flood', source: 'tide-boston', title: `Very high tide predicted: ${r(h.m / FT, 1)} ft in Boston Harbor`, detail: `Astronomical prediction ${h.m} m above MLLW; minor flooding begins near ${ref.minor} m.`, lat: AT.lat, lon: AT.lon, place: 'Boston Harbor', t: now - (now % 864e5), start: h.t - 3600e3, end: h.t + 3600e3, severity: h.m >= ref.minor ? 2 : 1, basis: 'scheduled', expires: h.t + 3 * 3600e3, props: {} });
    }
    ctx.setEvents(ev);
  },
});

const currents = defineAdapter({
  id: 'harbor-currents',
  intervalMs: 12 * 60e3,
  async poll(ctx) {
    const [c, w] = await Promise.all([
      harborCurrent({ station: 'bh0101' }),
      harborWind({ station: 8444069 }).catch(() => undefined),
    ]);
    ctx.setEntities([{
      id: 'harbor-currents:bh0101', kind: 'buoy', source: 'harbor-currents', basis: 'observed', label: 'Castle Island current meter', lat: 42.34086, lon: -71.01234, t: c.t,
      heading: c.towardDeg, props: { readings: readings([['Current', c.speedMps, 'm/s'], ['Current toward', c.towardDeg, '°'], ['Wind', w?.speedMps, 'm/s'], ['Gust', w?.gustMps, 'm/s'], ['Wind from', w?.fromDeg, '°']]), status: 'Boston Harbor PORTS', url: fill(SOURCES.coops.ports, { port: 'bh' }, false) },
    }]);
    ctx.env('harborCurrent', { mps: r(c.speedMps), towardDeg: c.towardDeg, station: 'Boston Harbor PORTS bh0101' }, c.t);
  },
});

const SEA_BOX = { south: 41.6, north: 43.15, west: -71.1, east: -69.8 };

const ndbc = defineAdapter({
  id: 'ndbc',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const [main, all] = await Promise.allSettled([
      ndbcStation({ station: '44013', maxAgeMs: 3 * 3600e3 }),
      ndbcLatest({ bounds: SEA_BOX, skipIds: ['BHBM3', 'CSIM3'], maxAgeMs: 4 * 3600e3 }),
    ]);
    if (main.status === 'rejected' && all.status === 'rejected') throw main.reason;
    if (main.status === 'fulfilled' && main.value.length) {
      const rows = main.value, first = <K extends keyof typeof rows[0]>(k: K) => { for (const o of rows) { const v = o[k]; if (typeof v === 'number') return v; } return undefined; };
      const vis = first('visibilityNmi');
      ctx.env('sea', JSON.parse(JSON.stringify({ waveM: first('waveM'), periodS: first('periodS'), dirDeg: first('dirDeg'), waterTempC: first('waterTempC'), windMps: first('windMps'), windDir: first('windDir'), visibilityM: vis === undefined ? undefined : r(vis * 1852, 0), gustMps: first('gustMps'), airTempC: first('airTempC'), pressureHpa: first('pressureHpa'), station: 'NDBC 44013, 16 nm east of Boston' })), rows[0]!.t);
    }
    if (all.status !== 'fulfilled') return;
    const out: Entity[] = [];
    for (const o of all.value) {
      const rd = readings([['Waves', o.waveM, 'm'], ['Wave period', o.periodS, 's'], ['Wave direction', o.dirDeg, '°'], ['Wind', o.windMps, 'm/s'], ['Gust', o.gustMps, 'm/s'], ['Wind from', o.windDir, '°'], ['Air', o.airTempC, '°C'], ['Water', o.waterTempC, '°C'], ['Pressure', o.pressureHpa, 'hPa']]);
      if (!rd.length) continue;
      out.push({ id: 'ndbc:' + o.station, kind: 'buoy', source: 'ndbc', basis: 'observed', label: (o.name ?? 'NDBC ' + o.station).replace(/^\d{7} - /, '').replace(/\b([A-Z]{3,})\b/g, (w: string) => (/^(NOS|NDBC)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase())), lat: o.lat, lon: o.lon, t: o.t, props: { readings: rd, status: 'Station ' + o.station, url: fill(SOURCES.ndbc.stationPage, { station: o.station }, false) } });
    }
    ctx.setEntities(out);
  },
});

/** NERACOOS BuoyBarn: UMaine buoy A01, Stone Living Lab, Scituate, Gloucester, CDIP. NDBC's own stations are skipped. */
const neracoos = defineAdapter({
  id: 'neracoos',
  intervalMs: 30 * 60e3,
  async poll(ctx) {
    const rows = await neracoosPlatforms({ bounds: { south: 42, west: -71.34, north: 42.85, east: -70.1 }, timeoutMs: 40_000, maxBytes: 60e6 });
    const SHORT = (n: string) => (/^Sea (water level|surface height)/.test(n) ? (/NAVD/.test(n) ? 'Water level, NAVD88' : 'Water level above mean') : n.replace(/ Temperature$/, ' temperature'));
    ctx.setEntities(rows.map((row): Entity => ({
      id: 'neracoos:' + row.station.replace(/\s+/g, '_'), kind: /gauge|harbor$/i.test(row.name) ? 'gauge' : 'buoy', source: 'neracoos', basis: 'observed',
      label: row.station === 'A01' ? 'Massachusetts Bay buoy A01' : /^SLL/.test(row.station) ? row.name.replace(/_/g, ' ') : String(row.name || row.station).replace(/_/g, ' '),
      lat: row.lat, lon: row.lon, t: row.t,
      props: { readings: readings(row.readings.map((x) => [SHORT(x.name), x.value, x.unit])), status: row.attribution, url: fill(SOURCES.neracoos.platformPage, { id: row.station }, false) },
    })));
  },
});

const title = (s: string) => s.toLowerCase().replace(/(^|[\s,(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(At|Near|Nr|In|Of|On|To|The|Below|Above)\b/g, (w) => (w === 'Nr' ? 'near' : w.toLowerCase())).replace(/,?\s+(Ma|MA)$/, '').replace(/\bR\b/, 'River').replace(/\bBk\b|\bBrk\b/, 'Brook').replace(/\bRes\.?(?=[,\s]|$)/, 'Reservoir').replace(/,(?=\S)/g, ', ');

const usgs = defineAdapter({
  id: 'usgs-water',
  intervalMs: 15 * 60e3,
  optional: ['USGS_API_KEY'],
  async poll(ctx) {
    const rows = await waterGauges({ bounds: BOUNDS, apiKey: ctx.secret('USGS_API_KEY'), timeoutMs: 60_000 });
    const out: Entity[] = rows.filter((row) => inBounds(row.lat, row.lon)).map((row) => ({
      id: row.id, kind: 'gauge', source: 'usgs-water', basis: 'observed',
      label: row.name ? title(row.name) : 'USGS ' + row.id.replace('usgs-water:USGS-', ''),
      lat: row.lat, lon: row.lon, t: row.t,
      props: { readings: readings(row.readings.map((x) => [x.param, x.value, x.unit])), status: row.siteType, url: fill(SOURCES.usgsWater.sitePage, { site: row.id.replace('usgs-water:', '') }, false) },
    }));
    if (!out.length) throw new Error('no current USGS readings in bounds');
    ctx.setEntities(out);
  },
});

const FLOOD: Record<string, 1 | 2 | 3> = { action: 1, minor: 2, moderate: 3, major: 3 };
const nwps = defineAdapter({
  id: 'nwps',
  intervalMs: 20 * 60e3,
  async poll(ctx) {
    const rows = await riverGauges({ bounds: BOUNDS, timeoutMs: 40_000 });
    const gauges: object[] = [], ev: CityEvent[] = []; let newest = 0;
    for (const g of rows) {
      gauges.push({ id: g.station, name: g.name, lat: g.lat, lon: g.lon, stageM: g.stageM, category: g.category, forecastPeakM: g.forecastPeakM, t: g.t }); newest = Math.max(newest, g.t);
      const sev = FLOOD[g.category], fsev = g.forecastCategory ? FLOOD[g.forecastCategory] : undefined;
      if (sev || fsev) ev.push({
        id: 'nwps:flood-' + g.station, kind: 'flood', source: 'nwps', title: `${g.name}: ${sev ? `at ${g.category} stage` : `forecast to reach ${g.forecastCategory} stage`}`, lat: g.lat, lon: g.lon, t: g.t,
        start: sev ? g.t : g.forecastT, severity: (sev ?? fsev)!, basis: sev ? 'observed' : 'estimated', url: fill(SOURCES.nwps.gaugePage, { station: g.station }, false), props: { stage: g.stageM + ' m' },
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
