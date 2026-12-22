import { defineAdapter, plain, ts, xmlAll, xmlText, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import type { CityEvent } from '../../../../shared/model.ts';

/** Published RSS, headline and link only: no excerpts, no images, no article text. */
const FEEDS: [id: string, url: string, who: string, kind: 'news' | 'business', min: number][] = [
  ['universal-hub', 'https://www.universalhub.com/rss.xml', 'Universal Hub', 'news', 20],
  ['wbur-news', 'https://rss.wbur.org/news/rss', 'WBUR', 'news', 30],
  ['cambridge-day', 'https://www.cambridgeday.com/feed/', 'Cambridge Day', 'news', 30],
  ['streetsblog-mass', 'https://mass.streetsblog.org/feed', 'StreetsblogMASS', 'news', 60],
  ['boston-restaurant-talk', 'https://bostonrestaurants.blogspot.com/feeds/posts/default?alt=rss', 'Boston Restaurant Talk', 'business', 60],
];
/** Headlines about private tragedies or crimes are not map material. */
const SKIP = /murder|homicide|shot|shooting|stab|rape|sexual|assault|killed|dies|dead|death|suicide|missing|overdose|arrest|charged|indict|sentenced|convicted|arraign|robb|victim|obituar/i;
export default FEEDS.map(([id, url, who, kind, min]) => defineAdapter({
  id,
  intervalMs: min * 60e3,
  async poll(ctx: AdapterContext) {
    const out: CityEvent[] = [];
    for (const { inner: x } of xmlAll(await ctx.text(url), 'item')) {
      const t = ts(xmlText(x, 'pubDate')), title = plain(plain(xmlText(x, 'title')), 140), link = xmlText(x, 'link'), days = kind === 'business' ? 10 : 2;
      if (!t || !title || SKIP.test(title) || Date.now() - t > days * 86400e3) continue;
      out.push({ id: `${id}:${link.replace(/^https?:\/\/[^/]+\//, '').replace(/[?#].*/, '').slice(-80)}`, kind, source: id, title, detail: who, t, severity: 0, basis: 'observed', url: link, expires: t + (days + 1) * 86400e3, props: {} });
    }
    ctx.setEvents(out.slice(0, 40));
  },
}));
