/** Sun, Moon and planets from Meeus, "Astronomical Algorithms" (truncated): Moon to about 0.01 to 0.02°, Sun 0.01°, planets a few arcminutes. */
import { gmst, jd } from './_orbit.ts';
const D = Math.PI / 180, mod = (x: number, m = 360) => ((x % m) + m) % m, sin = (d: number) => Math.sin(d * D), cos = (d: number) => Math.cos(d * D);
const DT = 69.2e3; // TT − UTC, ms, good for this decade
export const T = (ms: number) => (jd(ms + DT) - 2451545) / 36525;
export interface Pos { ra: number; dec: number; distKm: number }

export function obliquity(t: number) { return 23.4392911 - 0.0130042 * t + 0.00256 * cos(125.04 - 1934.136 * t); }
const nutLon = (t: number) => -0.00478 * sin(125.04 - 1934.136 * t);
const equ = (lon: number, lat: number, t: number) => {
  const e = obliquity(t); return { ra: mod(Math.atan2(sin(lon) * cos(e) - Math.tan(lat * D) * sin(e), cos(lon)) / D), dec: Math.asin(sin(lat) * cos(e) + cos(lat) * sin(e) * sin(lon)) / D };
};
/** Apparent ecliptic longitude (°) and distance (AU). */
export function sunEcl(ms: number) {
  const t = T(ms), L = 280.46646 + 36000.76983 * t + 0.0003032 * t * t, M = 357.52911 + 35999.05029 * t - 0.0001537 * t * t, e = 0.016708634 - 0.000042037 * t;
  const C = (1.914602 - 0.004817 * t) * sin(M) + (0.019993 - 0.000101 * t) * sin(2 * M) + 0.000289 * sin(3 * M);
  return { lon: mod(L + C - 0.00569 + nutLon(t)), r: (1.000001018 * (1 - e * e)) / (1 + e * cos(M + C)), geo: mod(L + C) };
}
export function sun(ms: number): Pos { const s = sunEcl(ms); return { ...equ(s.lon, 0, T(ms)), distKm: s.r * 149597870.7 }; }

// D, M, M', F, Σl (1e-6°), Σr (1e-3 km)
const LR: number[][] = [[0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968], [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149], [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733], [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743], [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0], [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210], [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208], [2, 1, 0, 0, -6766, 30824], [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831], [2, 0, 2, 0, 3994, -10445], [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403], [0, 1, -2, 0, -2689, -7003], [2, 0, -1, 2, -2602, 0], [2, -1, -2, 0, 2390, 10056], [1, 0, 1, 0, -2348, 6322], [2, -2, 0, 0, 2236, -9884], [0, 1, 2, 0, -2120, 5751], [0, 2, 0, 0, -2069, 0], [2, -2, -1, 0, 2048, -4950], [2, 0, 1, -2, -1773, 4130], [2, 0, 0, 2, -1595, 0], [4, -1, -1, 0, 1215, -3958], [0, 0, 2, 2, -1110, 0], [3, 0, -1, 0, -892, 3258]];
const B: number[][] = [[0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237], [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198], [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324], [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359], [2, -1, -1, 1, 2463], [2, -1, 0, 1, 2211], [2, -1, -1, -1, 2065], [0, 1, -1, -1, -1870], [4, 0, -1, -1, 1828], [0, 1, 0, 1, -1794], [0, 0, 0, 3, -1749], [0, 1, -1, 1, -1565], [1, 0, 0, 1, -1491], [0, 1, 1, 1, -1475], [0, 1, 1, -1, -1410], [0, 1, 0, -1, -1344], [1, 0, 0, -1, -1335]];
export function moonEcl(ms: number) {
  const t = T(ms), Lp = 218.3164477 + 481267.88123421 * t - 0.0015786 * t * t, d = 297.8501921 + 445267.1114034 * t - 0.0018819 * t * t, m = 357.5291092 + 35999.0502909 * t, mp = 134.9633964 + 477198.8675055 * t + 0.0087414 * t * t, f = 93.272095 + 483202.0175233 * t - 0.0036539 * t * t;
  const E = 1 - 0.002516 * t, a1 = 119.75 + 131.849 * t, a2 = 53.09 + 479264.29 * t, a3 = 313.45 + 481266.484 * t; let l = 3958 * sin(a1) + 1962 * sin(Lp - f) + 318 * sin(a2), r = 0, b = -2235 * sin(Lp) + 382 * sin(a3) + 175 * sin(a1 - f) + 175 * sin(a1 + f) + 127 * sin(Lp - mp) - 115 * sin(Lp + mp);
  for (const [x, y, z, w, sl, sr] of LR) { const a = x * d + y * m + z * mp + w * f, k = E ** Math.abs(y); l += sl * k * sin(a); r += sr * k * cos(a); }
  for (const [x, y, z, w, sb] of B) b += sb * E ** Math.abs(y) * sin(x * d + y * m + z * mp + w * f);
  return { lon: mod(Lp + l / 1e6 + nutLon(t)), lat: b / 1e6, distKm: 385000.56 + r / 1000 };
}
export function moon(ms: number): Pos { const m = moonEcl(ms); return { ...equ(m.lon, m.lat, T(ms)), distKm: m.distKm }; }
/** Moon minus Sun in ecliptic longitude, 0..360. 0 new, 90 first quarter, 180 full. */
export const elongation = (ms: number) => mod(moonEcl(ms).lon - sunEcl(ms).lon);

