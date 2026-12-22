import { defineAdapter, ts, plain, localDate, localTime } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent, type Entity } from '../../../../shared/model.ts';

const HOME = 'https://website.whoi.edu/robots4whales/';
/** WHOI's listening buoys and gliders: whale calls heard in the last days, reviewed by an analyst. */
const whales = defineAdapter({
  id: 'robots4whales',
  intervalMs: 60 * 60e3,
  async poll(ctx) {
    const home = await ctx.text(HOME, { timeoutMs: 40000 }), out: Entity[] = [], ev: CityEvent[] = [], now = Date.now(); let rows = 0;
    for (const m of home.matchAll(/<tr[\s\S]*?<\/tr>/g)) {
      const link = /dcs\.whoi\.edu\/(\w+)\/(\w+)\.shtml/.exec(m[0]), cells = m[0].split(/<\/td>/).map((c) => plain(c, 200)).filter(Boolean); if (!link || cells.length < 2) continue; rows++;
      if (!/Cape Cod|Cape Ann|Massachusetts|Boston|Stellwagen|Gulf of Maine|Nantucket|Martha|Great South/.test(cells[0])) continue;
      const [, dep, plat] = link, base = `https://dcs.whoi.edu/${dep}/${plat}_html/${plat}_manual_analysis_table_`; let pos: [number, number] | undefined, newest = 0; const heard: string[] = [];
      for (let back = 0; back < 3; back++) {
        const ymd = localDate(now - back * 864e5), h = await ctx.text(base + ymd.replace(/-/g, '') + '.html').catch((e) => { if (e.status === 404) return ''; throw e; }); if (!h) continue;
        for (const part of h.split(/<b>(?=[A-Z][a-z]+ whale:)/).slice(1)) {
          const species = /^([A-Z][a-z]+ whale)/.exec(part)![1]; let n = 0, sure = 0, last = 0;
          for (const r of part.matchAll(/(\d\d)\/(\d\d)\/(\d\d) (\d\d:\d\d:\d\d)[\s\S]*?<td[^>]*>(Detected|Possibly detected)<\/td>\s*<td[^>]*>(-?[\d.]+)<\/td>\s*<td[^>]*>(-?[\d.]+)/g)) {
            const t = localTime(`20${r[3]}-${r[1]}-${r[2]} ${r[4]}`); if (!t) continue; n++; if (r[5] === 'Detected') sure++; if (t > last) { last = t; if (t >= newest) { newest = t; pos = [+r[6], +r[7]]; } }
          }
          if (!sure) continue; if (!heard.includes(species)) heard.push(species);
          const right = species === 'Right whale';
          ev.push({ id: `robots4whales:${plat}-${species[0]}${ymd}`, kind: 'wildlife', source: 'robots4whales', title: `${right ? 'North Atlantic right' : species.replace(' whale', '')} whales heard, ${cells[0]}`, detail: `Calls identified by an analyst in ${sure} fifteen-minute periods on ${ymd}${n > sure ? `, possibly in ${n - sure} more` : ''}. Hydrophones hear whales from tens of kilometres away, so the position is the listener’s.`, lat: pos?.[0], lon: pos?.[1], place: cells[0], t: last, severity: right ? 2 : back === 0 ? 1 : 0, basis: now - last < 36 * 36e5 ? 'observed' : 'historical', url: `https://dcs.whoi.edu/${dep}/${plat}.shtml`, expires: last + 4 * 864e5, props: { species, periods: sure } });
        }
      }
      if (pos) out.push({ id: 'robots4whales:' + plat, kind: 'buoy', source: 'robots4whales', basis: 'observed', label: `Whale listening ${/glider/i.test(cells[0]) ? 'glider' : 'buoy'}, ${cells[0].replace(/ (buoy|Slocum glider)$/i, '')}`, lat: pos[0], lon: pos[1], t: newest, props: { class: /glider/i.test(cells[0]) ? 'glider' : 'hydrophone', status: heard.length ? `Heard in the last 3 days: ${heard.map((s) => s.replace(' whale', '').toLowerCase()).join(', ')}` : cells[1], url: `https://dcs.whoi.edu/${dep}/${plat}.shtml` } });
    }
    if (!rows) throw new Error('Robots4Whales platform table not found');
    ctx.setEntities(out); ctx.setEvents(ev);
  },
});

/** Volunteers' tree and plant observations, aggregated to show how far autumn or spring has come. */
const npn = defineAdapter({
  id: 'usa-npn',
  intervalMs: 12 * 3600e3,
  async poll(ctx) {
    const now = Date.now(), d = await ctx.json<any[]>(`https://services.usanpn.org/npn_portal/observations/getSummarizedData.json?start_date=${localDate(now - 21 * 864e5)}&end_date=${localDate(now)}&bottom_left_x1=42.15&bottom_left_y1=-71.34&upper_right_x2=42.58&upper_right_y2=-70.74&request_src=public_viewer`, { timeoutMs: 60000 });
    const by = new Map<string, number>(), site = new Map<string, { lat: number; lon: number; t: number; phases: Map<string, Set<string>> }>();
    let newest = 0;
    for (const x of d) {
      if (x.first_yes_year < 0 || !x.phenophase_description) continue;
      const t = Date.UTC(x.last_yes_year, x.last_yes_month - 1, x.last_yes_day, 17); newest = Math.max(newest, t); by.set(x.phenophase_description, (by.get(x.phenophase_description) ?? 0) + 1);
      const s = site.get(String(x.site_id)) ?? { lat: x.latitude, lon: x.longitude, t, phases: new Map() }; s.t = Math.max(s.t, t);
      const p = s.phases.get(x.phenophase_description) ?? new Set<string>(); p.add(x.common_name); s.phases.set(x.phenophase_description, p); site.set(String(x.site_id), s);
    }
    ctx.env('phenology', { since: localDate(now - 21 * 864e5), plants: new Set(d.map((x) => x.individual_id)).size, phases: Object.fromEntries([...by].sort((a, b) => b[1] - a[1]).slice(0, 12)) }, newest || now);
    const busy = [...site].filter(([, s]) => inBounds(s.lat, s.lon)).sort((a, b) => b[1].phases.size - a[1].phases.size).slice(0, 80);
    // sites can be back gardens: round to about a kilometre
    ctx.setEntities(busy.map(([id, s]): Entity => ({ id: 'usa-npn:' + id, kind: 'wildlife', source: 'usa-npn', basis: 'observed', label: 'Phenology site', lat: Math.round(s.lat * 100) / 100, lon: Math.round(s.lon * 100) / 100, t: s.t, props: { group: 'Plant', status: [...s.phases].slice(0, 3).map(([p, sp]) => `${p.replace(/ \(.*\)/, '')}: ${[...sp].slice(0, 2).join(', ')}`).join('; ').slice(0, 160), url: 'https://www.usanpn.org/data/maps' } })));
  },
});

// iNaturalist and eBird are engine feeds: server/src/adapters/science/wildlife.ts
export default [whales, npn];
