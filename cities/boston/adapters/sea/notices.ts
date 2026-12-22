import { localTime, defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';

type P = [number, number];
/** First ring/line/point of a GeoJSON geometry as [lat, lon], thinned. */
function coords(g: any): P[] {
  let c = g?.coordinates; if (!c) return [];
  if (typeof c[0] === 'number') return [[c[1], c[0]]];
  while (Array.isArray(c[0]?.[0])) c = c[0];
  const step = Math.ceil(c.length / 60);
  return c.filter((_: any, i: number) => i % step === 0 || i === c.length - 1).map(([x, y]: number[]): P => [+y.toFixed(5), +x.toFixed(5)]);
}
const mid = (p: P[]): P => { const q = p.length > 1 && p[0][0] === p.at(-1)![0] && p[0][1] === p.at(-1)![1] ? p.slice(0, -1) : p; return [q.reduce((a, x) => a + x[0], 0) / q.length, q.reduce((a, x) => a + x[1], 0) / q.length]; };
const cap = (s: string) => s.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Byc|Mit|Mbta|Uscg|Usace|Mwra|Nws|Yc)\b/g, (x) => x.toUpperCase());
/** Notices name organizers and their phone numbers; drop those sentences, keep what is happening. (core redact() mistakes "regatta" for a plate.) */
const impersonal = (s: string) => plain(s, 4000).split(/(?<=[.;!?])\s+(?=[A-Z•])/).filter((x) => !/\b(contact|point of contact|POC|person responsible|responsible for|phone|telephone|e-?mail|questions|call(ed)? at)\b|@|\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}/i.test(x)).join(' ');
const KINDS: Record<string, string> = { 'Temp Deviation': 'temporary change to opening schedule', 'Repairs, Painting, Or Fender Replacement': 'repairs' };
const low = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Coast Guard notices are headed "MA – BOSTON – BOSTON INNER HARBOR – NAME OF THING – REGATTA – The …". */
const GENERIC = /^(MA|MASS(ACHUSETTS)?|ME|NH|BOSTON|QUINCY|HULL|SALEM|CHELSEA|EVERETT|BEVERLY|MARBLEHEAD|.*\b(HARBOR|RIVER|CHANNEL|BAY|SOUND|CANAL)|REGATTA|FIREWORKS|BRIDGE REPAIRS?|MARINE EVENT|SAFETY ZONE|DREDGING.*)$/;
const HEAD = /^(MA|MASS|MASSACHUSETTS)\s*[–—-]/;
const segs = (l: string) => l.split(/\s*[–—]\s*|\s-\s|-\s/).map((x) => x.trim());
function named(desc: string): string | undefined {
  const line = desc.split('\n').map((l) => l.trim()).find((l) => HEAD.test(l)); if (!line) return;
  const parts = segs(line), caps: string[] = []; let i = 0;
  for (; i < parts.length && parts[i] === parts[i].toUpperCase() && parts[i].length <= 110; i++) caps.push(parts[i]);
  const own = caps.filter((p) => p && !GENERIC.test(p)).at(-1), tail = i === parts.length - 1 && parts[i].length < 60 ? parts[i] : undefined;
  return own && tail ? `${cap(own)}, ${tail.toLowerCase()}` : own ? cap(own) : tail;
}
/** One-off events carry their real date only in the prose: "on December 31, 2026, from 11:55 PM". */
function dated(text: string): { start: number; end: number } | undefined {
  if (/\bevery\b|series|daily/i.test(text)) return;
  const d = /\bon (?:\w+day,? )?(\w+) (\d{1,2}),? (20\d\d)/i.exec(text), mo = d ? 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(d[1].slice(0, 3).toLowerCase()) / 3 : -1;
  if (!d || mo < 0 || mo % 1) return;
  const day = `${d[3]}-${String(mo + 1).padStart(2, '0')}-${d[2].padStart(2, '0')}`, tm = [...text.matchAll(/\b(\d{1,2}):(\d\d) ?([AP])\.?M/gi)].slice(0, 2).map((m) => ((+m[1] % 12) + (/p/i.test(m[3]) ? 12 : 0)) * 60 + +m[2]);
  const t0 = localTime(day + ' 00:00')!, start = t0 + (tm[0] ?? 0) * 6e4, e = t0 + (tm[1] ?? 24 * 60) * 6e4;
  return { start, end: e <= start ? e + 864e5 : e };
}

