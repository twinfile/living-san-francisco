import { createHash } from 'node:crypto';
import { defineAdapter, distM, plain, ts } from '../../../../server/src/core/adapter.ts';
import { BOUNDS, inBounds, type CityEvent, type Entity } from '../../../../shared/model.ts';
import { pb } from '../../../../server/src/adapters/transit/_gtfs.ts';
import { HOUR, type P } from './_util.ts';

const thin = (p: P[], max = 60): P[] => { const k = Math.ceil(p.length / max); return p.filter((_, i) => i % k === 0 || i === p.length - 1).map(([a, b]): P => [+a.toFixed(5), +b.toFixed(5)]); };
const length = (p: P[]) => p.slice(1).reduce((a, q, i) => a + distM(...p[i], ...q), 0);
const middle = (p: P[]) => p[Math.floor(p.length / 2)];
const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const hue = (r: number, closed = false) => closed ? '#5b1a1a' : r < 0.35 ? '#b3261e' : r < 0.6 ? '#e4572e' : r < 0.8 ? '#f2b134' : '#4caf6d';
const BBOX = `${BOUNDS.west},${BOUNDS.south},${BOUNDS.east},${BOUNDS.north}`;

// ---- Mapbox vector tiles ------------------------------------------------------------------
const varints = (b: Buffer) => { const out: number[] = []; let i = 0; while (i < b.length) { let r = 0, m = 1, c; do { c = b[i++]; r += (c & 127) * m; m *= 128; } while (c & 128 && i < b.length); out.push(r); } return out; };
const zig = (n: number) => (n % 2 ? -(n + 1) / 2 : n / 2);
export interface Line { path: P[]; props: Record<string, string | number | boolean> }
/** Line features of one layer (all layers when no name is given) as [lat, lon] paths. */
export function tileLines(buf: Buffer, z: number, x: number, y: number, layer?: string): Line[] {
  const out: Line[] = [];
  for (const L of pb(buf).get(3) ?? []) {
    if (!Buffer.isBuffer(L)) continue;
    const l = pb(L), name = String(l.get(1)?.[0] ?? ''); if (layer && name !== layer) continue;
    const ext = Number(l.get(5)?.[0] ?? 4096), keys = (l.get(3) ?? []).map(String);
    const vals = (l.get(4) ?? []).map((v): string | number | boolean => {
      const f = pb(v as Buffer), [k, q] = [...f][0] ?? [1, ['']], raw = q[0];
      return k === 1 ? String(raw) : k === 3 ? (raw as Buffer).readDoubleLE(0) : k === 6 ? zig(raw as number) : k === 7 ? !!raw : Number(raw);
    });
    const at = (px: number, py: number): P => { const n = 2 ** z, lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + py / ext)) / n))) * 180 / Math.PI; return [lat, ((x + px / ext) / n) * 360 - 180]; };
    for (const F of l.get(2) ?? []) {
      const f = pb(F as Buffer); if (f.get(3)?.[0] !== 2) continue;
      const tags = varints((f.get(2)?.[0] as Buffer) ?? Buffer.alloc(0)), g = varints((f.get(4)?.[0] as Buffer) ?? Buffer.alloc(0)), props: Line['props'] = {};
      for (let i = 0; i + 1 < tags.length; i += 2) props[keys[tags[i]]] = vals[tags[i + 1]];
      let i = 0, cx = 0, cy = 0, cur: P[] = []; const flush = () => { if (cur.length > 1) out.push({ path: cur, props }); cur = []; };
      while (i < g.length) {
        const cmd = g[i] & 7, n = g[i] >> 3; i++; if (cmd === 7) continue;
        for (let k = 0; k < n && i + 1 < g.length; k++) { cx += zig(g[i++]); cy += zig(g[i++]); if (cmd === 1) flush(); cur.push(at(cx, cy)); }
      }
      flush();
    }
  }
  return out;
}
export function tilesFor(z: number): [number, number][] {
  const n = 2 ** z, X = (lon: number) => Math.floor(((lon + 180) / 360) * n), Y = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2) * n), out: [number, number][] = [];
  for (let x = X(BOUNDS.west); x <= X(BOUNDS.east); x++) for (let y = Y(BOUNDS.north); y <= Y(BOUNDS.south); y++) out.push([x, y]);
  return out;
}

