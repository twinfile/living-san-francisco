import { defineAdapter, plain, ts, xmlAll, xmlText } from '../../../../server/src/core/adapter.ts';
import type { CityEvent } from '../../../../shared/model.ts';
import { DAY, HOUR } from './_util.ts';

/** ORNL's ODIN open data: per-outage rows that utilities volunteer. County resolution, and only National Grid reports in eastern MA. */
const odin = defineAdapter({
  id: 'odin-power-outages',
  intervalMs: 15 * 60e3,
  async poll(ctx) {
    const base = 'https://ornl.opendatasoft.com/api/explore/v2.1/catalog/datasets/odin-real-time-outages-county';
    const meta = await ctx.json(base), asOf = ts(meta.metas?.default?.data_processed);
    if (!asOf || Date.now() - asOf > 6 * HOUR) { ctx.setEvents([]); throw new Error(`ODIN has not refreshed since ${asOf ? new Date(asOf).toISOString() : 'unknown'}`); }
    const d = await ctx.json(`${base}/records?limit=100&refine=state:Massachusetts&group_by=name,county&select=name,county,sum(metersaffected)%20as%20n,count(*)%20as%20k&order_by=n%20desc`);
    const out: CityEvent[] = [];
    for (const r of d.results) {
      if (!['Suffolk', 'Middlesex', 'Norfolk', 'Essex'].includes(r.county) || !(r.n >= 1)) continue;
      const util = String(r.name).split(',')[0].toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
      out.push({ id: `odin-power-outages:${util}:${r.county}`.replace(/ /g, '-'), kind: 'power-outage', source: 'odin-power-outages', basis: 'observed', t: asOf,
        title: `${r.county} County: ${Number(r.n).toLocaleString('en-US')} ${util} customers without power`, detail: `${r.k} separate outages reported to ODIN`, place: `${r.county} County`,
        severity: r.n > 20000 ? 3 : r.n > 2000 ? 2 : r.n > 200 ? 1 : 0, expires: asOf + 6 * HOUR, props: { customers: r.n, outages: r.k, utility: util } });
    }
    ctx.setEvents(out);
  },
});

/** Boston Water and Sewer news: mains, shutdowns, flushing, hearings. */
const bwsc = defineAdapter({
  id: 'bwsc-news',
  intervalMs: 30 * 60e3,
  async poll(ctx) {
    const xml = await ctx.text('https://www.bwsc.org/rss.xml'), out: CityEvent[] = [];
    for (const { inner } of xmlAll(xml, 'item')) {
      const t = ts(xmlText(inner, 'pubDate')), title = plain(xmlText(inner, 'title'), 120); if (!t || Date.now() - t > 21 * DAY) continue;
      const urgent = /main break|water emergency|boil|discolored|shut ?off|shut ?down|sewer overflow|cso/i.test(title);
      out.push({ id: 'bwsc-news:' + xmlText(inner, 'guid').split(' ')[0], kind: urgent ? 'water-main' : /hearing|meeting/i.test(title) ? 'public-meeting' : 'public-works', source: 'bwsc-news', title,
        detail: 'Boston Water and Sewer Commission', t, severity: urgent ? 2 : 0, basis: 'scheduled', url: xmlText(inner, 'link'), expires: t + (urgent ? 2 : 21) * DAY, props: {} });
    }
    ctx.setEvents(out);
  },
});
export default [odin, bwsc];
