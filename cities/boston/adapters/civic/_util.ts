import type { AdapterContext } from '../../../../server/src/core/adapter.ts';
import { localTime, plain } from '../../../../server/src/core/adapter.ts';

export const DAY = 86400e3, HOUR = 3600e3;

/** Analyze Boston (CKAN) read-only SQL. Documented API, PDDL data. */
const CKAN = 'https://data.boston.gov/api/3/action/datastore_search_sql?sql=';
export async function ckan<T = Record<string, any>>(ctx: AdapterContext, sql: string): Promise<T[]> {
  const d = await ctx.json(CKAN + encodeURIComponent(sql), { timeoutMs: 45000 });
  if (!d?.success) throw new Error('data.boston.gov query failed');
  return d.result.records;
}
/** Socrata SoQL GET */
export const soda = <T = Record<string, any>>(ctx: AdapterContext, host: string, id: string, q: Record<string, string | number>) =>
  ctx.json<T[]>(`https://${host}/resource/${id}.json?` + new URLSearchParams(Object.entries(q).map(([k, v]) => ['$' + k, String(v)])), { timeoutMs: 40000 });

/** YYYY-MM-DD wall-clock day in Boston, offset by `days`. */
export const dayStr = (days = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(Date.now() + days * DAY));
/** Naive local timestamp (any suffix such as "+00" or "Z" is ignored because the publisher mislabels it). */
export const local = (s: unknown) => s ? localTime(String(s).slice(0, 19)) : undefined;
/** ~100 m */
export const blur = (x: number) => Math.round(x * 1000) / 1000;
export const title = (s: string) => s.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
export const sentence = (s: string) => { const t = plain(s, 140); return t && t === t.toUpperCase() ? t[0] + t.slice(1).toLowerCase() : t; };
export const money = (n: number) => n >= 1e6 ? `$${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : `$${Math.round(n / 1000)}k`;
/** "42 Sullivan St, Boston" → "Sullivan St" (never publish a house number for a complaint) */
export const street = (a: unknown) => plain(String(a ?? '').split(',')[0].replace(/^[\d\s/&-]+[A-Z]?\s+/, ''), 60);
export const top = (c: Map<string, number>, n = 4) => [...c].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${v}`).join(', ');
export const add = (c: Map<string, number>, k: string, n = 1) => c.set(k, (c.get(k) ?? 0) + n);
export const shortDay = (t: number) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' }).format(t);

/** Inverse of EPSG:2249 (NAD83 Massachusetts Mainland, US survey feet): the gpsx/gpsy columns on city licences. */
export function fromStatePlane(xft: number, yft: number): { lat: number; lon: number } | undefined {
  if (!(xft > 6e5 && xft < 9e5 && yft > 2.8e6 && yft < 3.1e6)) return undefined;
  const k = Math.PI / 180, a = 6378137, e = Math.sqrt(0.00669438002290), us = 1200 / 3937;
  const t = (p: number) => Math.tan(Math.PI / 4 - p / 2) / Math.pow((1 - e * Math.sin(p)) / (1 + e * Math.sin(p)), e / 2);
  const m = (p: number) => Math.cos(p) / Math.sqrt(1 - e * e * Math.sin(p) ** 2);
  const p1 = (42 + 41 / 60) * k, p2 = (41 + 43 / 60) * k, p0 = 41 * k;
  const n = Math.log(m(p1) / m(p2)) / Math.log(t(p1) / t(p2)), F = m(p1) / (n * t(p1) ** n), r0 = a * F * t(p0) ** n;
  const x = xft * us - 200000, y = r0 - (yft * us - 750000), r = Math.hypot(x, y), tp = (r / (a * F)) ** (1 / n);
  let p = Math.PI / 2 - 2 * Math.atan(tp);
  for (let i = 0; i < 6; i++) p = Math.PI / 2 - 2 * Math.atan(tp * ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2));
  return { lat: p / k, lon: Math.atan2(x, y) / n / k - 71.5 };
}

/** Neighborhood-scale points derived from the city's own geocoded permits (mean per ZIP). */
export async function zipCentroids(ctx: AdapterContext): Promise<Record<string, { lat: number; lon: number }>> {
  const hit = ctx.cacheGet('zips'); if (hit) return hit;
  const rows = await ckan(ctx, 'SELECT zip, avg(y_latitude) la, avg(x_longitude) lo, count(*) n FROM "6ddcd912-32a0-43df-9908-63574f8c7e77" WHERE y_latitude > 42 GROUP BY zip');
  const out: Record<string, { lat: number; lon: number }> = {};
  for (const r of rows) if (+r.n > 50) out[r.zip] = { lat: blur(+r.la), lon: blur(+r.lo) };
  ctx.cacheSet('zips', out, 30 * DAY);
  return out;
}
/** "Missing / Knocked Down Sign" → "Missing / knocked down sign", keeping short acronyms */
export const sentenceCase = (s: string) => { const t = plain(s, 120).replace(/\s*\([A-Z]\d+\)$/, ''); return t.slice(0, 1) + t.slice(1).replace(/\b([A-Z])([a-z]+)/g, (_, a, b) => a.toLowerCase() + b); };
