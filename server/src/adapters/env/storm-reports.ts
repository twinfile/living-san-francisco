import { stormReports } from '@twinfile/feeds';
import { defineAdapter, plain, redact } from '../../core/adapter.ts';
import { BOUNDS, type CityEvent } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';

const sentence = (s: string) => s[0] + s.slice(1).toLowerCase();

export default defineAdapter({
  id: 'storm-reports',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const offices = CITY.feeds?.alerts?.stormOffices;
    if (!offices?.length) return;
    const rows = await stormReports({ offices, bounds: BOUNDS, padDeg: 0.05, timeoutMs: 40_000 });
    const ev: CityEvent[] = rows.map((p) => {
      const q = p.magnitude ? ` ${p.magnitude} ${String(p.unit ?? '').toLowerCase() === 'inch' ? 'in' : String(p.unit ?? '').toLowerCase()}` : '';
      return {
        id: `storm-reports:${p.code}-${p.t}-${p.lat.toFixed(2)}-${p.lon.toFixed(2)}`, kind: /FLOOD/.test(p.kind) ? 'flood' : 'weather-alert', source: 'storm-reports',
        title: `${sentence(p.kind.replace(/TSTM/, 'thunderstorm').replace(/WND/, 'wind').replace(/DMG/, 'damage').replace(/GST/, 'gust'))}${q} reported in ${String(p.city ?? '').replace(/^\d+(\.\d+)? [NSEW]+ /, '')}`,
        detail: redact(plain(p.remark ?? '', 300)) || undefined, lat: p.lat, lon: p.lon, place: p.city, t: p.t, severity: /TORNADO|DMG|FLOOD/.test(p.kind) ? 2 : 1, basis: 'observed', expires: p.t + 24 * 3600e3,
        props: { type: p.kind, magnitude: q.trim() || undefined, reporter: p.reporter },
      };
    });
    ctx.setEvents(ev);
  },
});
