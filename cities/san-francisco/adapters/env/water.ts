import { fill, harborCurrent, harborWind, riverGauges, SOURCES, tide as fetchTide, tideFloodLevels, tidePredictions, waterGauges, waterTemperature } from '@twinfile/feeds';
import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { BOUNDS, type CityEvent, type Entity } from '../../../../shared/model.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';

const STATION = 9414290, AT = { lat: 37.8063, lon: -122.4659 };
const CURRENTS = [
  { id: 's08010', name: 'Southampton Shoal Channel', lat: 37.91625, lon: -122.42233 },
  { id: 's09010', name: 'Oakland Outer Harbor', lat: 37.8082, lon: -122.34434 },
  { id: 's10010', name: 'Oakland Inner Harbor', lat: 37.80097, lon: -122.34775 },
];
const FLOOD: Record<string, 1 | 2 | 3> = { action: 1, minor: 2, moderate: 3, major: 3 };
const title = (s: string) => s.toLowerCase().replace(/(^|[\s,(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(At|Near|Nr|In|Of|On|To|The|Below|Above)\b/g, (w) => (w === 'Nr' ? 'near' : w.toLowerCase())).replace(/,?\s+(Ca|CA)$/, '');
const nextTurn = (rows: { t: number; type: 'H' | 'L'; levelM: number }[], now: number) => rows.find((row) => row.t >= now);

const tide = defineAdapter({
  id: 'tide-san-francisco',
  intervalMs: 6 * 60e3,
  staleAfterMs: 45 * 60e3,
  async poll(ctx) {
    const rec = await fetchTide({ station: STATION });
    const [wind, pred, flood, water] = await Promise.all([
      harborWind({ station: STATION }).catch(() => undefined),
      tidePredictions({ station: STATION, datum: 'MSL' }).catch(() => undefined),
      tideFloodLevels({ station: STATION }).catch(() => undefined),
      waterTemperature({ station: STATION }).catch(() => undefined),
    ]);
    const turn = pred ? nextTurn(pred.highLow, Date.now()) : undefined;
    ctx.env('tide', {
      levelMsl: +rec.levelMsl.toFixed(2), trend: rec.trend, rateMPerH: +rec.rateMPerH.toFixed(2),
      datum: 'MSL', station: `NOAA ${STATION} San Francisco`,
      waterTempC: water?.valueC, waterTempStation: water ? `NOAA ${STATION} San Francisco` : undefined,
      windMps: wind?.speedMps, gustMps: wind?.gustMps, windFromDeg: wind?.fromDeg,
      nextTide: turn?.type, nextTideAt: turn?.t, nextTideM: turn ? +turn.levelM.toFixed(2) : undefined,
      floodMinorM: flood?.minorM, floodModerateM: flood?.moderateM, floodMajorM: flood?.majorM,
    }, rec.t);
    ctx.setEntities([{
      id: `tide-san-francisco:${STATION}`, kind: 'gauge', source: 'tide-san-francisco', basis: 'observed', label: 'San Francisco tide gauge', ...AT, t: rec.t,
      props: {
        readings: readings([
          ['Water level', rec.levelMsl, 'm above mean sea level'], ['Change', rec.rateMPerH, 'm an hour'],
          ['Water', water?.valueC, '°C'], ['Wind', wind?.speedMps, 'm/s'], ['Gust', wind?.gustMps, 'm/s'],
        ]),
        status: rec.trend, url: fill(SOURCES.coops.stationPage, { station: STATION }, false),
      },
    }]);
  },
});

const currents = defineAdapter({
  id: 'harbor-currents',
  intervalMs: 12 * 60e3,
  async poll(ctx) {
    const out: Entity[] = [];
    for (const station of CURRENTS) {
      const rec = await harborCurrent({ station: station.id }).catch(() => undefined);
      if (!rec) continue;
      out.push({
        id: `harbor-currents:${station.id}`, kind: 'buoy', source: 'harbor-currents', basis: 'observed',
        label: station.name, lat: station.lat, lon: station.lon, t: rec.t, heading: rec.towardDeg,
        props: { readings: readings([['Current', rec.speedMps, 'm/s'], ['Current toward', rec.towardDeg, '°']]), status: 'San Francisco Bay PORTS', url: fill(SOURCES.coops.ports, { port: 'sf' }, false) },
      });
      if (station.id === 's08010') ctx.env('harborCurrent', { mps: +rec.speedMps.toFixed(2), towardDeg: rec.towardDeg, station: station.name }, rec.t);
    }
    if (!out.length) throw new Error('no current PORTS current meters in San Francisco Bay');
    ctx.setEntities(out);
  },
});

const usgs = defineAdapter({
  id: 'usgs-water',
  intervalMs: 15 * 60e3,
  optional: ['USGS_API_KEY'],
  async poll(ctx) {
    const rows = await waterGauges({ bounds: BOUNDS, apiKey: ctx.secret('USGS_API_KEY'), skipWells: true, timeoutMs: 60_000 });
    const out: Entity[] = rows.map((row) => ({
      id: row.id, kind: 'gauge', source: 'usgs-water', basis: 'observed',
      label: row.name ? title(row.name) : 'USGS ' + row.id.replace('usgs-water:USGS-', ''),
      lat: row.lat, lon: row.lon, t: row.t,
      props: { readings: readings(row.readings.map((x) => [x.param, x.value, x.unit])), status: row.siteType, url: fill(SOURCES.usgsWater.sitePage, { site: row.id.replace('usgs-water:', '') }, false) },
    }));
    ctx.setEntities(out);
  },
});

const rivers = defineAdapter({
  id: 'nwps',
  intervalMs: 20 * 60e3,
  async poll(ctx) {
    const rows = await riverGauges({ bounds: BOUNDS, timeoutMs: 40_000 });
    const gauges = rows.filter((row) => row.station !== 'FTPC1');
    const events: CityEvent[] = [];
    let newest = 0;
    for (const row of gauges) {
      newest = Math.max(newest, row.t);
      const sev = FLOOD[row.category], fsev = row.forecastCategory ? FLOOD[row.forecastCategory] : undefined;
      if (sev || fsev) events.push({
        id: 'nwps:flood-' + row.station, kind: 'flood', source: 'nwps',
        title: `${row.name}: ${sev ? `at ${row.category} stage` : `forecast to reach ${row.forecastCategory} stage`}`,
        lat: row.lat, lon: row.lon, t: row.t, start: sev ? row.t : row.forecastT, severity: (sev ?? fsev)!,
        basis: sev ? 'observed' : 'estimated', url: fill(SOURCES.nwps.gaugePage, { station: row.station }, false),
        props: { stageM: row.stageM },
      });
    }
    ctx.env('rivers', { gauges: gauges.map((row) => ({ id: row.station, name: row.name, lat: row.lat, lon: row.lon, stageM: row.stageM, category: row.category, t: row.t })) }, newest || Date.now());
    ctx.setEvents(events);
    ctx.setEntities(gauges.map((row) => ({
      id: row.id, kind: 'gauge', source: 'nwps', basis: 'observed', label: row.name, lat: row.lat, lon: row.lon, t: row.t,
      props: { readings: readings([['Stage', row.stageM, 'm']]), status: row.category, url: fill(SOURCES.nwps.gaugePage, { station: row.station }, false) },
    })));
  },
});

export default [tide, currents, usgs, rivers];
