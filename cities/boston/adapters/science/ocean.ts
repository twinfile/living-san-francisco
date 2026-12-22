import { defineAdapter, ts, csv, distM } from '../../../../server/src/core/adapter.ts';
import { CENTER, type Entity } from '../../../../shared/model.ts';

const rows = (t: string) => csv(t).slice(1); // ERDDAP puts units in the second line
const enc = (q: string) => q.replace(/>/g, '%3E').replace(/</g, '%3C').replace(/"/g, '%22');

const argo = defineAdapter({
  id: 'argo-floats',
  intervalMs: 6 * 3600e3,
  async poll(ctx) {
    const q = enc('platform_number,time,latitude,longitude&time>=now-15days&latitude>=38&latitude<=45&longitude>=-72&longitude<=-62&distinct()');
    const latest = new Map<string, any>();
    for (const r of rows(await ctx.text('https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.csv?' + q, { timeoutMs: 60000 }))) { const p = latest.get(r.platform_number); if (!p || r.time > p.time) latest.set(r.platform_number, r); }
    ctx.setEntities([...latest.values()].map((r): Entity => ({ id: 'argo-floats:' + r.platform_number, kind: 'buoy', source: 'argo-floats', basis: 'observed', label: `Argo float ${r.platform_number}`, lat: +r.latitude, lon: +r.longitude, t: ts(r.time)!, props: { status: 'Drifting profiler, last surfaced position', km: Math.round(distM(+r.latitude, +r.longitude, CENTER.lat, CENTER.lon) / 1000), url: `https://fleetmonitoring.euro-argo.eu/float/${r.platform_number}` } })));
  },
});

const gliders = defineAdapter({
  id: 'ocean-gliders',
  intervalMs: 2 * 3600e3,
  async poll(ctx) {
    const B = 'https://gliders.ioos.us/erddap/tabledap', list = rows(await ctx.text(`${B}/allDatasets.csv?` + enc('datasetID,minTime,maxTime,minLatitude,maxLatitude,minLongitude,maxLongitude&maxTime>=now-4days&minLatitude<=44.5&maxLatitude>=40&minLongitude<=-66.5&maxLongitude>=-72.5'), { timeoutMs: 60000 }).catch((e) => { if (e.status === 404) return 'a\nb\n'; throw e; })), out: Entity[] = [];
    for (const g of list.slice(0, 6)) {
      if (!g.datasetID) continue;
      const last = rows(await ctx.text(`${B}/${g.datasetID}.csv?` + enc('time,latitude,longitude&time>=max(time)-1day&distinct()'), { timeoutMs: 60000 })).filter((r) => r.latitude && r.latitude !== 'NaN').at(-1); if (!last) continue;
      out.push({ id: 'ocean-gliders:' + g.datasetID, kind: 'buoy', source: 'ocean-gliders', basis: 'observed', label: `Ocean glider ${g.datasetID.split('-')[0]}`, lat: +last.latitude, lon: +last.longitude, t: ts(last.time)!, props: { class: 'glider', status: `Underwater robot, at sea since ${String(g.minTime).slice(0, 10)}`, km: Math.round(distM(+last.latitude, +last.longitude, CENTER.lat, CENTER.lon) / 1000), url: `https://gliders.ioos.us/map/?region=deployment:${g.datasetID}` } });
    }
    ctx.setEntities(out);
  },
});

/** Satellite sea-surface temperature, a day or so old, sampled across Massachusetts Bay. */
const sst = defineAdapter({
  id: 'mur-sst',
  intervalMs: 6 * 3600e3,
  async poll(ctx) {
    const q = 'analysed_sst[(last)][(42.0):15:(42.6)][(-70.8):15:(-70.2)]'.replace(/\[/g, '%5B').replace(/\]/g, '%5D');
    const r = rows(await ctx.text('https://coastwatch.pfeg.noaa.gov/erddap/griddap/jplMURSST41.csv?' + q, { timeoutMs: 60000 })).filter((x) => x.analysed_sst && x.analysed_sst !== 'NaN'), v = r.map((x) => +x.analysed_sst);
    if (!v.length) throw new Error('no SST values');
    ctx.env('sst', { meanC: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100, minC: Math.min(...v), maxC: Math.max(...v), grid: r.map((x) => [+x.latitude, +x.longitude, Math.round(+x.analysed_sst * 100) / 100]), source: 'JPL MUR v4.1 via NOAA CoastWatch', area: 'Massachusetts Bay' }, ts(r[0].time));
  },
});

export default [argo, gliders, sst];