/** Whole-region speeds from TomTom vector flow tiles. ~20 tiles every 6 minutes stays inside the 200,000 free tile requests a month. */
const ZOOM = 11;
const tomtomFlow = defineAdapter({
  id: 'tomtom-flow',
  intervalMs: 6 * 60e3,
  requires: ['TOMTOM_API_KEY'],
  async poll(ctx) {
    const key = ctx.secret('TOMTOM_API_KEY')!, now = Date.now(), lines: { l: Line; m: number }[] = []; let ok = 0, err: unknown;
    for (const [x, y] of tilesFor(ZOOM)) {
      try {
        const b = await ctx.buffer(`https://api.tomtom.com/traffic/map/4/tile/flow/relative/${ZOOM}/${x}/${y}.pbf?roadTypes=[0,1,2,3]&trafficLevelStep=0.1&margin=0&key=${key}`, { maxBytes: 4e6 }); ok++;
        for (const l of tileLines(b, ZOOM, x, y, 'Traffic flow')) { const c = middle(l.path); if (inBounds(c[0], c[1])) { const m = length(l.path); if (m > 60) lines.push({ l, m }); } }
      } catch (e: any) { if (e?.status === 401 || e?.status === 403 || e?.status === 429) throw new Error(`TomTom HTTP ${e.status}`); err = e; }
    }
    if (!ok) throw new Error('TomTom: ' + String((err as any)?.message ?? 'no tiles').replace(/key=[^&\s]+/g, 'key=…'));
    const rank: Record<string, number> = { Motorway: 4, 'International road': 4, 'Major road': 2, 'Secondary road': 1 };
    lines.sort((a, b) => b.m * (rank[String(b.l.props.road_type)] ?? 1) * (1.6 - Number(b.l.props.traffic_level ?? 1)) - a.m * (rank[String(a.l.props.road_type)] ?? 1) * (1.6 - Number(a.l.props.traffic_level ?? 1)));
    ctx.setEntities([...new Map(lines.slice(0, 900).map(({ l }): [string, Entity] => {
      const path = thin(l.path, 40), c = middle(path), closed = l.props.road_closure === true || l.props.road_closure === 'true', ratio = closed ? 0 : Math.round(Number(l.props.traffic_level ?? 1) * 100) / 100;
      const id = 'tomtom-flow:' + hash([path[0], path.at(-1)].flat().map((v) => v!.toFixed(4)).join() + l.props.road_type);
      return [id, { id, kind: 'roadsegment', source: 'tomtom-flow', basis: 'observed', label: String(l.props.road_type ?? 'Road'), lat: c[0], lon: c[1], t: now, expires: now + 25 * 60e3, props: { path, ratio, color: hue(ratio, closed), status: closed ? 'Closed' : `${Math.round(ratio * 100)}% of free-flow speed`, attribution: '© TomTom' } }];
    })).values()]);
  },
});

const ICON: Record<number, [string, CityEvent['kind']]> = { 1: ['Crash', 'crash'], 2: ['Fog', 'traffic'], 3: ['Dangerous conditions', 'traffic'], 4: ['Heavy rain', 'traffic'], 5: ['Ice', 'traffic'], 6: ['Congestion', 'traffic'], 7: ['Lane closed', 'traffic'], 8: ['Road closed', 'road-closure'], 9: ['Road works', 'construction'], 10: ['High wind', 'traffic'], 11: ['Flooding', 'flood'], 14: ['Broken-down vehicle', 'traffic'] };
const tomtomIncidents = defineAdapter({
  id: 'tomtom-incidents',
  intervalMs: 20 * 60e3, // 2,500 free requests a month
  requires: ['TOMTOM_API_KEY'],
  async poll(ctx) {
    const fields = '{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description},startTime,endTime,from,to,length,delay,roadNumbers,timeValidity,lastReportTime}}}', now = Date.now();
    const d = await ctx.json(`https://api.tomtom.com/traffic/services/5/incidentDetails?bbox=${BBOX}&fields=${encodeURIComponent(fields)}&language=en-US&timeValidityFilter=present&key=${ctx.secret('TOMTOM_API_KEY')}`);
    const out: CityEvent[] = [];
    for (const x of d.incidents ?? []) {
      const p = x.properties, g = x.geometry, c: [number, number][] = g?.type === 'Point' ? [g.coordinates] : g?.coordinates ?? []; if (!c.length || !p.id) continue;
      const path = c.map(([lo, la]): P => [la, lo]), [lat, lon] = middle(path), [name, kind] = ICON[p.iconCategory] ?? ['Incident', 'traffic']; if (!inBounds(lat, lon)) continue;
      const mins = Math.round((p.delay ?? 0) / 60); if (p.iconCategory === 6 && mins < 3) continue;
      const road = (p.roadNumbers ?? []).join('/'), where = plain([p.from, p.to && p.to !== p.from ? 'to ' + p.to : ''].filter(Boolean).join(' '), 120);
      out.push({ id: 'tomtom-incidents:' + p.id, kind, source: 'tomtom-incidents', basis: 'observed', title: plain(`${name}${road ? ' on ' + road : ''}${mins >= 2 ? `, about ${mins} min delay` : ''}`, 110), detail: plain([(p.events ?? []).map((e: any) => e.description).join(', '), where].filter(Boolean).join('. '), 300) || undefined, lat, lon, place: where || undefined, t: ts(p.lastReportTime) ?? ts(p.startTime) ?? now, start: ts(p.startTime), end: ts(p.endTime), severity: p.iconCategory === 8 || p.iconCategory === 1 ? (mins >= 10 ? 2 : 1) : mins >= 15 ? 2 : mins >= 6 ? 1 : 0, expires: now + HOUR, props: { delay: mins || undefined, path: path.length > 1 ? thin(path) : undefined, attribution: '© TomTom' } });
    }
    ctx.setEvents(out.sort((a, b) => b.severity - a.severity).slice(0, 350));
  },
});

