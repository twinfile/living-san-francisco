import { earthquakes } from '@twinfile/feeds';
import { defineAdapter, distM } from '../../core/adapter.ts';
import { CENTER, type CityEvent } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';

/** Earthquakes within 400 km of the city, and the significant ones anywhere, from the USGS. */
export default defineAdapter({
  id: 'usgs-earthquakes',
  intervalMs: 5 * 60e3,
  async poll(ctx) {
    const now = Date.now();
    const rows = await earthquakes({ at: CENTER, radiusKm: 400, days: 14, includeSignificant: true });
    const ev: CityEvent[] = [];
    for (const q of rows) {
      const km = Math.round(distM(q.lat, q.lon, CENTER.lat, CENTER.lon) / 1000);
      const local = km <= 400;
      if (!local && q.mag < 6 && km > 1500) continue;
      ev.push({
        id: 'usgs-earthquakes:' + q.id.replace(/^usgs:/, ''), kind: 'earthquake', source: 'usgs-earthquakes',
        title: `Magnitude ${q.mag.toFixed(1)} ${q.kind === 'earthquake' ? 'earthquake' : q.kind}, ${q.place}`,
        detail: `${km} km from ${CITY.name}, ${Math.round(q.depthKm)} km deep.${q.felt ? ` ${q.felt} people reported feeling it.` : ''}`,
        lat: q.lat, lon: q.lon, place: q.place, t: q.t, start: q.t,
        severity: local ? (q.mag >= 3.5 ? 2 : q.mag >= 2.3 ? 1 : 0) : 0,
        basis: now - q.t < 2 * 864e5 ? 'observed' : 'historical', url: q.url, expires: q.t + (local ? 14 : 3) * 864e5,
        props: { mag: q.mag, depthKm: q.depthKm, km, felt: q.felt, local },
      });
    }
    ctx.setEvents(ev);
  },
});