const MSI = 'https://www.navcen.uscg.gov/sites/default/files/msi/';
const FILES = ['bridge_1', 'marEvent_1', 'marEventPoly_1', 'marConPoly_1', 'marCon_1', 'miscPoly_1', 'misc_1', 'msib_1', 'msibPoly_1', 'safeZone_1', 'safeZonePoly_1', 'hazNav_1', 'hazNavPoly_1', 'navalActPoly_1'];

/** Local Notices to Mariners near Boston Harbor: bridges, regattas, fireworks barges, construction, safety zones, hazards. */
const msi = defineAdapter({
  id: 'uscg-msi',
  intervalMs: 60 * 60e3,
  async poll(ctx) {
    const out: CityEvent[] = [], now = Date.now(); let ok = 0;
    for (const f of FILES) {
      let d: any;
      try { d = await ctx.json(MSI + f + '.geojson', { timeoutMs: 40e3 }); ok++; }
      catch (e: any) { if (e?.status === 404) { ok++; continue; } if (!ok && f === FILES[2]) throw e; ctx.log(`${f}: ${e.message}`); continue; } // categories with no notices are simply absent
      for (const x of d.features ?? []) {
        const p = x.properties, c = coords(x.geometry); if (!c.length) continue;
        const [lat, lon] = mid(c); if (!inBounds(lat, lon, 0.12)) continue;
        const own = p.SUB_CATEGORY === 'Marine Events' ? dated(String(p.DESCRIPTION ?? '').replace(/^From:.*$/m, '')) : undefined, start = own?.start ?? p.BEGIN_DATE, end = own?.end ?? p.END_DATE;
        if (end && end < now || start && start > now + 60 * 864e5) continue;
        const desc = String(p.DESCRIPTION ?? ''), type = p.TYPE || p.SUB_CATEGORY || 'Notice', bridge = p.SUB_CATEGORY === 'Bridges', live = !start || start <= now;
        const text = desc.split('\n').map((l) => { const g = HEAD.test(l.trim()) ? segs(l.trim()) : []; return g.length > 2 ? (g.at(-1)!.length > 60 ? g.at(-1)! : '') : l; }).filter((l) => !/^\s*Bridge Name:/.test(l) && !/^(General|ATON)\/|^From:|^Location:|^\s*\d\d[-°]|^[\d., °NWnw/-]+$/.test(l.trim())).join(' ');
        const name = /Bridge Name:\s*([^\n]+)/.exec(desc)?.[1]?.trim() ?? named(desc), what = KINDS[type] ?? type.toLowerCase().replace(/\s*\(.*\)|\/.*/g, ''), water = /Submerged Land Act|^Sector /.test(p.WATERWAY_NAME ?? '') ? undefined : p.WATERWAY_NAME, t = p.MODIFIED_DATE ?? p.CREATE_DATE;
        out.push({
          id: 'uscg-msi:' + p.MSI_UID + '-' + f, source: 'uscg-msi', basis: 'scheduled', kind: /Fireworks/.test(type) ? 'fireworks' : bridge ? 'bridge' : 'marine',
          title: plain(name ? what === 'miscellaneous' || what.length > 40 || name.toLowerCase().includes(what) ? name : `${name.replace(/^The /, '')}: ${what}` : low(what) + (water ? `, ${water}` : ''), 110),
          detail: plain(impersonal(text), 380) || undefined, lat, lon, place: water, t, start, end,
          severity: /Safety Zone|Security Zone/i.test(p.SUB_CATEGORY + type) || bridge && live ? 1 : 0,
          url: 'https://www.navcen.uscg.gov/msi', expires: now + 8 * 3600e3,
          props: { status: live ? 'In effect' : 'Upcoming', category: p.SUB_CATEGORY, polygon: c.length > 3 ? c : undefined },
        });
      }
    }
    if (!ok) throw new Error('no NAVCEN notice files could be read');
    ctx.setEvents(out);
  },
});

