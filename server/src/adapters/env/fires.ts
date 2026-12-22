import { fires } from '@twinfile/feeds';
import { defineAdapter } from '../../core/adapter.ts';
import { CITY } from '../../../../shared/city.ts';
import type { CityEvent } from '../../../../shared/model.ts';

/** NASA FIRMS thermal detections in the last day, clipped to the city. */
export default defineAdapter({
  id: 'firms-fires',
  intervalMs: 15 * 60e3,
  async poll(ctx) {
    const rows = await fires({ bounds: CITY.bounds });
    const ev: CityEvent[] = rows.map((f) => ({
      id: 'firms-fires:' + f.id.replace(/^firms:/, ''), kind: 'fire', source: 'firms-fires',
      title: `Fire detection${f.frpMw !== undefined ? `, ${Math.round(f.frpMw)} MW` : ''}`,
      detail: [f.satellite, f.dayNight, f.confidence && `confidence ${f.confidence}`].filter(Boolean).join(' · ') || undefined,
      lat: f.lat, lon: f.lon, t: f.t, severity: (f.frpMw ?? 0) >= 50 ? 2 : 1, basis: 'observed',
      url: f.citation.url, expires: f.t + 36 * 3600e3,
      props: { satellite: f.satellite, frp: f.frpMw, confidence: f.confidence },
    }));
    ctx.setEvents(ev);
  },
});
