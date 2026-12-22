/**
 * SGP4 (near-Earth branch, WGS-72, after Vallado et al. 2006) with just enough geometry for passes.
 * Matches the published test vectors to well under a metre; real-world error is that of the element set
 * (about 1 to 3 km for LEO within a day of epoch, under 0.1 degree and 1 second as seen from the ground).
 * Orbits with periods of 225 min or more need deep-space terms and are refused.
 */
const RE = 6378.135, XKE = 0.0743669161331734132, J2 = 0.001082616, J3 = -0.00000253881, J4 = -0.00000165597, J3J2 = J3 / J2, TAU = 2 * Math.PI, D = Math.PI / 180;
export interface Elements { id: number; name: string; epoch: number; n: number; e: number; i: number; raan: number; argp: number; m: number; bstar: number }
export interface Vec { x: number; y: number; z: number }

/** CelesTrak OMM JSON record → elements in radians and radians/minute. */
export function fromOmm(o: any): Elements {
  const ep = String(o.EPOCH), m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):([\d.]+)/.exec(ep)!;
  return {
    id: +o.NORAD_CAT_ID, name: o.OBJECT_NAME, epoch: Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) + +m[6] * 1000, n: (+o.MEAN_MOTION * TAU) / 1440, e: +o.ECCENTRICITY,
    i: +o.INCLINATION * D, raan: +o.RA_OF_ASC_NODE * D, argp: +o.ARG_OF_PERICENTER * D, m: +o.MEAN_ANOMALY * D, bstar: +o.BSTAR,
  };
}