const ATON = 'https://services9.arcgis.com/Fr5UUTVwNRJlXAkf/arcgis/rest/services/Aids_to_Navigation_Notices_-_Public/FeatureServer/';
const FAULT: Record<string, string> = {
  'LT EXT': 'light extinguished', 'LT IMCH': 'light showing the wrong characteristic', 'LT DIM': 'light dim', 'OFF STATION': 'off station', MISSING: 'missing', SINKING: 'sinking', ADRIFT: 'adrift',
  'DAYMK MISSING': 'daymark missing', 'DAYMK DMGD': 'daymark damaged', 'STRUCT DMGD': 'structure damaged', 'STRUCT DEST': 'structure destroyed', 'SOUND SIG INOP': 'sound signal inoperative',
  'BUOY DMGD': 'buoy damaged', 'RBN IMCH': 'radar beacon faulty', 'HAZ NAV': 'hazard to navigation', TRUB: 'temporarily replaced by an unlighted buoy', TRLB: 'temporarily replaced by a lighted buoy', 'REDUCED INT': 'reduced intensity', 'LT OPER/STRUCT DMGD': 'structure damaged',
};
/** Buoys and lights the Coast Guard lists as faulty. */
const aton = defineAdapter({
  id: 'uscg-aton-faults',
  intervalMs: 6 * 3600e3,
  async poll(ctx) {
    const q = 'query?f=json&where=1%3D1&geometry=-71.2,42.15,-70.6,42.6&geometryType=esriGeometryEnvelope&inSR=4326&outSR=4326&outFields=*';
    const out = new Map<string, CityEvent>();
    const d = await ctx.json(ATON + '0/' + q); if (d.error) throw new Error('aids to navigation: ' + d.error.message);
    for (const f of d.features ?? []) {
      const a = f.attributes, what = String(a.DISCREP_STATUS ?? '').split('/').map((s) => FAULT[s] ?? s.toLowerCase()).join(', ');
      if (!a.NAME || !f.geometry) continue;
      out.set(a.NAME + what, {
        id: 'uscg-aton-faults:' + a.LNM_UID, source: 'uscg-aton-faults', kind: 'marine', basis: 'observed', title: `${a.NAME}: ${what}`,
        lat: f.geometry.y, lon: f.geometry.x, place: /Submerged Land Act/.test(a.WATERWAY_NAME) ? undefined : a.WATERWAY_NAME, t: a.DATE_CREATED, start: a.DATE_CREATED, severity: 0, url: 'https://www.navcen.uscg.gov/msi',
        expires: Date.now() + 36 * 3600e3, props: { status: 'Not yet corrected', 'light list': a.LLNR || undefined, 'record updated': a.EditDate ? new Date(a.EditDate).toISOString().slice(0, 10) : undefined },
      });
    }
    ctx.setEvents([...out.values()]);
  },
});