/** HERE flow covers the region in one call; it stands down when TomTom is configured so roads are not drawn twice. */
const hereFlow = defineAdapter({
  id: 'here-flow',
  intervalMs: 20 * 60e3,
  requires: ['HERE_API_KEY'],
  optional: ['TOMTOM_API_KEY'],
  async poll(ctx) {
    if (ctx.secret('TOMTOM_API_KEY')) return ctx.setEntities([]);
    const d = await ctx.json(`https://data.traffic.hereapi.com/v7/flow?in=bbox:${BBOX}&locationReferencing=shape&functionalClasses=1,2,3&apiKey=${ctx.secret('HERE_API_KEY')}`, { timeoutMs: 40e3 });
    const t = ts(d.sourceUpdated) ?? Date.now(), out: { e: Entity; w: number }[] = [];
    for (const r of d.results ?? []) {
      const f = r.currentFlow, path = (r.location?.shape?.links ?? []).flatMap((l: any) => (l.points ?? []).map((p: any): P => [p.lat, p.lng])) as P[]; if (!f || path.length < 2 || !(f.freeFlow > 0)) continue;
      const p = thin(path, 40), c = middle(p); if (!inBounds(c[0], c[1])) continue;
      const closed = f.traversability === 'closed', ratio = closed ? 0 : Math.min(1, Math.round((f.speed / f.freeFlow) * 100) / 100);
      out.push({ w: (r.location.length ?? 1) * (1.6 - ratio), e: { id: 'here-flow:' + hash(JSON.stringify([p[0], p.at(-1), r.location.description])), kind: 'roadsegment', source: 'here-flow', basis: (f.confidence ?? 1) > 0.7 ? 'observed' : 'estimated', label: plain(r.location.description ?? 'Road', 60), lat: c[0], lon: c[1], t, expires: Date.now() + HOUR, props: { path: p, ratio, mph: Math.round(f.speed * 2.23694), color: hue(ratio, closed), status: closed ? 'Closed' : `${Math.round(ratio * 100)}% of free-flow speed`, attribution: '© HERE' } } });
    }
    ctx.setEntities([...new Map(out.sort((a, b) => b.w - a.w).slice(0, 900).map((x) => [x.e.id, x.e])).values()]);
  },
});
const HERE: Record<string, CityEvent['kind']> = { accident: 'crash', construction: 'construction', roadClosure: 'road-closure' };
const hereIncidents = defineAdapter({
  id: 'here-incidents',
  intervalMs: 30 * 60e3,
  requires: ['HERE_API_KEY'],
  optional: ['TOMTOM_API_KEY'],
  async poll(ctx) {
    if (ctx.secret('TOMTOM_API_KEY')) return ctx.setEvents([]);
    const d = await ctx.json(`https://data.traffic.hereapi.com/v7/incidents?in=bbox:${BBOX}&locationReferencing=shape&lang=en-US&apiKey=${ctx.secret('HERE_API_KEY')}`, { timeoutMs: 40e3 }), now = Date.now(), out: CityEvent[] = [];
    for (const r of d.results ?? []) {
      const i = r.incidentDetails, path = (r.location?.shape?.links ?? []).flatMap((l: any) => (l.points ?? []).map((p: any): P => [p.lat, p.lng])) as P[]; if (!i?.id || !path.length) continue;
      const [lat, lon] = middle(path); if (!inBounds(lat, lon)) continue;
      out.push({ id: 'here-incidents:' + i.id, kind: i.roadClosed ? 'road-closure' : HERE[i.type] ?? 'traffic', source: 'here-incidents', basis: 'observed', title: plain(i.summary?.value ?? i.description?.value ?? i.type, 110), detail: plain(i.description?.value, 300) || undefined, lat, lon, t: ts(i.entryTime) ?? ts(i.startTime) ?? now, start: ts(i.startTime), end: ts(i.endTime), severity: i.roadClosed || i.criticality === 'critical' ? 2 : i.criticality === 'major' ? 1 : 0, expires: now + 2 * HOUR, props: { path: path.length > 1 ? thin(path) : undefined, attribution: '© HERE' } });
    }
    ctx.setEvents(out.sort((a, b) => b.severity - a.severity).slice(0, 350));
  },
});

