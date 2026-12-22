import { defineAdapter, ts, distM, plain, xmlAll, xmlText, bearing } from '../../../../server/src/core/adapter.ts';
import { CENTER, type CityEvent, type Entity } from '../../../../shared/model.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';

const tsunami = defineAdapter({
  id: 'tsunami',
  intervalMs: 5 * 60e3,
  async poll(ctx) {
    const x = await ctx.text('https://www.tsunami.gov/events/xml/PAAQAtom.xml'), ev: CityEvent[] = [];
    if (!/<feed/.test(x)) throw new Error('tsunami feed is not Atom');
    for (const e of xmlAll(x, 'entry')) {
      const text = plain(e.inner, 4000), cat = /Category:\s*(Warning|Watch|Advisory|Information|Threat)/i.exec(text)?.[1] ?? /\b(Warning|Watch|Advisory)\b/.exec(xmlText(x, 'title'))?.[1], t = ts(xmlText(e.inner, 'updated'));
      // only what concerns this coast; Pacific bulletins are not Boston's business
      if (!cat || !t || /Information/i.test(cat) || !/East Coast|Atlantic|Massachusetts|New England|Maine/i.test(text) || Date.now() - t > 864e5) continue;
      ev.push({ id: 'tsunami:' + t, kind: 'weather-alert', source: 'tsunami', title: `Tsunami ${cat.toLowerCase()}, US East Coast`, detail: plain(text, 400), t, severity: /Warning/i.test(cat) ? 3 : 2, basis: 'observed', url: 'https://www.tsunami.gov/', expires: t + 864e5, props: {} });
    }
    ctx.setEvents(ev);
    ctx.env('tsunami', { active: ev.length, latest: xmlText(x, 'title') }, ts(xmlText(x, 'updated')) ?? Date.now());
  },
});

/** Weather balloons heard by SondeHub volunteers. Receiver callsigns and positions are not kept. */
const sondes = defineAdapter({
  id: 'radiosondes',
  intervalMs: 2 * 60e3,
  async poll(ctx) {
    const d = await ctx.json<Record<string, any>>(`https://api.v2.sondehub.org/sondes?lat=${CENTER.lat}&lon=${CENTER.lon}&distance=450000&last=10800`), out: Entity[] = [];
    for (const [serial, s] of Object.entries(d)) {
      const t = ts(s.datetime); if (!t || Date.now() - t > 3 * 36e5 || s.lat == null) continue;
      const age = Date.now() - t, down = s.vel_v < -1;
      out.push({ id: 'radiosondes:' + serial, kind: 'other', source: 'radiosondes', basis: 'observed', label: `Weather balloon ${s.type ?? ''}`.trim(), lat: s.lat, lon: s.lon, alt: s.alt, heading: s.heading, speed: s.vel_h, t, expires: t + 3 * 36e5, props: { layer: 'sky', class: 'balloon', status: age > 15 * 60e3 ? 'last heard' : down ? 'falling' : 'rising', readings: readings([['Altitude', s.alt / 1000, 'km'], ['Temperature', s.temp, '°C'], ['Humidity', s.humidity, '%'], ['Vertical speed', s.vel_v, 'm/s'], ['Wind', s.vel_h, 'm/s']]), km: Math.round(distM(s.lat, s.lon, CENTER.lat, CENTER.lon) / 1000), toward: Math.round(bearing(CENTER.lat, CENTER.lon, s.lat, s.lon)), url: `https://sondehub.org/${serial}` } });
    }
    ctx.setEntities(out);
  },
});

const seismographs = defineAdapter({
  id: 'seismographs',
  intervalMs: 24 * 3600e3,
  async poll(ctx) {
    const txt = await ctx.text(`https://service.iris.edu/fdsnws/station/1/query?minlatitude=42.15&maxlatitude=42.58&minlongitude=-71.34&maxlongitude=-70.74&level=station&format=text&endafter=${new Date().toISOString().slice(0, 10)}`);
    const out = new Map<string, Entity>();
    for (const l of txt.split('\n').slice(1)) {
      const [net, sta, la, lo, el, name] = l.split('|'); if (!sta || net === 'SY') continue;
      const key = `${(+la).toFixed(3)},${(+lo).toFixed(3)}`; if (out.has(key)) continue;
      // a station list, not live data: the timestamp is when we confirmed it is still operating
      out.set(key, { id: `seismographs:${net}-${sta}`, kind: 'sensor', source: 'seismographs', basis: 'observed', label: `Seismograph, ${name}`, lat: +la, lon: +lo, alt: +el, t: Date.now(), props: { network: ({ NE: 'New England Seismic Network', NP: 'USGS strong motion', PN: 'school seismograph' } as Record<string, string>)[net] ?? net, station: sta } });
    }
    if (!out.size) throw new Error('no stations returned');
    ctx.setEntities([...out.values()]);
  },
});

// earthquakes themselves are an engine feed: server/src/adapters/science/earth.ts
export default [tsunami, sondes, seismographs];