/** Returns a propagator giving TEME position in km at an epoch-ms time. */
export function sgp4(s: Elements): (t: number) => Vec {
  if (TAU / s.n >= 225) throw new Error('deep-space orbit not supported: ' + s.name);
  const { e, bstar: b } = s, cosi = Math.cos(s.i), sini = Math.sin(s.i), c2 = cosi * cosi, c4i = c2 * c2, ome = 1 - e * e, rte = Math.sqrt(ome);
  const ak = (XKE / s.n) ** (2 / 3), d1 = (0.75 * J2 * (3 * c2 - 1)) / (rte * ome); let del = d1 / (ak * ak);
  const adel = ak * (1 - del * del - del * (1 / 3 + (134 * del * del) / 81)); del = d1 / (adel * adel);
  const no = s.n / (1 + del), ao = (XKE / no) ** (2 / 3), po = ao * ome, con42 = 1 - 5 * c2, con41 = -con42 - c2 - c2, rp = ao * (1 - e), simple = rp < 220 / RE + 1;
  let sf = 78, q = ((120 - 78) / RE) ** 4; const perige = (rp - 1) * RE;
  if (perige < 156) { sf = perige < 98 ? 20 : perige - 78; q = ((120 - sf) / RE) ** 4; }
  sf = sf / RE + 1;
  const pinv = 1 / (po * po), tsi = 1 / (ao - sf), eta = ao * e * tsi, eta2 = eta * eta, eeta = e * eta, psi = Math.abs(1 - eta2), coef = q * tsi ** 4, coef1 = coef / psi ** 3.5;
  const cc2 = coef1 * no * (ao * (1 + 1.5 * eta2 + eeta * (4 + eta2)) + ((0.375 * J2 * tsi) / psi) * con41 * (8 + 3 * eta2 * (8 + eta2))), cc1 = b * cc2;
  const cc3 = e > 1e-4 ? (-2 * coef * tsi * J3J2 * no * sini) / e : 0, x1 = 1 - c2;
  const cc4 = 2 * no * coef1 * ao * ome * (eta * (2 + 0.5 * eta2) + e * (0.5 + 2 * eta2) - ((J2 * tsi) / (ao * psi)) * (-3 * con41 * (1 - 2 * eeta + eta2 * (1.5 - 0.5 * eeta)) + 0.75 * x1 * (2 * eta2 - eeta * (1 + eta2)) * Math.cos(2 * s.argp)));
  const cc5 = 2 * coef1 * ao * ome * (1 + 2.75 * (eta2 + eeta) + eeta * eta2);
  const t1 = 1.5 * J2 * pinv * no, t2 = 0.5 * t1 * J2 * pinv, t3 = -0.46875 * J4 * pinv * pinv * no;
  const mdot = no + 0.5 * t1 * rte * con41 + 0.0625 * t2 * rte * (13 - 78 * c2 + 137 * c4i);
  const argpdot = -0.5 * t1 * con42 + 0.0625 * t2 * (7 - 114 * c2 + 395 * c4i) + t3 * (3 - 36 * c2 + 49 * c4i);
  const xh = -t1 * cosi, nodedot = xh + (0.5 * t2 * (4 - 19 * c2) + 2 * t3 * (3 - 7 * c2)) * cosi;
  const omgcof = b * cc3 * Math.cos(s.argp), xmcof = e > 1e-4 ? (-(2 / 3) * coef * b) / eeta : 0, nodecf = 3.5 * ome * xh * cc1, t2cof = 1.5 * cc1;
  const xlcof = (-0.25 * J3J2 * sini * (3 + 5 * cosi)) / (Math.abs(cosi + 1) > 1.5e-12 ? 1 + cosi : 1.5e-12), aycof = -0.5 * J3J2 * sini;
  const delmo = (1 + eta * Math.cos(s.m)) ** 3, sinmo = Math.sin(s.m), x7 = 7 * c2 - 1, sq = cc1 * cc1;
  const d2 = 4 * ao * tsi * sq, tt = (d2 * tsi * cc1) / 3, d3 = (17 * ao + sf) * tt, d4 = 0.5 * tt * ao * tsi * (221 * ao + 31 * sf) * cc1;
  const t3cof = d2 + 2 * sq, t4cof = 0.25 * (3 * d3 + cc1 * (12 * d2 + 10 * sq)), t5cof = 0.2 * (3 * d4 + 12 * cc1 * d3 + 6 * d2 * d2 + 15 * sq * (2 * d2 + sq));
  return (ms) => {
    const t = (ms - s.epoch) / 60e3, tsq = t * t, xmdf = s.m + mdot * t, adf = s.argp + argpdot * t; let mm = xmdf, argp = adf; const node = s.raan + nodedot * t + nodecf * tsq;
    let ta = 1 - cc1 * t, te = b * cc4 * t, tl = t2cof * tsq;
    if (!simple) {
      const x = omgcof * t + xmcof * ((1 + eta * Math.cos(xmdf)) ** 3 - delmo); mm = xmdf + x; argp = adf - x;
      ta -= d2 * tsq + d3 * tsq * t + d4 * tsq * tsq; te += b * cc5 * (Math.sin(mm) - sinmo); tl += t3cof * tsq * t + tsq * tsq * (t4cof + t * t5cof);
    }
    const a = (XKE / no) ** (2 / 3) * ta * ta, ec = Math.max(1e-6, e - te); mm += no * tl;
    const ax = ec * Math.cos(argp), k = 1 / (a * (1 - ec * ec)), ay = ec * Math.sin(argp) + k * aycof, u = (mm + argp + k * xlcof * ax) % TAU; // longitude minus node
    let E = u; for (let j = 0; j < 12; j++) { let d = (u - ay * Math.cos(E) + ax * Math.sin(E) - E) / (1 - Math.cos(E) * ax - Math.sin(E) * ay); d = Math.max(-0.95, Math.min(0.95, d)); E += d; if (Math.abs(d) < 1e-12) break; }
    const sE = Math.sin(E), cE = Math.cos(E), es = ax * sE - ay * cE, el2 = ax * ax + ay * ay, pl = a * (1 - el2), rl = a * (1 - (ax * cE + ay * sE)), be = Math.sqrt(1 - el2), w = es / (1 + be);
    const su0 = (a / rl) * (sE - ay - ax * w), cu0 = (a / rl) * (cE - ax + ay * w), s2 = 2 * su0 * cu0, c2u = 1 - 2 * su0 * su0, k1 = (0.5 * J2) / pl, k2 = k1 / pl;
    const r = (rl * (1 - 1.5 * k2 * be * con41) + 0.5 * k1 * x1 * c2u) * RE, su = Math.atan2(su0, cu0) - 0.25 * k2 * x7 * s2, nd = node + 1.5 * k2 * cosi * s2, inc = s.i + 1.5 * k2 * cosi * sini * c2u;
    const ss = Math.sin(su), cs = Math.cos(su), sn = Math.sin(nd), cn = Math.cos(nd), ci = Math.cos(inc);
    return { x: r * (-sn * ci * ss + cn * cs), y: r * (cn * ci * ss + sn * cs), z: r * Math.sin(inc) * ss };
  };
}

