import { defineAdapter, localTime, plain, ts, xmlAll, xmlText, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import type { CityEvent } from '../../../../shared/model.ts';
import { firstSeen } from '../culture/_events.ts';
import { matchVenue } from '../culture/_venues.ts';
import { ckan, DAY, dayStr, HOUR, local } from './_util.ts';

const base = (source: string, id: string, title: string, start: number, t: number, where: string, city: string, url?: string): CityEvent => {
  const v = matchVenue(where, city);
  return { id: `${source}:${id}`, kind: 'public-meeting', source, title, lat: v?.lat, lon: v?.lon, place: v?.name ?? (plain(where, 80) || undefined), t, start, expires: start + 4 * HOUR, severity: 0, basis: 'scheduled', url, props: { venue: v?.key } };
};

/** In this feed (unlike boston.gov/rss/events) datetime really is UTC. */
const notices = defineAdapter({
  id: 'boston-public-notices',
  intervalMs: HOUR,
  async poll(ctx) {
    const out: CityEvent[] = [], now = Date.now();
    for (const { inner: x } of xmlAll(await ctx.text('https://www.boston.gov/rss/public-notices'), 'item')) {
      const html = xmlText(x, 'description').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"'), start = ts(/<time datetime="([^"]+)"/.exec(html)?.[1]), link = xmlText(x, 'link');
      if (!start || start < now - 6 * HOUR || start > now + 21 * DAY) continue;
      const a = plain((/<p class="address"[\s\S]*?<\/p>/.exec(html)?.[0] ?? '').replace(/<br\s*\/?>/g, ', '), 140).replace(/ ?, ?(, ?)*/g, ', ').replace(/, United States$/, '');
      const title = plain(plain(xmlText(x, 'title')), 110); if (/executive session only|workers.? comp|disability hearing/i.test(title)) continue;
      out.push(base('boston-public-notices', link.split('/').pop()!, title, start, ts(xmlText(x, 'pubDate')) ?? firstSeen(link), a, 'boston', link));
    }
    ctx.setEvents(out);
  },
});

const legistar = ([['boston-legistar', 'boston', 'Boston'], ['somerville-legistar', 'somervillema', 'Somerville']] as const).map(([id, client, city]) => defineAdapter({
  id,
  intervalMs: 3 * HOUR,
  async poll(ctx: AdapterContext) {
    const d = await ctx.json<any[]>(`https://webapi.legistar.com/v1/${client}/events?$filter=${encodeURIComponent(`EventDate ge datetime'${dayStr(0)}' and EventDate lt datetime'${dayStr(21)}'`)}&$orderby=EventDate&$top=80`), out: CityEvent[] = [];
    for (const e of d) {
      const m = /(\d+):(\d\d) (AM|PM)/.exec(e.EventTime ?? ''); if (/cancel/i.test(`${e.EventComment} ${e.EventAgendaStatusName}`)) continue;
      const start = localTime(`${e.EventDate.slice(0, 10)} ${m ? `${(+m[1] % 12) + (m[3] === 'PM' ? 12 : 0)}:${m[2]}` : '00:00'}`); if (!start) continue;
      const loc = plain(e.EventLocation, 90), hearing = /hearing on|session on|docket/i.test(loc);
      // Boston's council puts the topic in the location field; those hearings are held at City Hall but the feed does not say so
      const title = hearing ? `${city} ${e.EventBodyName}: ${loc}` : `${city} ${String(e.EventBodyName).replace(/^Boston /, '')}`;
      const where = hearing ? '' : /room \d+, city hall|council chambers|iannella/i.test(loc) ? `${city} City Hall` : loc;
      out.push(base(id, String(e.EventId), title, start, ts(e.EventLastModifiedUtc + 'Z') ?? start, where, city.toLowerCase(), e.EventInSiteURL));
    }
    ctx.setEvents(out);
  },
}));

const arlington = defineAdapter({
  id: 'arlington-meetings',
  intervalMs: 6 * HOUR,
  async poll(ctx) {
    const out: CityEvent[] = [], now = Date.now();
    for (const { inner: x } of xmlAll(await ctx.text('https://www.arlingtonma.gov/Home/Components/RssFeeds/RssFeed/View?ctID=6&cateIDs='), 'item')) {
      const m = /^(.*)\((\d+)\/(\d+)\/(\d{4}) (\d+):(\d\d) (AM|PM)/.exec(plain(xmlText(x, 'title'), 200)); if (!m || /cancel/i.test(m[1])) continue;
      const start = localTime(`${m[4]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')} ${(+m[5] % 12) + (m[7] === 'PM' ? 12 : 0)}:${m[6]}`), link = xmlText(x, 'link');
      if (!start || start < now - 6 * HOUR || start > now + 14 * DAY) continue;
      out.push(base('arlington-meetings', /Event\/(\d+)/.exec(link)?.[1] ?? link, `Arlington: ${plain(m[1], 90)}`, start, ts(xmlText(x, 'pubDate')) ?? firstSeen(link), 'Arlington', 'arlington', link));
    }
    ctx.setEvents(out);
  },
});

/** Zoning Board of Appeal hearing days, with the number of cases. Applicants and addresses stay on the city's site. */
const zba = defineAdapter({
  id: 'boston-zba',
  intervalMs: 6 * HOUR,
  async poll(ctx) {
    const rows = await ckan(ctx, `SELECT hearing_date d, count(*) n FROM "0f0fa8c2-87ba-45d6-a876-0d177dd02512" WHERE hearing_date >= '${dayStr(0)}' AND hearing_date <= '${dayStr(21)}' GROUP BY 1`);
    const hood = await ckan(ctx, `SELECT hearing_date d, city c, count(*) n FROM "0f0fa8c2-87ba-45d6-a876-0d177dd02512" WHERE hearing_date >= '${dayStr(0)}' AND hearing_date <= '${dayStr(21)}' GROUP BY 1,2 ORDER BY 3 DESC`);
    ctx.setEvents(rows.flatMap((r): CityEvent[] => {
      const start = local(r.d); if (!start) return [];
      return [{ ...base('boston-zba', String(r.d).slice(0, 10), `Zoning Board of Appeal: ${r.n} case${+r.n === 1 ? '' : 's'} scheduled`, start, start, '', 'boston', 'https://www.boston.gov/departments/inspectional-services/zoning-board-appeal'),
        detail: hood.filter((h) => h.d === r.d).slice(0, 4).map((h) => `${h.c} ${h.n}`).join(', '), expires: start + DAY, props: { count: +r.n, allDay: true } }];
    }));
  },
});

/** City news: headline and link. */
const news = ([['boston-gov-news', 'https://www.boston.gov/rss/news', 'City of Boston'], ['somerville-news', 'https://www.somervillema.gov/rss.xml', 'City of Somerville']] as const).map(([id, url, who]) => defineAdapter({
  id,
  intervalMs: 30 * 60e3,
  async poll(ctx: AdapterContext) {
    const out: CityEvent[] = [];
    for (const { inner: x } of xmlAll(await ctx.text(url), 'item')) {
      const t = ts(xmlText(x, 'pubDate')), title = plain(plain(xmlText(x, 'title')), 130), link = xmlText(x, 'link'); if (!t || Date.now() - t > 10 * DAY) continue;
      const urgent = /snow emergency|parking ban|heat emergency|cold emergency|boil water|shelter|evacuat/i.test(title);
      out.push({ id: `${id}:${xmlText(x, 'guid').split(' ')[0] || link}`, kind: urgent ? 'emergency-alert' : 'news', source: id, title, detail: who, t, severity: urgent ? 2 : 0, basis: 'observed', url: link, expires: t + (urgent ? 3 : 10) * DAY, props: {} });
    }
    ctx.setEvents(out);
  },
}));
export default [notices, ...legistar, arlington, zba, ...news];
