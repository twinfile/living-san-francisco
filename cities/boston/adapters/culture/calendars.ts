import { defineAdapter, localTime, plain, ts, xmlAll, xmlText, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import type { EventKind } from '../../../../shared/model.ts';
import { emit, guess, type Raw } from './_events.ts';

const H = 3600e3;
const day = (d = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(Date.now() + d * 86400e3));

// ---- Localist (documented public API) ------------------------------------------------------
const localist = ([
  ['mit-events', 'calendar.mit.edu', 'Cambridge'], ['northeastern-events', 'calendar.northeastern.edu', 'Boston'],
  ['bc-events', 'events.bc.edu', 'Boston'], ['bentley-events', 'events.bentley.edu', 'Waltham'],
] as const).map(([id, host, city]) => defineAdapter({
  id, intervalMs: 3 * H,
  async poll(ctx: AdapterContext) {
    const raws: Raw[] = [];
    for (let page = 1; page <= 3; page++) {
      const d = await ctx.json(`https://${host}/api/2/events?days=7&pp=100&page=${page}`, { timeoutMs: 40000 });
      for (const { event: e } of d.events) {
        if (e.private || e.experience === 'virtual' || e.status !== 'live') continue;
        const types = (e.filters?.event_types ?? []).map((x: any) => x.name).join(' ');
        for (const { event_instance: i } of e.event_instances ?? []) {
          raws.push({ id: i.id, title: e.title, start: ts(i.start), end: ts(i.end), t: ts(e.updated_at), kind: guess(e.title + ' ' + types, 'university'), where: [e.location_name, e.address].filter(Boolean).join(', '), city,
            lat: +e.geo?.latitude || undefined, lon: +e.geo?.longitude || undefined, url: e.localist_url, allDay: i.all_day, detail: e.location_name ? `${e.location_name}${e.room_number ? ' ' + e.room_number : ''}` : undefined });
        }
      }
      if (!d.page?.next_page) break;
      await new Promise((r) => setTimeout(r, 1500)); // robots: Crawl-Delay 1
    }
    emit(ctx, id, raws, { kind: 'university', requirePlace: true });
  },
}));

// ---- Trumba (public JSON spuds) ------------------------------------------------------------
const trumba = ([['harvard-gazette-events', 'gazette', 'Cambridge'], ['tufts-events', 'tufts', 'Medford']] as const).map(([id, cal, city]) => defineAdapter({
  id, intervalMs: 4 * H,
  async poll(ctx: AdapterContext) {
    const d = await ctx.json<any[]>(`https://www.trumba.com/calendars/${cal}.json`, { timeoutMs: 40000 }), raws: Raw[] = [];
    for (const e of d) {
      const f = (l: string) => plain(e.customFields?.find((c: any) => c.label === l)?.value, 200);
      if (e.canceled || /virtual|online/i.test(e.locationType ?? '') || f('Open to Public') === 'No') continue;
      const loc = plain(String(e.location ?? '').replace(/<br\s*\/?>/gi, ', '), 160), where = [f('Building'), loc].filter(Boolean).join(', ');
      raws.push({ id: e.eventID, title: plain(plain(e.title)), start: localTime(e.startDateTime), end: localTime(e.endDateTime), kind: guess(`${e.title} ${f('Gazette Classification')}`, 'university'), where, city,
        allDay: e.allDay, cancelled: e.canceled, url: e.permaLinkUrl, detail: f('Organization/Sponsor') || f('Event Sponsor') });
    }
    emit(ctx, id, raws, { kind: 'university', requirePlace: true });
  },
}));

// ---- The Events Calendar (WordPress REST) ----------------------------------------------------
const TRIBE: [id: string, base: string, kind: EventKind, city: string, fallbackVenue?: string][] = [
  ['harvard-square-events', 'https://www.harvardsquare.com', 'community', 'Cambridge'],
  ['arboretum-events', 'https://arboretum.harvard.edu', 'community', 'Boston', 'arnold-arboretum'],
  ['aquarium-events', 'https://www.neaq.org', 'museum', 'Boston', 'aquarium'],
  ['longy-events', 'https://www.longy.edu', 'concert', 'Cambridge', 'pickman'],
  ['boston-lyric-opera', 'https://blo.org', 'concert', 'Boston'],
  ['mount-auburn-events', 'https://www.mountauburn.org', 'community', 'Cambridge', 'mount-auburn'],
  ['paul-revere-house-events', 'https://www.paulreverehouse.org', 'museum', 'Boston', 'paul-revere-house'],
  ['downtown-boston-events', 'https://www.downtownboston.org', 'community', 'Boston'],
  ['kendall-square-events', 'https://kendallsquare.org', 'community', 'Cambridge'],
  ['sowa-events', 'https://www.sowaboston.com', 'market', 'Boston', 'sowa'],
  ['everett-events', 'https://cityofeverett.com', 'community', 'Everett'],
];
const tribe = TRIBE.map(([id, base, kind, city, fb]) => defineAdapter({
  id, intervalMs: 6 * H,
  async poll(ctx: AdapterContext) {
    const raws: Raw[] = [];
    for (let page = 1; page <= 3; page++) {
      const d = await ctx.json(`${base}/wp-json/tribe/events/v1/events?per_page=50&page=${page}&start_date=${day()}&end_date=${day(8)}`, { timeoutMs: 40000 });
      for (const e of d.events ?? []) {
        const v = e.venue && !Array.isArray(e.venue) ? e.venue : undefined, where = v ? [v.venue, v.address, v.city].filter(Boolean).join(', ') : '';
        // "venue" may be out of bounds or online; a site's home venue is used only when the listing names no other place
        raws.push({ id: e.id, title: plain(plain(e.title)), start: localTime(e.start_date), end: localTime(e.end_date), t: ts(String(e.modified_utc ?? e.date_utc).replace(' ', 'T') + 'Z'), where: where || undefined, city: v?.city ?? city,
          venue: fb && (!where || e.venue?.venue == null) ? fb : undefined, lat: +v?.geo_lat || undefined, lon: +v?.geo_lng || undefined, allDay: e.all_day, url: e.url, kind: guess(`${plain(e.title)} ${(e.categories ?? []).map((c: any) => c.name).join(' ')}`, kind),
          cancelled: e.is_virtual === true });
      }
      if (!(d.total_pages > page)) break;
      await new Promise((r) => setTimeout(r, 1200));
    }
    emit(ctx, id, raws, { kind, max: 120 });
  },
}));

// ---- Boston Public Library -------------------------------------------------------------------
const bpl = defineAdapter({
  id: 'bpl-events', intervalMs: 6 * H, // robots asks for 120 s between requests
  async poll(ctx) {
    const raws: Raw[] = [];
    for (const { inner: x } of xmlAll(await ctx.text('https://bpl.bibliocommons.com/events/rss/all', { timeoutMs: 60000 }), 'item')) {
      const g = (t: string) => xmlText(x, t);
      if (g('bc:is_virtual') === 'true' || g('bc:is_cancelled') === 'true') continue;
      const start = ts(g('bc:start_date')); if (!start || start > Date.now() + 7 * 86400e3) continue;
      const loc = g('bc:location'), name = plain(xmlText(loc, 'bc:name'), 80), title = plain(plain(g('title')), 110);
      // recurring help desks and story times would swamp the map
      if (/drop-?in|esol|tech help|tutoring|homework|study|storytime|story time|office hours|printing|notary|citizenship|game time|toddler|baby/i.test(title)) continue;
      const cat = xmlAll(x, 'category').map((c) => c.inner).join(' ');
      raws.push({ id: g('link').split('/').pop()!, title, start, end: ts(g('bc:end_date')), kind: /lecture|author|talk/i.test(cat) ? 'lecture' : guess(`${title} ${cat}`, 'community'), where: name, city: 'Boston', venue: /Central Library/.test(name) ? 'bpl-central' : undefined,
        lat: +xmlText(loc, 'bc:latitude') || undefined, lon: +xmlText(loc, 'bc:longitude') || undefined, url: g('link') });
    }
    emit(ctx, 'bpl-events', raws, { kind: 'community', requirePlace: true });
  },
});

// ---- City of Boston ----------------------------------------------------------------------------
const cityEvents = defineAdapter({
  id: 'boston-gov-events', intervalMs: H,
  async poll(ctx) {
    const raws: Raw[] = [];
    for (const { inner: x } of xmlAll(await ctx.text('https://www.boston.gov/rss/events'), 'item')) {
      const html = xmlText(x, 'description').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
      // this feed prints local wall-clock time with a false "Z"
      const times = [...html.matchAll(/<time datetime="([^"]+)"/g)].map((m) => localTime(m[1].replace('Z', '')));
      const a = /<p class="address"[\s\S]*?<\/p>/.exec(html)?.[0] ?? '', where = plain(a.replace(/<br\s*\/?>/g, ', '), 160).replace(/ ?, ?(, ?)*/g, ', ').replace(/, United States$/, ''), title = plain(plain(xmlText(x, 'title')), 110);
      raws.push({ id: xmlText(x, 'link').split('/').pop()!, title, start: times[0], end: times[1], where, city: 'Boston', url: xmlText(x, 'link'), kind: guess(title, 'community'), severity: /tree lighting|parade|first night|festival|fireworks/i.test(title) ? 1 : 0,
        t: ts(xmlText(x, 'pubDate')) });
    }
    emit(ctx, 'boston-gov-events', raws, { kind: 'community' });
  },
});

// ---- Rose Kennedy Greenway: pubDate is the event start ---------------------------------------------
const greenway = defineAdapter({
  id: 'greenway-events', intervalMs: 6 * H,
  async poll(ctx) {
    const raws: Raw[] = [];
    for (const { inner: x } of xmlAll(await ctx.text('https://www.rosekennedygreenway.org/events/feed/'), 'item')) {
      const d = plain(xmlText(x, 'description'), 200), m = /^(\d\d)\/(\d\d)\/(\d{4}) - (\d+):(\d\d) (am|pm) - (\d+):(\d\d) (am|pm)/.exec(d); if (!m) continue;
      const at = (h: string, mi: string, p: string) => localTime(`${m[3]}-${m[1]}-${m[2]} ${(+h % 12) + (p === 'pm' ? 12 : 0)}:${mi}`), title = plain(xmlText(x, 'title'), 100);
      raws.push({ id: xmlText(x, 'link').split('/').filter(Boolean).pop()!, title, start: at(m[4], m[5], m[6]), end: at(m[7], m[8], m[9]), where: d.slice(m[0].length), venue: /carousel/i.test(title) ? 'greenway-carousel' : 'greenway', url: xmlText(x, 'link') });
    }
    emit(ctx, 'greenway-events', raws, { kind: 'community' });
  },
});

// ---- CivicPlus town calendars -----------------------------------------------------------------------
const civicplus = ([['malden-events', 'https://www.cityofmalden.org', 'Malden'], ['brookline-events', 'https://www.brooklinema.gov', 'Brookline']] as const).map(([id, base, town]) => defineAdapter({
  id, intervalMs: 6 * H,
  async poll(ctx: AdapterContext) {
    const raws: Raw[] = [];
    for (const { inner: x } of xmlAll(await ctx.text(`${base}/RSSFeed.aspx?ModID=58&CID=All-calendar.xml`), 'item')) {
      const dates = xmlText(x, 'calendarEvent:EventDates'), tm = /(\d+):(\d\d) (AM|PM)/.exec(xmlText(x, 'calendarEvent:EventTimes')); if (/ - /.test(dates)) continue;
      const d = new Date(`${dates} 12:00 UTC`); if (!Number.isFinite(+d) || !tm) continue;
      const start = localTime(`${d.toISOString().slice(0, 10)} ${(+tm[1] % 12) + (tm[3] === 'PM' ? 12 : 0)}:${tm[2]}`), where = plain(xmlText(x, 'calendarEvent:Location').replace(new RegExp(`${town}, MA.*`), ''), 80);
      raws.push({ id: /EID=(\d+)/.exec(xmlText(x, 'link'))?.[1] ?? xmlText(x, 'guid'), title: plain(xmlText(x, 'title'), 110), start, where: [where, town].filter(Boolean).join(', '), city: town, url: xmlText(x, 'link'), t: ts(xmlText(x, 'pubDate')) });
    }
    emit(ctx, id, raws, { kind: 'community', max: 60 });
  },
}));

// ---- National Park Service (free key) ----------------------------------------------------------------
const nps = defineAdapter({
  id: 'nps-events', intervalMs: 12 * H, requires: ['NPS_API_KEY'],
  async poll(ctx) {
    const d = await ctx.json(`https://developer.nps.gov/api/v1/events?parkCode=bost,boaf,boha,jofi,frla,long,adam&pageSize=100&dateStart=${day()}&dateEnd=${day(7)}`, { headers: { 'X-Api-Key': ctx.secret('NPS_API_KEY')! } });
    const raws: Raw[] = [], clock = (s: string) => { const m = /(\d+):(\d\d) (AM|PM)/.exec(s); return m && `${(+m[1] % 12) + (m[3] === 'PM' ? 12 : 0)}:${m[2]}`; };
    for (const e of d.data ?? []) for (const [k, tm] of [e.times?.[0], e.times?.at(-1)].entries()) {
      const a = tm && clock(tm.timestart), b = tm && clock(tm.timeend); if (!a || (k === 1 && e.times.length < 2)) continue;
      raws.push({ id: `${e.eventid}-${e.date}-${k}`, title: e.title, start: localTime(`${e.date} ${a}`), end: b ? localTime(`${e.date} ${b}`) : undefined, t: ts(e.datetimeupdated), where: e.location, city: 'Boston', lat: +e.latitude || undefined, lon: +e.longitude || undefined, url: e.infourl, kind: 'museum' });
    }
    emit(ctx, 'nps-events', raws, { kind: 'museum' });
  },
});
export default [...localist, ...trumba, ...tribe, bpl, cityEvents, greenway, ...civicplus, nps];