export const jd = (ms: number) => ms / 864e5 + 2440587.5;
/** Greenwich mean sidereal time, radians. */
export function gmst(ms: number): number {
  const T = (jd(ms) - 2451545) / 36525, sec = 67310.54841 + (876600 * 3600 + 8640184.812866) * T + 0.093104 * T * T - 6.2e-6 * T ** 3;
  return ((((sec % 86400) / 240) * D) % TAU + TAU) % TAU;
}
const A = 6378.137, F = 1 / 298.257223563, E2 = F * (2 - F);
/** Azimuth/elevation (degrees) and range (km) of a TEME position from a geodetic observer. */
export function look(p: Vec, ms: number, lat: number, lon: number, altKm = 0.01) {
  const th = gmst(ms), x = p.x * Math.cos(th) + p.y * Math.sin(th), y = -p.x * Math.sin(th) + p.y * Math.cos(th);
  const f = lat * D, l = lon * D, N = A / Math.sqrt(1 - E2 * Math.sin(f) ** 2), dx = x - (N + altKm) * Math.cos(f) * Math.cos(l), dy = y - (N + altKm) * Math.cos(f) * Math.sin(l), dz = p.z - (N * (1 - E2) + altKm) * Math.sin(f);
  const e = -Math.sin(l) * dx + Math.cos(l) * dy, n = -Math.sin(f) * Math.cos(l) * dx - Math.sin(f) * Math.sin(l) * dy + Math.cos(f) * dz, u = Math.cos(f) * Math.cos(l) * dx + Math.cos(f) * Math.sin(l) * dy + Math.sin(f) * dz, range = Math.hypot(e, n, u);
  return { az: (Math.atan2(e, n) / D + 360) % 360, el: Math.asin(u / range) / D, range };
}
/** Point on the ground below (geodetic) and height in km. */
export function subpoint(p: Vec, ms: number) {
  const r = Math.hypot(p.x, p.y), lon = ((Math.atan2(p.y, p.x) - gmst(ms)) / D + 540) % 360 - 180; let f = Math.atan2(p.z, r), N = A;
  for (let i = 0; i < 5; i++) { N = A / Math.sqrt(1 - E2 * Math.sin(f) ** 2); f = Math.atan2(p.z + N * E2 * Math.sin(f), r); }
  return { lat: f / D, lon: lon < -180 ? lon + 360 : lon, alt: r / Math.cos(f) - N };
}
/** Sun direction, equatorial of date, km (low precision, 0.01 degree). */
export function sunVec(ms: number): Vec {
  const n = jd(ms) - 2451545, g = (357.528 + 0.9856003 * n) * D, l = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D, ep = (23.439 - 4e-7 * n) * D, r = (1.00014 - 0.01671 * Math.cos(g) - 0.00014 * Math.cos(2 * g)) * 149597870.7;
  return { x: r * Math.cos(l), y: r * Math.cos(ep) * Math.sin(l), z: r * Math.sin(ep) * Math.sin(l) };
}
/** In sunlight? Conical umbra test. */
export function sunlit(p: Vec, ms: number): boolean {
  const s = sunVec(ms), R = Math.hypot(s.x, s.y, s.z), along = (p.x * s.x + p.y * s.y + p.z * s.z) / R; if (along > 0) return true;
  const off = Math.sqrt(Math.max(0, p.x * p.x + p.y * p.y + p.z * p.z - along * along)); return off > A + along * ((695700 - A) / R);
}