const NEFSC = 'https://services2.arcgis.com/C8EMgrsFcRFL6LrL/arcgis/rest/services/';
const SLOW = { s: 41.3, w: -71.2, n: 43.2, e: -69.2 };
/** North Atlantic right whale slow zones (triggered by sightings or acoustic detections) and seasonal speed-restriction areas. */
const whales = defineAdapter({
  id: 'right-whale-slow-zones',
  intervalMs: 3600e3,
  async poll(ctx) {
    const q = `/FeatureServer/0/query?f=geojson&where=1%3D1&outFields=*&geometry=${SLOW.w},${SLOW.s},${SLOW.e},${SLOW.n}&geometryType=esriGeometryEnvelope&inSR=4326&outSR=4326&geometryPrecision=4`;
    const out: CityEvent[] = [], now = Date.now();
    const dma = await ctx.json(NEFSC + 'NEFSC_Dynamic_Management_Areas' + q), sma = await ctx.json(NEFSC + 'NEFSC_Seasonal_Management_Areas' + q);
    if (dma.error || sma.error) throw new Error('NEFSC: ' + (dma.error ?? sma.error).message);
    for (const x of dma.features ?? []) {
      const p = x.properties, poly = coords(x.geometry), m = /^(\d\d)-([A-Z]{3})-(\d{4})/.exec(p.EXPDATE ?? ''); if (!poly.length || p.CANCELLED) continue;
      const end = m ? Date.parse(`${m[1]} ${m[2]} ${m[3]} 05:00:00 GMT`) : undefined; if (end && end < now) continue;
      const firstSeen = ctx.cacheGet<number>('dma-' + p.ID) ?? now; ctx.cacheSet('dma-' + p.ID, firstSeen, 40 * 864e5);
      const [lat, lon] = mid(poly), how = p.TRIGGERTYPE === 'a' ? 'acoustic detection' : p.TRIGGERTYPE === 'v' || p.TRIGGERTYPE === 's' ? 'sighting' : undefined;
      out.push({
        id: 'right-whale-slow-zones:dma-' + p.ID, source: 'right-whale-slow-zones', kind: 'marine', basis: 'observed', title: `Right whale slow zone: ${p.NAME}`,
        detail: `NOAA asks vessels to avoid this area or slow to 10 knots${how ? ` after an ${how}`.replace('an sighting', 'a sighting') : ''} of right whales.`, lat, lon, place: p.NAME,
        t: firstSeen, end, severity: 1, url: 'https://www.fisheries.noaa.gov/national/endangered-species-conservation/reducing-vessel-strikes-north-atlantic-right-whales', expires: now + 6 * 3600e3,
        props: { status: 'Voluntary', trigger: how, polygon: poly },
      });
    }
    for (const x of sma.features ?? []) {
      const p = x.properties, poly = coords(x.geometry), year = new Date(now).getUTCFullYear(); if (!poly.length || !p.STARTDATE || !p.ENDDATE) continue;
      const at = (d: number, y: number) => { const k = new Date(d); return Date.UTC(y, k.getUTCMonth(), k.getUTCDate()); };
      const inSeason = [[p.STARTDATE, p.ENDDATE], [p.STARTDATE2, p.ENDDATE2]].some(([a, b]) => a && b && [year - 1, year].some((y) => { const s = at(a, y), e = at(b, at(b, y) < s ? y + 1 : y); return now >= s && now <= e + 864e5; }));
      const [lat, lon] = mid(poly); if (!inSeason || lat < 41.4) continue;
      const began = [year, year - 1].map((y) => at(p.STARTDATE, y)).find((x) => x <= now) ?? now;
      out.push({
        id: 'right-whale-slow-zones:sma-' + (p.zone_abbr || p.OBJECTID), source: 'right-whale-slow-zones', kind: 'marine', basis: 'scheduled', title: `Right whale speed restriction: ${p.zone_name ?? p.NAME}`,
        detail: plain(`Vessels of 65 feet or more must travel at 10 knots or less. ${p.zone_comme ?? ''}`), lat, lon, place: p.zone_name ?? p.NAME, t: began, start: began, severity: 1, expires: now + 6 * 3600e3,
        url: 'https://www.fisheries.noaa.gov/national/endangered-species-conservation/reducing-vessel-strikes-north-atlantic-right-whales', props: { status: 'Mandatory', polygon: poly },
      });
    }
    ctx.setEvents(out);
  },
});

export default [msi, aton, whales];
