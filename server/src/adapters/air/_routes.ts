import { ourAirports, vrsAirlineRoutes, vrsAirlines } from '@twinfile/feeds';
import { distM, type AdapterContext } from '../../core/adapter.ts';
import { AIRLINE } from './_privacy.ts';
import { AIRPORT } from './_runways.ts';

/**
 * Callsign → route from Virtual Radar Server's standing data (CC0), one CSV per airline, and airport names from OurAirports
 * (public domain). Community-maintained schedules: every leg is checked against where the aircraft actually is before use.
 */
type Airport = [iata: string, city: string, lat: number, lon: number];
export interface Leg { from: string; to: string; fromIata: string; toIata: string }

let airports: Record<string, Airport> | undefined, airlines: Record<string, string> | undefined;
const routes = new Map<string, Record<string, string>>(), tried = new Map<string, number>();
let busy = false, lastFetch = 0;

async function load(ctx: AdapterContext, want: string | undefined) {
  airports ??= ctx.cacheGet('airports'); airlines ??= ctx.cacheGet('airlines');
  if (!airlines) {
    airlines = await vrsAirlines();
    ctx.cacheSet('airlines', airlines, 30 * 86400e3); return;
  }
  if (!airports) {
    const rows = await ourAirports({ timeoutMs: 60e3 });
    airports = Object.fromEntries(Object.values(rows).map((r) => [r.icao, [r.iata, r.city, r.lat, r.lon]]));
    ctx.cacheSet('airports', airports, 30 * 86400e3); return;
  }
  if (!want) return;
  tried.set(want, Date.now());
  const m = await vrsAirlineRoutes({ icao: want }); routes.set(want, m);
  ctx.cacheSet('routes:' + want, m, 7 * 86400e3);
}

/** Fetch at most one missing file every few seconds, in the background; never delays positions. */
export function warm(ctx: AdapterContext, callsigns: string[]) {
  if (busy || Date.now() - lastFetch < 3000) return;
  let want: string | undefined;
  for (const c of callsigns) {
    const a = AIRLINE.exec(c)?.[1]; if (!a || routes.has(a)) continue;
    const hit = ctx.cacheGet('routes:' + a); if (hit) { routes.set(a, hit); continue; }
    if (Date.now() - (tried.get(a) ?? 0) > 6 * 3600e3) { want = a; break; }
  }
  if (!want && airports && airlines) return;
  busy = true; lastFetch = Date.now();
  load(ctx, want).catch(() => { lastFetch = Date.now() + 60e3; }).finally(() => { busy = false; });
}

export const airlineName = (callsign: string) => airlines?.[AIRLINE.exec(callsign)?.[1] ?? ''];

/** Pick the leg the aircraft can plausibly be flying, or nothing. */
export function route(callsign: string, lat: number, lon: number, low?: 'arr' | 'dep'): Leg | undefined {
  const codes = routes.get(AIRLINE.exec(callsign)?.[1] ?? '')?.[callsign]?.split('-'); if (!codes || !airports) return;
  let best: { leg: Leg; detour: number } | undefined;
  for (let i = 0; i + 1 < codes.length; i++) {
    const a = airports[codes[i]], b = airports[codes[i + 1]]; if (!a || !b) continue;
    const len = distM(a[2], a[3], b[2], b[3]), detour = distM(a[2], a[3], lat, lon) + distM(lat, lon, b[2], b[3]) - len;
    if (detour > Math.max(150e3, len * 0.15)) continue;
    if (AIRPORT && (low === 'arr' && codes[i + 1] !== AIRPORT.icao || low === 'dep' && codes[i] !== AIRPORT.icao)) continue;
    if (!best || detour < best.detour) best = { detour, leg: { from: `${a[1]} (${a[0]})`, to: `${b[1]} (${b[0]})`, fromIata: a[0], toIata: b[0] } };
  }
  return best?.leg;
}
