import { defineAdapter, localDate, localTime, ical, plain, ts, xmlAll, xmlText, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import type { CityEvent } from '../../../../shared/model.ts';
import { firstSeen } from './_events.ts';
import { matchVenue } from './_venues.ts';

const DAY = 86400e3;
/** Official athletics calendars (SIDEARM iCal subscription feeds). Home games only: "X vs Y". */
const SCHOOLS: [id: string, host: string, name: string, home: Record<string, string>, color: string][] = [
  ['bu', 'goterriers.com', 'Boston University', { "Men's Ice Hockey": 'agganis-arena', "Women's Ice Hockey": 'walter-brown', Basketball: 'case-gym' }, '#CC0000'],
  ['bc', 'bceagles.com', 'Boston College', { Hockey: 'conte-forum', Basketball: 'conte-forum', Football: 'alumni-stadium' }, '#8A100B'],
  ['harvard', 'gocrimson.com', 'Harvard', { 'Ice Hockey': 'bright-landry', 'Football': 'harvard-stadium' }, '#A51C30'],
  ['northeastern', 'nuhuskies.com', 'Northeastern', {}, '#D41B2C'],
  ['mit', 'mitathletics.com', 'MIT', { Basketball: 'rockwell-cage', Volleyball: 'rockwell-cage' }, '#750014'],
  ['tufts', 'gotuftsjumbos.com', 'Tufts', { Basketball: 'cousens-gym' }, '#3172AE'],
  ['umb', 'www.beaconsathletics.com', 'UMass Boston', {}, '#005A8B'],
];
const FULL = /^(Boston University|Boston College|Harvard University|Northeastern University|Massachusetts Institute of Technology|Tufts University|UMass Boston)\s+/;

const college = SCHOOLS.map(([sid, host, name, home, color]) => defineAdapter({
  id: `sports-${sid}`,
  intervalMs: 3 * 3600e3,
  async poll(ctx: AdapterContext) {
    const now = Date.now(), out: CityEvent[] = [], id = `sports-${sid}`;
    // SIDEARM intermittently serves a header-only file
    let cal: ReturnType<typeof ical> = [];
    for (let i = 0; i < 4 && !cal.length; i++) { if (i) await new Promise((r) => setTimeout(r, 3000)); cal = ical(await ctx.text(`https://${host}/calendar.ashx/calendar.ics`, { timeoutMs: 40000 })); }
    if (!cal.length) throw new Error('empty calendar');
    for (const e of cal) {
      if (!e.start || e.start < now - 12 * 3600e3 || e.start > now + 10 * DAY) continue;
      const m = /^(?:\[([WLTN])\]\s*)?(.+?)\s+vs\.?\s+(.+)$/.exec(e.summary.replace(FULL, '').replace(/^(\[[WLTN]\])\s*(?:Boston University|Boston College|Harvard University|Northeastern University|Massachusetts Institute of Technology|Tufts University|UMass Boston)\s+/, '$1 ')); if (!m) continue;
      const [, res, sport, rest] = m, [opp, ...promo] = rest.split(/\s+[-–|]\s+/);
      // "vs" also marks neutral-site games: require a local venue or a blank/local city
      const key = Object.entries(home).find(([k]) => sport.includes(k))?.[1];
      const v = matchVenue(e.location, 'boston') ?? (key && /^,?\s*$|boston|cambridge|chestnut|medford/i.test(e.location) ? matchVenue(key.replace(/-/g, ' ')) : undefined);
      if (!v && !/boston|cambridge|chestnut hill|medford|brookline|somerville/i.test(e.location)) continue;
      const score = /\b([WLT])\s+(\d+)-(\d+)/.exec(e.description), allDay = new Date(e.start).getUTCMinutes() === 0 && localDate(e.start) && e.end! - e.start >= DAY;
      // the feed has no live state: say nothing between the scheduled start and a posted result
      const state = res || score ? 'final' : now < e.start ? 'pre' : undefined;
      const big = /Beanpot|Bean Pot/i.test(e.summary), oppName = plain(opp.replace(/^(No\.\s*)?#?\d+\/?\d*\s+/, ''), 50);
      out.push({ id: `${id}:${e.uid.replace(/@.*/, '')}`, kind: 'sports', source: id, title: `${name} ${sport.toLowerCase().replace(/\bmen's\b/, 'men’s').replace(/\bwomen's\b/, 'women’s')} vs ${oppName}${big ? ' (Beanpot)' : ''}`,
        detail: promo.length ? plain(promo.join(', '), 100) : undefined, lat: v?.lat, lon: v?.lon, place: v?.name ?? plain(e.location.replace(/^,\s*/, ''), 60), t: firstSeen(e.uid), start: e.start, end: allDay ? undefined : e.end,
        basis: 'scheduled', severity: big ? 2 : /Hockey|Football|Basketball/.test(sport) && /^(bu|bc|harvard|northeastern)$/.test(sid) && sport.startsWith("Men") ? 1 : 0, expires: e.start + 12 * 3600e3,
        url: `https://${host}/calendar`, props: { venue: v?.key, league: 'College', sport, home: name, away: oppName, score: score ? `${score[2]}-${score[3]}` : undefined, state, color } });
    }
    ctx.setEvents([...new Map(out.map((e) => [`${e.start}|${e.title}`, e])).values()]);
  },
}));

/** Carbonhouse venue sites publish an RSS feed whose ev:startdate is a true UTC instant. */
const VENUES: [id: string, url: string][] = [['td-garden-events', 'https://www.tdgarden.com/events/rss'], ['boch-center-events', 'https://www.bochcenter.org/events/rss']];
const carbon = VENUES.map(([id, url]) => defineAdapter({
  id,
  intervalMs: 3 * 3600e3,
  async poll(ctx: AdapterContext) {
    const now = Date.now(), out: CityEvent[] = [];
    for (const { inner } of xmlAll(await ctx.text(url), 'item')) {
      const head = inner.replace(/<description>[\s\S]*?<\/description>/, ''), start = ts(xmlText(head, 'ev:startdate')), title = plain(plain(xmlText(head, 'title')), 100), link = xmlText(head, 'link');
      let end = ts(xmlText(head, 'ev:enddate')); if (!start || !title) continue; if (end && end <= start) end = undefined;
      if (start > now + 10 * DAY || (end ?? start + 4 * 3600e3) < now - 6 * 3600e3) continue;
      const v = matchVenue(xmlText(head, 'ev:location')), type = xmlText(head, 'ev:type'), m = /^(Bruins|Celtics)\s+vs\.?\s+(.+)$/.exec(title);
      out.push({ id: `${id}:${link.split('/').pop()}`, kind: m ? 'sports' : /family|holiday|disney|circus|cirque|theat|broadway|dance|ballet|comedy/i.test(type + title) ? 'theater' : 'concert', source: id,
        title: m ? `${m[2]} at Boston ${m[1]}` : title, lat: v?.lat, lon: v?.lon, place: v?.name ?? plain(xmlText(head, 'ev:location'), 60), t: firstSeen(link), start, end, expires: (end ?? start) + 6 * 3600e3,
        severity: v?.key === 'td-garden' ? 2 : 1, basis: 'scheduled', url: link, props: { venue: v?.key, ...(m ? { league: m[1] === 'Bruins' ? 'NHL' : 'NBA', home: `Boston ${m[1]}`, away: m[2], state: now < start ? 'pre' : undefined, color: m[1] === 'Bruins' ? '#FFB81C' : '#007A33' } : { type }) } });
    }
    ctx.setEvents(out);
  },
}));

/** The Sinclair's feed puts the date, but not the hour, in the title. */
const sinclair = defineAdapter({
  id: 'sinclair-events',
  intervalMs: 6 * 3600e3,
  async poll(ctx) {
    const now = Date.now(), out: CityEvent[] = [], v = matchVenue('The Sinclair')!;
    for (const { inner } of xmlAll(await ctx.text('https://www.sinclaircambridge.com/events/rss'), 'item')) {
      const m = /^(.*?)\s+on ([A-Z][a-z]{2}) (\d+), (\d{4})\s*$/s.exec(plain(xmlText(inner, 'title'), 200)); if (!m) continue;
      const mon = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[2]) / 3 + 1, start = localTime(`${m[4]}-${String(mon).padStart(2, '0')}-${m[3].padStart(2, '0')} 00:00`), link = xmlText(inner, 'link');
      if (!start || start + DAY < now || start > now + 8 * DAY || /Postponed|Cancel/i.test(xmlText(inner, 'description'))) continue;
      out.push({ id: 'sinclair-events:' + link.split('/').pop(), kind: 'concert', source: 'sinclair-events', title: plain(m[1], 100), lat: v.lat, lon: v.lon, place: v.name, t: ts(xmlText(inner, 'dc:date')) ?? now, start, expires: start + DAY + 4 * 3600e3,
        severity: 0, basis: 'scheduled', url: link, props: { venue: v.key, allDay: true } });
    }
    ctx.setEvents(out);
  },
});
export default [...college, ...carbon, sinclair];
