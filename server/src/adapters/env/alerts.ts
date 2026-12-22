import { alertsActive, fill, SOURCES } from '@twinfile/feeds';
import { defineAdapter, plain } from '../../core/adapter.ts';
import { CITY } from '../../../../shared/city.ts';
import { CENTER, inBounds, type CityEvent } from '../../../../shared/model.ts';

const CIVIL = /child abduction|amber|blue alert|civil|law enforcement|911|local area emergency|evacuation|shelter|hazardous materials|nuclear|radiological|administrative|test|missing|demo/i;
const sentence = (s: string) => s[0] + s.slice(1).toLowerCase();
const clock = (t: number) => new Intl.DateTimeFormat('en-US', { timeZone: CITY.tz, weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(t);

export default defineAdapter({
  id: 'nws-alerts',
  intervalMs: 60e3,
  staleAfterMs: 10 * 60e3,
  async poll(ctx) {
    const zones = CITY.feeds?.alerts?.zones;
    const rows = await alertsActive(zones?.length ? { zones } : { point: CENTER });
    const ev: CityEvent[] = [];
    for (const a of rows) {
      if (CIVIL.test(a.event)) continue;
      const start = a.start, end = a.end;
      ev.push({
        id: 'nws-alerts:' + a.id.replace(/^nws:/, ''), kind: /Air Quality/.test(a.event) ? 'air-quality' : 'weather-alert', source: 'nws-alerts',
        title: sentence(a.event) + (start && start > Date.now() + 3600e3 ? ` from ${clock(start)}` : '') + (end ? ` until ${clock(end)}` : ''),
        detail: plain([a.headline, String(a.description ?? '').replace(/\n(?!\n)/g, ' ')].filter(Boolean).join('. '), 700),
        ...(a.lat != null && a.lon != null && inBounds(a.lat, a.lon, 0.3) ? { lat: a.lat, lon: a.lon } : {}),
        place: plain(a.area, 120), t: a.t, start, end, severity: a.severity, basis: a.basis,
        url: CITY.feeds?.alerts?.office ? fill(SOURCES.nws.office, { office: CITY.feeds.alerts.office }, false) : a.url, expires: a.expires,
        props: { event: a.event, urgency: a.urgency, certainty: a.certainty, office: a.office, ...(a.polygon ? { polygon: a.polygon } : {}) },
      });
    }
    ctx.setEvents(ev);
  },
});
