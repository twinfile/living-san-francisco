import { defineAdapter, ts, plain, redact, xmlAll } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent, type Entity } from '../../../../shared/model.ts';

const peering = defineAdapter({
  id: 'peeringdb',
  intervalMs: 24 * 3600e3,
  async poll(ctx) {
    const d = await ctx.json('https://www.peeringdb.com/api/fac?country=US&state=MA&fields=id,name,city,latitude,longitude,net_count,ix_count,updated'), out: Entity[] = [];
    for (const f of d.data ?? []) if (f.latitude != null && inBounds(f.latitude, f.longitude) && (f.net_count > 0 || /CLS|landing/i.test(f.name))) out.push({ id: 'peeringdb:' + f.id, kind: 'place', source: 'peeringdb', basis: 'observed', label: f.name, lat: f.latitude, lon: f.longitude, t: ts(f.updated) ?? Date.now(), props: { layer: 'internet', status: /CLS/.test(f.name) ? 'Submarine cable landing station' : `Data center, ${f.net_count} networks${f.ix_count ? `, ${f.ix_count} internet exchange${f.ix_count > 1 ? 's' : ''}` : ''}`, url: `https://www.peeringdb.com/fac/${f.id}` } });
    if (!out.length) throw new Error('PeeringDB returned no facilities in bounds');
    ctx.setEntities(out);
  },
});

/** Shortwave propagation as heard from eastern Massachusetts. Totals only, no callsigns. */
const wspr = defineAdapter({
  id: 'wspr',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const q = `SELECT band,countIf(rx_loc LIKE 'FN42%') AS heard,countIf(tx_loc LIKE 'FN42%') AS sent,max(distance) AS km,max(time) AS t FROM wspr.rx WHERE time>now()-3600 AND (rx_loc LIKE 'FN42%' OR tx_loc LIKE 'FN42%') GROUP BY band ORDER BY heard DESC LIMIT 14 FORMAT JSON`;
    const d = await ctx.json('https://db1.wspr.live/?query=' + encodeURIComponent(q)), rows = d.data ?? []; if (!rows.length) throw new Error('no WSPR spots for FN42');
    const name = (b: number) => ({ '-1': 'LF', 0: 'MF', 1: '160 m', 3: '80 m', 5: '60 m', 7: '40 m', 10: '30 m', 14: '20 m', 18: '17 m', 21: '15 m', 24: '12 m', 28: '10 m', 50: '6 m', 70: '4 m', 144: '2 m' } as Record<string, string>)[String(b)] ?? `${b} MHz`;
    ctx.env('radio', { grid: 'FN42', window: '1 h', heard: rows.reduce((s: number, r: any) => s + +r.heard, 0), farthestKm: Math.max(...rows.map((r: any) => +r.km)), bands: rows.map((r: any) => ({ band: name(+r.band), heard: +r.heard, sent: +r.sent, farthestKm: +r.km })) }, Date.parse(rows.map((r: any) => r.t).sort().at(-1).replace(' ', 'T') + 'Z'));
  },
});

const cityWeb = defineAdapter({
  id: 'osm-changesets',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const x = await ctx.text('https://api.openstreetmap.org/api/0.6/changesets?bbox=-71.34,42.15,-70.74,42.58&closed=true'), ev: CityEvent[] = [];
    for (const c of xmlAll(x, 'changeset')) {
      const a = c.attrs, t = ts(a.closed_at), s = +a.min_lat, n = +a.max_lat, w = +a.min_lon, e = +a.max_lon; if (!t || Date.now() - t > 12 * 36e5 || !(n - s < 0.06 && e - w < 0.08) || !inBounds((s + n) / 2, (w + e) / 2)) continue;
      const note = redact(plain(xmlAll(c.inner, 'tag').find((g) => g.attrs.k === 'comment')?.attrs.v, 120)), k = +a.changes_count;
      ev.push({ id: 'osm-changesets:' + a.id, kind: 'other', source: 'osm-changesets', title: `OpenStreetMap edited: ${k} change${k === 1 ? '' : 's'}`, detail: note || undefined, lat: Math.round(((s + n) / 2) * 1e4) / 1e4, lon: Math.round(((w + e) / 2) * 1e4) / 1e4, t, severity: 0, basis: 'observed', url: `https://www.openstreetmap.org/changeset/${a.id}`, expires: t + 12 * 36e5, props: { layer: 'web', changes: k } });
    }
    ctx.setEvents(ev.slice(0, 60));
  },
});

/**
 * Wikipedia articles about places here that someone edited in the past hours.
 * Wikimedia allows clients that do not publish contact details 10 requests a minute. We send no contact details, so this
 * makes one request per poll, one poll a minute, and walks the ~40 batches of articles in a slow circle.
 */
let cursor = 0;
const wiki = defineAdapter({
  id: 'wikipedia-edits',
  intervalMs: 60e3,
  staleAfterMs: 60 * 60e3,
  async poll(ctx) {
    const API = 'https://en.wikipedia.org/w/api.php?format=json&formatversion=2&maxlag=5&', CENTERS = ['42.3554|-71.0605', '42.375|-71.12', '42.30|-71.08', '42.42|-71.05'];
    const pages = ctx.cacheGet<Record<string, { title: string; lat: number; lon: number }>>('pages') ?? {}, done = ctx.cacheGet<number>('centers') ?? 0;
    if (done < CENTERS.length) {
      const d = await ctx.json(`${API}action=query&list=geosearch&gscoord=${encodeURIComponent(CENTERS[done])}&gsradius=7000&gslimit=500`); if (d.error) throw new Error('Wikipedia: ' + d.error.code);
      for (const p of d.query?.geosearch ?? []) if (inBounds(p.lat, p.lon)) pages[p.pageid] = { title: p.title, lat: p.lat, lon: p.lon };
      ctx.cacheSet('pages', pages, 14 * 864e5); ctx.cacheSet('centers', done + 1, 13 * 864e5); return;
    }
    const ids = Object.keys(pages), now = Date.now(), ev: CityEvent[] = []; if (cursor >= ids.length) cursor = 0;
    const d = await ctx.json(`${API}action=query&prop=revisions&rvprop=timestamp%7Cflags&pageids=${ids.slice(cursor, cursor + 50).join('%7C')}`); if (d.error) throw new Error('Wikipedia: ' + d.error.code);
    cursor += 50;
    for (const p of d.query?.pages ?? []) {
      const r = p.revisions?.[0], t = ts(r?.timestamp), g = pages[p.pageid]; if (!t || !g || now - t > 12 * 36e5) continue;
      ev.push({ id: `wikipedia-edits:${p.pageid}`, kind: 'other', source: 'wikipedia-edits', title: `Wikipedia article edited: ${p.title}`, lat: g.lat, lon: g.lon, place: p.title, t, severity: 0, basis: 'observed', url: `https://en.wikipedia.org/?curid=${p.pageid}`, expires: t + 12 * 36e5, props: { layer: 'web', minor: r.minor || undefined } });
    }
    ctx.upsertEvents(ev);
  },
});

export default [peering, wspr, cityWeb, wiki];
