import { alertsActive, fill, SOURCES, stormReports } from '@twinfile/feeds';
import { defineAdapter, plain, redact } from '../../../../server/src/core/adapter.ts';
import { BOUNDS, inBounds, type CityEvent } from '../../../../shared/model.ts';

const ZONES = ['MAZ005', 'MAZ006', 'MAZ007', 'MAZ013', 'MAZ014', 'MAZ015', 'MAZ016', 'MAZ018', 'MAZ019', 'MAC009', 'MAC017', 'MAC021', 'MAC023', 'MAC025', 'ANZ230', 'ANZ231', 'ANZ251'];
/** Non-weather messages belong to the civic emergency adapter. */
const CIVIL = /child abduction|amber|blue alert|civil|law enforcement|911|local area emergency|evacuation|shelter|hazardous materials|nuclear|radiological|administrative|test|missing|ashanti|demo/i;
const sentence = (s: string) => s[0] + s.slice(1).toLowerCase();
const clock = (t: number) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(t);

const alerts = defineAdapter({
  id: 'nws-alerts',
  intervalMs: 60e3,
  staleAfterMs: 10 * 60e3,
  async poll(ctx) {
    const rows = await alertsActive({ zones: ZONES });
    const ev: CityEvent[] = [], seen = new Set<string>();
    for (const a of rows) {
      if (CIVIL.test(a.event)) continue;
      const start = a.start, end = a.end;
      const key = a.event + a.area + start; if (seen.has(key)) continue; seen.add(key);
      ev.push({
        id: 'nws-alerts:' + a.id.replace(/^nws:/, ''), kind: /Air Quality/.test(a.event) ? 'air-quality' : 'weather-alert', source: 'nws-alerts',
        title: sentence(a.event) + (start && start > Date.now() + 3600e3 ? ` from ${clock(start)}` : '') + (end ? ` until ${clock(end)}` : ''),
        detail: plain([a.headline, String(a.description ?? '').replace(/\n(?!\n)/g, ' ')].filter(Boolean).join('. '), 700),
        ...(a.lat != null && a.lon != null && inBounds(a.lat, a.lon, 0.3) ? { lat: a.lat, lon: a.lon } : {}), place: plain(a.area, 120), t: a.t, start, end, severity: a.severity,
        basis: a.basis, url: fill(SOURCES.nws.office, { office: 'box' }, false), expires: a.expires,
        props: { event: a.event, urgency: a.urgency, certainty: a.certainty, office: a.office, ...(a.polygon ? { polygon: a.polygon } : {}) },
      });
    }
    ctx.setEvents(ev);
  },
});

/** NWS local storm reports: snow totals, wind damage, flooding seen by spotters. */
const lsr = defineAdapter({
  id: 'storm-reports',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const rows = await stormReports({ offices: ['BOX'], bounds: BOUNDS, padDeg: 0.05, timeoutMs: 40_000 });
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

export default [alerts, lsr];