/** MassDOT Connected Work Zones (CWZ 1.0, a WZDx profile). Free account at api-app.massdot-swzm.com. */
const DIR: Record<string, string> = { northbound: ' northbound', southbound: ' southbound', eastbound: ' eastbound', westbound: ' westbound' };
const IMPACT: Record<string, string> = { 'all-lanes-closed': 'all lanes closed', 'some-lanes-closed': 'lanes closed', 'all-lanes-open': 'lanes open', 'alternating-one-way': 'alternating one-way', 'some-lanes-closed-merge-left': 'merge left', 'some-lanes-closed-merge-right': 'merge right', 'flagging': 'flaggers' };
const cwz = defineAdapter({
  id: 'massdot-work-zones',
  intervalMs: 5 * 60e3,
  requires: ['MASSDOT_CWZ_API_KEY'],
  async poll(ctx) {
    const d = await ctx.json('https://api.massdot-swzm.com/api/v1/cwz/work-zone-feed', { headers: { authorization: 'Bearer ' + ctx.secret('MASSDOT_CWZ_API_KEY') }, timeoutMs: 40e3 });
    if (!Array.isArray(d.features)) throw new Error('unexpected CWZ response');
    const now = Date.now(), out: CityEvent[] = [], upd = ts(d.feed_info?.update_date) ?? now;
    for (const f of d.features) {
      const p = f.properties ?? {}, c = p.core_details ?? {}, g = f.geometry; if (c.event_type && c.event_type !== 'work-zone' && c.event_type !== 'detour') continue;
      const pts = (g?.type === 'LineString' || g?.type === 'MultiPoint' ? g.coordinates : g?.type === 'Point' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates.flat() : []) as [number, number][]; if (!pts.length) continue;
      const path = pts.map(([lo, la]): P => [la, lo]), [lat, lon] = middle(path), start = ts(p.start_date), end = ts(p.end_date); if (!inBounds(lat, lon) || end && end < now || start && start > now + 3 * 864e5) continue;
      const live = !start || start <= now, impact = IMPACT[p.vehicle_impact] ?? '', closed = p.vehicle_impact === 'all-lanes-closed';
      out.push({ id: 'massdot-work-zones:' + (f.id ?? hash(JSON.stringify([c.road_names, p.start_date, pts[0]]))), kind: closed ? 'road-closure' : 'construction', source: 'massdot-work-zones', basis: p.start_date_verified || p.is_start_date_verified ? 'observed' : 'scheduled', title: plain(`${(c.road_names ?? ['Road']).join('/')}${DIR[c.direction] ?? ''}: ${c.event_type === 'detour' ? 'detour' : 'work zone'}${impact ? ', ' + impact : ''}`, 110), detail: plain(c.description, 300) || undefined, lat, lon, t: ts(c.update_date) ?? upd, start, end, severity: closed && live ? 2 : /some-lanes|alternating/.test(p.vehicle_impact ?? '') && live ? 1 : 0, expires: now + HOUR, props: { status: live ? 'Active' : 'Upcoming', path: path.length > 1 ? thin(path) : undefined } });
    }
    ctx.setEvents(out.slice(0, 500));
  },
});

export default [tomtomFlow, tomtomIncidents, hereFlow, hereIncidents, cwz];
