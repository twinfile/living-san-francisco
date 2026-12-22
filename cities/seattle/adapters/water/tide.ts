import { tide } from '@twinfile/feeds';
import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';

/**
 * The tide in Elliott Bay, from NOAA's gauge on the Seattle waterfront (station 9447130). The scene's water rises and
 * falls with `levelMsl`. This is the whole of a hand-written feed: fetch, shape, hand over. Keep it this small.
 */
const STATION = 9447130, AT = { lat: 47.6026, lon: -122.3393 };

export default defineAdapter({
  id: 'tide-seattle',
  intervalMs: 6 * 60e3,
  staleAfterMs: 45 * 60e3,
  async poll(ctx) {
    const rec = await tide({ station: STATION });
    ctx.env('tide', { levelMsl: +rec.levelMsl.toFixed(2), trend: rec.trend, rateMPerH: +rec.rateMPerH.toFixed(2), datum: 'MSL', station: `NOAA ${STATION} Seattle` }, rec.t);
    ctx.setEntities([{
      id: `tide-seattle:${STATION}`, kind: 'gauge', source: 'tide-seattle', basis: 'observed', label: 'Seattle tide gauge', ...AT, t: rec.t,
      props: { readings: readings([['Water level', rec.levelMsl, 'm above mean sea level'], ['Change', rec.rateMPerH, 'm an hour']]), status: rec.trend, url: `https://tidesandcurrents.noaa.gov/stationhome.html?id=${STATION}` },
    }]);
  },
});