// JPL approximate elements, 1800–2050: a, e, i, L, peri, node and rates per century
const EL: Record<string, number[]> = {
  Mercury: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  Venus: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
  Earth: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
  Mars: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  Jupiter: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  Saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
};
export const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'] as const;
function helio(n: string, t: number) {
  const k = EL[n], v = (i: number) => k[i] + k[i + 6] * t, a = v(0), e = v(1), i = v(2), w = v(4), O = v(5), M = mod(v(3) - w + 180) - 180; let E = M + (e / D) * sin(M);
  for (let j = 0; j < 8; j++) E += (M - (E - (e / D) * sin(E))) / (1 - e * cos(E));
  const x = a * (cos(E) - e), y = a * Math.sqrt(1 - e * e) * sin(E), p = w - O;
  return [(cos(p) * cos(O) - sin(p) * sin(O) * cos(i)) * x + (-sin(p) * cos(O) - cos(p) * sin(O) * cos(i)) * y, (cos(p) * sin(O) + sin(p) * cos(O) * cos(i)) * x + (-sin(p) * sin(O) + cos(p) * cos(O) * cos(i)) * y, sin(p) * sin(i) * x + cos(p) * sin(i) * y];
}
/** Geocentric place of date (with precession and light time), distance and rough visual magnitude. */
export function planet(n: string, ms: number): Pos & { mag: number; elong: number } {
  const t = T(ms); let tau = 0, v = [0, 0, 0], dist = 1; const e = helio('Earth', t); let h = e;
  for (let i = 0; i < 2; i++) { h = helio(n, t - tau / 36525); v = h.map((x, j) => x - e[j]); dist = Math.hypot(...v); tau = dist * 0.0057755; }
  const lon = Math.atan2(v[1], v[0]) / D + 1.396971 * t, lat = Math.asin(v[2] / dist) / D, r = Math.hypot(...h), R = Math.hypot(...e);
  const ph = Math.acos(Math.max(-1, Math.min(1, (r * r + dist * dist - R * R) / (2 * r * dist)))) / D, k = 5 * Math.log10(r * dist);
  const mag = n === 'Mercury' ? -0.36 + k + 0.027 * ph + 2.2e-13 * ph ** 6 : n === 'Venus' ? -4.34 + k + 0.013 * ph + 4.2e-7 * ph ** 3 : n === 'Mars' ? -1.51 + k + 0.016 * ph : n === 'Jupiter' ? -9.25 + k + 0.014 * ph : -8.9 + k + 0.044 * ph;
  const elong = Math.acos(Math.max(-1, Math.min(1, (R * R + dist * dist - r * r) / (2 * R * dist)))) / D;
  return { ...equ(mod(lon), lat, t), distKm: dist * 149597870.7, mag, elong };
}
/** Topocentric azimuth/elevation (°, no refraction). */
export function altaz(p: Pos, ms: number, lat: number, lon: number) {
  const { ra, dec } = topo(p, ms, lat, lon), H = gmst(ms) / D + lon - ra;
  return { el: Math.asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(H)) / D, az: mod(Math.atan2(sin(H), cos(H) * sin(lat) - Math.tan(dec * D) * cos(lat)) / D + 180) };
}
export function topo(p: Pos, ms: number, lat: number, lon: number): Pos {
  const u = Math.atan(0.99664719 * Math.tan(lat * D)), rs = 0.99664719 * Math.sin(u), rc = Math.cos(u), th = gmst(ms) / D + lon;
  const x = p.distKm * cos(p.dec) * cos(p.ra) - 6378.14 * rc * cos(th), y = p.distKm * cos(p.dec) * sin(p.ra) - 6378.14 * rc * sin(th), z = p.distKm * sin(p.dec) - 6378.14 * rs, d = Math.hypot(x, y, z);
  return { ra: mod(Math.atan2(y, x) / D), dec: Math.asin(z / d) / D, distKm: d };
}
export const separation = (a: Pos, b: Pos) => { const h = Math.sin(((b.dec - a.dec) * D) / 2) ** 2 + cos(a.dec) * cos(b.dec) * Math.sin(((b.ra - a.ra) * D) / 2) ** 2; return (2 * Math.asin(Math.sqrt(h))) / D; };
/** Bisect a continuous angular function for target degrees. */
export function crossing(f: (t: number) => number, target: number, a: number, b: number): number {
  const g = (t: number) => mod(f(t) - target + 180) - 180; let x = a, y = b; const s = g(x);
  for (let i = 0; i < 50 && y - x > 500; i++) { const m = (x + y) / 2; if (g(m) * s > 0) x = m; else y = m; }
  return Math.round((x + y) / 2);
}
