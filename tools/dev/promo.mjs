// Records the second film, about a minute long: the years running by and the title, a ride on a train and a bus, dusk, a building's
// record, what lies under the city, its past and what is to come, a tour, the breadth of sources, the globe of other cities, the end card.
// Shots that show the interface, a label or the year are taken at 960 by 540 so that their text is a third larger in the frame.
// Like film.mjs, real data is captured live first and the shots are then rendered frame by frame on a virtual clock.
//   node tools/dev/promo.mjs <ffmpeg> [url] [only-shot-regex] [globe-url]      with a globe address, a last shot of the globe of other cities is added
//   CUT=1 ... records nothing: it redraws the captions from the manifest of the last recording and cuts the film again
//   STILLS=1 ... writes two frames of each scenic shot instead, to judge the framing before a full render
// Shots land in release/media/raw2; the film is release/media/living-boston-2-1080p60.mp4 (and a 720p30 copy).
import { launch } from './browser.mjs'; import { spawn, execFileSync } from 'node:child_process'; import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const [ff = 'ffmpeg', url = 'http://localhost:8787/', only = '', globe = ''] = process.argv.slice(2), fps = 60, W = 1280, H = 720, RAW = 'release/media/raw2', STILLS = !!process.env.STILLS;
mkdirSync(RAW, { recursive: true });
const LEN = { intro: 7, ride: 4.5, bus: 3, dusk: 4, record: 7, under: 8.6, years: 12.5, tour: 7.6, many: 3.2, world: 4.5, end: 5.5 }, AT = {}; { let t = 0; for (const k of Object.keys(LEN)) { AT[k] = t; t += LEN[k]; } }
const run = (re) => !only || new RegExp(only).test(re);

const b = await launch(W, H), CUT = !!process.env.CUT; let man = [], names = null;
if (!CUT) {
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 }), p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGE', e.message));
await p.addInitScript(() => {
  localStorage.setItem('lb.met', 'true'); localStorage.setItem('lb.quality', '"high"'); localStorage.removeItem('lb.layers'); localStorage.removeItem('lb.future');
  const pn = performance.now.bind(performance), dn = Date.now.bind(Date), st = window.setTimeout.bind(window), ct = window.clearTimeout.bind(window);
  window.__v = null; performance.now = () => (window.__v ? window.__v.p : pn()); Date.now = () => (window.__v ? window.__v.d : dn()); window.__pn = pn; window.__dn = dn;
  // while __vt is set, timeouts run on the film's clock
  window.__tq = []; let id = 1e9;
  window.setTimeout = (f, ms = 0, ...a) => { if (!window.__vt || typeof f !== 'function') return st(f, ms, ...a); window.__tq.push({ id: ++id, at: window.__v.p + ms, f: () => f(...a) }); return id; };
  window.clearTimeout = (i) => { if (i > 1e9) window.__tq = window.__tq.filter((x) => x.id !== i); else ct(i); };
});
await p.goto(url, { waitUntil: 'commit' }); await p.waitForFunction(() => window.lb?.app && !document.querySelector('.boot'), null, { timeout: 90000 }); await p.waitForTimeout(STILLS ? 12000 : 25000);
console.log('capturing live data');
await p.evaluate(() => { const L = lb.live; window.__q = []; window.__skew = L.skew; const t0 = __pn(); L.__d = L.delta.bind(L); L.delta = (d) => __q.push([__pn() - t0, d]); lb.e.manual = true; lb.fleet.trails = true; lb.e.city.budget = 900e6; window.__v = { p: __pn(), d: __dn() }; window.__t0 = __v.p; lb.e.rig.drift = 0; lb.e.rig.follow = null; lb.live.state = () => {}; });
// after capture the page must never reconnect: a fresh snapshot would pull the clock to the wall time
await p.waitForTimeout(STILLS ? 3000 : 250000); await p.evaluate(() => { const L = lb.live; L.es?.close(); L.es = null; clearInterval(L.dog); L.start = () => {}; L.skew = __skew; });

// ---- casting the rides: one on a train, one on a bus. Which vehicles are about is luck if a shot must start at a fixed
// second, so the capture runs long and every window of it is searched. A vehicle's reports say little about what the film
// will show: the fleet draws each one running from where it is drawn to where it was last reported, over about one report
// gap, so a train reported 60 m on can still sit at its platform for most of a shot. The search therefore plays the fleet's
// own rule forward over the captured reports and asks for a vehicle that is drawn moving through every two seconds of its
// shot, above ground, alone on its track (two trains close together are drawn running into each other), in a place worth
// seeing. The film's clock is then run on to each chosen moment, whichever comes first.
// Places for a train: the Red Line on the Longfellow Bridge; a Green Line trolley on the street west of its tunnel mouth or
// on the viaduct by the Science Museum; the Blue Line along the shore past the airport. For a bus: never a bridge (its route gives a height
// there that does not agree with the deck as drawn, and the bus sinks into it) and never a corner (a bus is drawn turning
// at once, and the camera takes a second to follow); one of a few wide streets between low buildings if a bus is on one,
// else any street outside the towers of downtown and Back Bay.
const SPAN = 150;
const cast = await p.evaluate(({ a0, span, lr, lb2 }) => {
  const T = [...lb.fleet.tracks.values()], MLAT = 111132, MLON = 82260, hist = {}, END = a0 + span + lr + lb2 + 2, N = Math.ceil(END * 2) + 1;
  for (const [t, d] of __q) for (const x of d.patch ?? []) (hist[x.id] ??= []).push([t / 1000, x]);
  const sim = (t) => {
    const e = { lat: t.e.lat, lon: t.e.lon, t: t.e.t }, h = hist[t.e.id] ?? [], out = new Float32Array(N * 2); let A = { x: t.x, z: t.z }, B = { x: t.x1, z: t.z1 }, t0 = (t.t0 - __t0) / 1000, D = t.T / 1000, gap = t.gap, last = t.lastFix, i = 0;
    const R = (s) => { const k = Math.min(1, Math.max(0, (s - t0) / D)); return { x: A.x + (B.x - A.x) * k, z: A.z + (B.z - A.z) * k }; };
    for (let n = 0; n < N; n++) { const s = n / 2;
      while (i < h.length && h[i][0] <= s) { const [ts, x] = h[i++]; if (x.lat != null) e.lat = x.lat; if (x.lon != null) e.lon = x.lon; if (x.t != null) e.t = x.t; const nx = t.x1 + (e.lon - t.e.lon) * MLON, nz = t.z1 - (e.lat - t.e.lat) * MLAT; if (e.t === last && nx === B.x && nz === B.z) continue;
        gap = gap * 0.6 + Math.min(Math.max(800, e.t - last), 30000) * 0.4; last = e.t; A = R(ts); B = { x: nx, z: nz }; t0 = ts; D = Math.min(22, Math.max(3, (gap * 1.08) / 1000)); }
      const r = R(s); out[n * 2] = r.x; out[n * 2 + 1] = r.z; }
    return out;
  };
  const rails = T.filter((t) => ['subway', 'lightrail', 'commuter'].includes(t.kind) && t.path), buses = T.filter((t) => t.kind === 'bus' && t.path), P = new Map(); for (const t of [...rails, ...buses]) P.set(t, sim(t));
  const at = (t, s) => { const o = P.get(t), n = Math.round(s * 2); return { x: o[n * 2], z: o[n * 2 + 1] }; }, o = {};
  // how far it is drawn travelling over the window, and the least it covers in any two seconds of it
  const motion = (t, a, c) => { const q = P.get(t), d = []; for (let n = Math.round(a * 2); n < Math.round(c * 2); n++) d.push(Math.hypot(q[n * 2 + 2] - q[n * 2], q[n * 2 + 3] - q[n * 2 + 1])); let slow = Infinity; for (let k = 0; k + 4 <= d.length; k++) slow = Math.min(slow, d[k] + d[k + 1] + d[k + 2] + d[k + 3]); return [d.reduce((x, y) => x + y, 0), slow]; };
  const open = (t, a, c) => [a, (a + c) / 2, c].every((k) => { const v = at(t, k), [s, d] = t.path.project(v.x, v.z); return d < 60 && !t.path.at(s, o).u; });
  const alone = (t, set, a, c) => { let m = Infinity; for (const u of set) if (u !== t) for (const k of [a, (a + c) / 2, c]) { const v = at(t, k), w = at(u, k); m = Math.min(m, Math.hypot(v.x - w.x, v.z - w.z)); } return m; };
  const near = (v, x, z, r) => Math.hypot(v.x - x, v.z - z) < r, flat = (t, a, c) => { let h0 = null; for (let k = a - 0.5; k <= c + 0.5; k += 0.5) { const v = at(t, k), [s] = t.path.project(v.x, v.z); for (const e of [-35, 0, 35]) { if (t.path.at(s + e, o).y !== -1) return false; const h = Math.atan2(o.tx, o.tz); h0 ??= h; if (Math.abs(Math.sin(h - h0)) > 0.5) return false; } } return true; };
  const search = (set, len, need, least, apart, place, clear) => { let best = null, tried = 0;
    for (let a = a0; a <= a0 + span; a += 1) { const c = a + len; if (clear && a < clear[1] + 1 && c > clear[0] - 1) continue;
      for (const t of set) { const p = at(t, a), q = at(t, c), w = place(t, p, q, a, c); if (!w) continue; const [mv, slow] = motion(t, a, c); if (mv < need || slow < least || !open(t, a, c)) continue; tried++; const al = alone(t, set, a, c); if (al < apart) continue;
        const score = w[1] + Math.min(mv, 260) * 0.6 + Math.min(slow, 45) * 2; if (!best || score > best.score) best = { id: t.e.id, label: t.e.label ?? '', kind: t.kind, where: w[0], score: Math.round(score), drawnMoving: Math.round(mv), leastInTwoSeconds: Math.round(slow), nearestOther: Math.round(al), at: a }; } }
    return [best, tried]; };
  const [ride, tr] = search(rails, lr, 11.5 * lr, 11, 400, (t, p, q) => { const lab = t.e.label ?? '', west = lab === 'E' ? -2500 : -3700, lt = t.kind === 'lightrail';
    return /Red/.test(lab) && near(p, -1280, -690, 560) && near(q, -1280, -690, 560) ? ['Longfellow Bridge', 500] : lt && p.z < -1250 && q.z < -1250 && p.x > -1000 && p.x < -250 && q.x > -1000 && q.x < -250 ? ['viaduct', 320] : lt && p.x < west && q.x < west ? ['street', 300] : /Blue/.test(lab) && p.x > 2700 && q.x > 2700 ? ['shore', 280] : null; }, null);
  // Massachusetts Avenue from Central to Harvard Square and from Porter Square to Arlington, Blue Hill Avenue, West Broadway
  // in South Boston, the bus lanes of Columbus Avenue
  const ROADS = [[-3554, -1100, -4779, -1978], [-4820, -3667, -6186, -5068], [-1810, 4990, -2550, 7879], [288, 1422, 1275, 2211], [-3216, 3578, -3044, 4468]];
  const seg = (v, [ax, az, bx, bz]) => { const dx = bx - ax, dz = bz - az, k = Math.min(1, Math.max(0, ((v.x - ax) * dx + (v.z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(ax + dx * k - v.x, az + dz * k - v.z); };
  const towers = (v) => v.x > -2550 && v.x < 950 && v.z > -1350 && v.z < 1500;
  const [bus, tb] = search(buses, lb2, 7.5 * lb2, 7, 70, (t, p, q, a, c) => !flat(t, a, c) ? null : ROADS.some((r) => seg(p, r) < 60 && seg(q, r) < 60) ? ['avenue', 400] : !towers(p) && !towers(q) && near(p, 0, 0, 6000) && near(q, 0, 0, 6000) ? ['street', 200] : null, ride ? [ride.at, ride.at + lr] : null);
  return { ride, bus, candidates: [tr, tb], trains: rails.length, buses: buses.length, msgs: __q.length, to: lb.app.span?.to ?? new Date().getFullYear() };
}, { a0: AT.ride, span: SPAN, lr: LEN.ride, lb2: LEN.bus });
console.log(JSON.stringify(cast)); const RIDE = process.env.CAST_RIDE ?? cast.ride?.id, BUS = process.env.CAST_BUS ?? cast.bus?.id, NOW = cast.to, START = { ride: cast.ride?.at, bus: cast.bus?.at };

// ---- page-side helpers
await p.evaluate(() => {
  const S = (t) => t * t * (3 - 2 * t), C = (t) => Math.min(1, Math.max(0, t)), L = (a, b, t) => a + (b - a) * t, R = lb.e.rig, V3 = R.focus.constructor, ui = document.getElementById('ui');
  const mix = (a, b, k) => ({ x: L(a.x, b.x, k), z: L(a.z, b.z, k), dist: Math.exp(L(Math.log(a.dist), Math.log(b.dist), k)), az: a.az + (((((b.az - a.az) % 360) + 540) % 360) - 180) * k, tilt: L(a.tilt, b.tilt, k) });
  window.__frame = 0; window.__dt = 1 / 60; const sm = {};
  const pos = (id) => { const v = lb.fleet.pos(id); if (!v) return null; const s = (sm[id] ??= { x: v.x, z: v.z, f: -1 }); if (s.f !== __frame) { const k = s.f < __frame - 1 ? 1 : 1 - Math.exp(-__dt * 17); s.f = __frame; s.x += (v.x - s.x) * k; s.z += (v.z - s.z) * k; } return new V3(s.x, v.y, s.z); };
  const set = (q, y = null) => { R.follow = y == null ? null : () => new V3(q.x, y, q.z); R.snap(q); };
  window.__scene = (on) => { lb.labels.on = on; lb.world.group.visible = on; };
  window.__ui = (o) => { ui.style.opacity = o; };
  window.__cam = (a, b, t) => set(mix(a, b, S(t)));
  // riding: behind and above, turning with the vehicle, drifting a little round it over the shot
  let rs = null; window.__ride = (id, t, d0 = 215, d1 = 125, k0 = 31, k1 = 22) => { const v = pos(id), tr = lb.fleet.tracks.get(id); if (!v || !tr) return; if (!rs || rs.id !== id) rs = { id, az: tr.hd }; rs.az += ((((tr.hd - rs.az) % 360) + 540) % 360 - 180) * (1 - Math.exp(-__dt * 2.2)); set({ x: v.x, z: v.z, dist: L(d0, d1, S(t)), az: rs.az + L(-18, 12, t), tilt: L(k0, k1, t) }, v.y + 2); };
  window.__light = (h) => { lb.clock.lightOffset = h; };
  window.__step = (dt) => { __v.p += dt; __v.d += dt; __frame++; __dt = dt / 1000; if (window.__vt) { const due = __tq.filter((x) => x.at <= __v.p); __tq = __tq.filter((x) => x.at > __v.p); for (const x of due) x.f(); } const el = __v.p - __t0; while (__q.length && __q[0][0] <= el) lb.live.__d(__q.shift()[1], false); lb.e.frame(dt / 1000, __v.p); };
  window.__anim = (dt) => { for (const a of document.getAnimations()) { if (a.__t === undefined) { a.pause(); a.__t = 0; } a.__t += dt; const end = a.effect?.getComputedTiming().endTime ?? 0; try { if (a.__t >= end) a.finish(); else a.currentTime = a.__t; } catch { /* already gone */ } } };
  window.__grab = () => lb.e.canvas.toDataURL('image/jpeg', 0.95);
  // the year, large, in a corner the captions do not use
  const hud = document.createElement('div'); hud.style.cssText = 'position:fixed;right:44px;z-index:99998;pointer-events:none;color:#fffdf6;font:500 76px/1 var(--serif,Georgia,serif);letter-spacing:-.01em;text-shadow:0 2px 24px #000c,0 0 4px #000a;opacity:0;font-variant-numeric:tabular-nums;text-align:right'; document.body.append(hud);
  window.__hud = (text, size = 76, corner = 'br') => { hud.style.opacity = text ? 1 : 0; if (!text) return; if (hud.textContent !== text) hud.textContent = text; hud.style.fontSize = size + 'px'; hud.style.background = size < 60 ? '#0b0f14b8' : 'none'; hud.style.padding = size < 60 ? '7px 16px 9px' : '0'; hud.style.borderRadius = '10px'; hud.style.top = corner === 'tr' ? '30px' : 'auto'; hud.style.bottom = corner === 'tr' ? 'auto' : '32px'; };
  // the film counts its own sources, and the bar that credits an old map is put away where a title goes over the picture
  const st = document.createElement('style'); st.textContent = '.status{display:none!important}body.nochip #pastnote{display:none!important}'; document.head.append(st);
  window.__chip = (on) => document.body.classList.toggle('nochip', !on);
  // a push in on the page itself, so that a panel's text is large enough to read on a phone
  window.__zoom = (k, o = '100% 10%') => { const b = document.body.style; b.transformOrigin = o; b.transform = k > 1.001 ? `scale(${k})` : ''; };
  window.__layers = (re, on) => { lb.app.toggle('layers'); for (const l of document.querySelectorAll('.drawer label.ly')) { const i = l.querySelector('input'); if (new RegExp(re).test(l.textContent) && i.checked !== on) i.click(); } lb.app.close(); };
  window.__click = (x, y, z) => { const q = new V3(x, y, z).project(R.cam), c = lb.e.canvas, cx = ((q.x + 1) / 2) * innerWidth, cy = ((1 - q.y) / 2) * innerHeight; for (const t of ['pointerdown', 'pointerup', 'click']) c.dispatchEvent(new MouseEvent(t, { clientX: cx, clientY: cy, bubbles: true })); };
  window.__scroll = (k) => { const pn = document.querySelector('.panel'), w = document.querySelector('.panel .wiki'); if (pn && w) pn.scrollTop = S(C(k)) * Math.max(0, w.offsetTop - 12); };
  window.__feed = (on) => { const b = [...document.querySelectorAll('#ui button')].find((x) => x.textContent.startsWith('City activity')); if (b?.parentElement) b.parentElement.style.display = on ? '' : 'none'; };
  window.__quiet = () => { for (const a of document.querySelectorAll('audio')) { a.muted = true; a.pause(); } };
  window.__clean = () => { __scene(false); __zoom(1); __chip(true); ui.style.opacity = 0; window.__vt = false; lb.app.select(null); lb.app.close(); lb.fleet.xray = 0; R.follow = null; __hud(null); };
});

// ---- the shots. f places the camera and the light (t runs 0 to 1, tt is seconds); each runs every frame; acts run once at their second
const V = (x, z, dist, az, tilt) => JSON.stringify({ x, z, dist, az, tilt });
const UNDER = [['Shoreline before', 'The shoreline before the fill'], ['wood pilings', 'Lots standing on wood pilings'], ['Groundwater wells', '800 groundwater wells'], ['36 in of sea', 'A flood after 36 in of sea rise']];
// the year the slider shows at a second of a shot, and the second for a year: the opening runs from 1832, held while the film
// fades in, and the years shot from 1800
const Y0 = 1832, TI = 3.0, HOLD = 0.6, TY = 8, yearAt = (from, T, hold) => `Math.min(${NOW}-1,Math.round(${from}+(${NOW}-${from})*Math.max(0,tt-${hold})/${T}))`;
const slide = (from, T, size, corner, after, hold = 0) => `(()=>{const A=lb.app,y=${yearAt(from, T, hold)};if(tt<${T + hold}){if(window.__y!==y){window.__y=y;A.setYear(y,y%5===0)}__hud(String(y),${size},'${corner}')}else{${after}}})()`;
const shots = [
  // the years run by from the 1830s over Beacon Hill and the Common, then the title over the city as it is
  { n: 'intro', ui: true, span: [Y0, NOW], at: (y) => HOLD + (TI * (y - Y0)) / (NOW - Y0), pre: `__chip(false)`, f: `__light(14.0);__cam(${V(-300, -50, 1300, 70, 30)},${V(-400, -10, 1800, 86, 27)},t)`,
    each: slide(Y0, TI, 120, 'br', `if(window.__y!==-1){window.__y=-1;A.setYear(${NOW},true)}__hud(tt<${TI + HOLD + 0.5}?'Today':null,120,'br')`, HOLD), post: `lb.app.setYear(${NOW},true);__hud(null);__chip(true)` },
  RIDE && { n: 'ride', cap: 'Ride along with any live train', pre: `lb.fleet.selected='${RIDE}'`, f: `__light(12.6);__ride('${RIDE}',t)`, post: `lb.fleet.selected=null` },
  BUS && { n: 'bus', cap: 'or any bus', pre: `lb.fleet.selected='${BUS}'`, f: `__light(13.3);__ride('${BUS}',t,140,100,35,29)`, post: `lb.fleet.selected=null` },
  { n: 'dusk', cap: 'The real sun, weather and tide', f: `__light(L(16.05,18.4));__cam(${V(720, -480, 4800, 246, 21)},${V(650, -420, 3900, 270, 19)},t)` },
  // Trinity Church from over Copley Square, where nothing stands in front of it; the page is then pushed in on the panel
  { n: 'record', ui: true, cap: 'A record for every building', capW: 760, pre: `window.__vt=true;__feed(false)`, f: `__light(14.4);__cam(${V(-1243, 589, 325, 84, 37)},${V(-1243, 589, 290, 97, 36)},t)`,
    acts: [[0.7, `__click(-1243,30,589)`]], each: `__ui(Math.min(1,tt/0.5));__zoom(1+0.55*S(C((tt-2.0)/1.2)));__scroll((tt-3.6)/2.6)`, post: `window.__vt=false;__zoom(1);lb.app.select(null);__feed(true)` },
  // the layers come on one at a time, each with its name; they are fetched before the take so that each appears at once
  { n: 'under', ui: true, cap: 'Under the city', capIn: 0.15, pre: `__layers('${UNDER.map((u) => u[0]).join('|')}',true)`, wait: 6000, pre2: `__layers('${UNDER.map((u) => u[0]).join('|')}',false)`,
    f: `lb.world.group.visible=true;__light(14.2);__cam(${V(-700, 250, 3600, 14, 49)},${V(-790, 300, 3000, 26, 46)},t)`,
    acts: UNDER.map((u, i) => [0.3 + i * 2.05, `__layers('${u[0]}',true);window.__lab='${u[1]}'`]), each: `__hud(window.__lab??null,38,'br')`, post: `window.__lab=null;__hud(null);__layers('${UNDER.map((u) => u[0]).join('|')}',false);lb.world.group.visible=false` },
  // it begins close on the old town, which is all the early atlases cover, and draws back as the Back Bay is filled and mapped
  { n: 'years', ui: true, cap: 'Any year since 1800, on the maps of the time', capY: 150, span: [1800, NOW + 1], at: (y) => (y > NOW ? TY + 1.5 : (TY * (y - 1800)) / (NOW - 1800)),
    f: `__light(13.6);__cam(${V(-50, -100, 2300, 25, 45)},${V(-600, 120, 4000, 62, 40)},C((1800+(${NOW}-1800)*Math.min(1,tt/${TY})-1850)/60))`,
    each: slide(1800, TY, 76, 'tr', `if(tt<${TY + 1}){if(window.__y!==-1){window.__y=-1;A.setYear(${NOW},true)}__hud('Today',76,'tr')}else{if(window.__y!==-2){window.__y=-2;A.setYear(${NOW}+1,true)}__hud('To come',76,'tr')}`),
    post: `lb.app.setYear(${NOW},true);__hud(null);document.getElementById('pastnote')?.remove()` },
  // from the State House to Old North Church, 1.2 km: far enough for the flight between stops to be part of the shot
  { n: 'tour', ui: true, cap: 'Walking tours, narrated by park rangers', capY: 150, capW: 1120, wait: 6000, f: `__light(13.4)`,
    pre: `window.__vt=true;__feed(false);for(const i of [3,15]){const im=new Image();im.src='/city/tours/img/freedom-trail/'+i+'.jpg';(window.__keep??=[]).push(im)}`,
    warm: (k) => `__light(13.4);lb.e.rig.snap(${k === 0 ? V(-251, -262, 520, 0, 52) : k === 0.5 ? V(124, -735, 900, 0, 52) : V(499, -1209, 520, 0, 52)})`,
    acts: [[0.2, `lb.app.tour('freedom-trail',3)`], [2.7, `lb.app.tour('freedom-trail',15);lb.e.rig.flyTo({x:499,z:-1209,dist:520,tilt:52},3.1)`]], each: `__ui(Math.min(1,tt/0.4));__quiet()`, post: `lb.app.tour(null,0);window.__vt=false;lb.app.select(null);__feed(true)` },
  { n: 'many', cap: 'More than 180 open data sources', pre: `__scene(true)`, f: `__scene(true);__light(16.5);__cam(${V(250, -220, 3900, 308, 40)},${V(100, -150, 3100, 328, 37)},t)`, post: `__scene(false)` },
  { n: 'end', f: `__light(18.6);__cam(${V(600, -300, 6500, 322, 34)},${V(1500, 150, 36000, 342, 48)},t)` },
].filter(Boolean);

const settle = async (setup) => { for (const k of [0, 0.5, 1]) for (let i = 0; i < 60; i++) { await p.evaluate(setup(k)); const pend = await p.evaluate(() => { lb.e.frame(0.05, __v.p); return lb.e.city.pending + lb.e.city.stats().queue; }); await p.waitForTimeout(60); if (i > 14 && !pend) break; } };
const encoder = (file) => spawn(ff, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=1920:1080:flags=lanczos', '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', '-pix_fmt', 'yuv420p', file], { stdio: ['pipe', 'inherit', 'inherit'] });
const put = async (enc, buf) => { if (!enc.stdin.write(buf)) await new Promise((r) => enc.stdin.once('drain', r)); };
let wide = W; const takes = [...shots]; names = shots.map((s) => s.n); { const i = takes.findIndex((s) => s.n === 'ride'), j = takes.findIndex((s) => s.n === 'bus'); if (i >= 0 && j >= 0 && START.bus < START.ride) [takes[i], takes[j]] = [takes[j], takes[i]]; }
for (const s of takes) {
  const len = LEN[s.n], n = Math.round(len * fps), skip = !run(s.n), file = `${RAW}/${s.n}.mp4`, t0 = Date.now(); await p.evaluate(() => __clean());
  const js = (t, tt, extra = '') => `(()=>{const t=${t},tt=${tt};const L=(a,b)=>a+(b-a)*t,S=(x)=>x*x*(3-2*x),C=(x)=>Math.min(1,Math.max(0,x));${s.f};${extra}})()`, pass = async () => { await p.evaluate((ms) => { for (let i = 0; i < ms / 50; i++) __step(50); }, len * 1000); };
  // a ride begins at the moment its vehicle was found: the clock runs on to it, with or without the shot being rendered
  if (START[s.n] != null) console.log(s.n, 'clock', await p.evaluate((at) => { while ((__v.p - __t0) / 1000 < at - 0.025) __step(50); return ((__v.p - __t0) / 1000).toFixed(1); }, START[s.n]), 'for', START[s.n]);
  if (skip || (STILLS && s.ui)) { await pass(); continue; }
  { const [w, h] = s.ui ? [960, 540] : [W, H]; if (w !== wide) { wide = w; await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(500); await p.evaluate(() => { for (let i = 0; i < 4; i++) lb.e.frame(0.016, __v.p); }); } }
  if (s.pre) { await p.evaluate(s.pre); await p.waitForTimeout(s.wait ?? 300); } if (s.pre2) { await p.evaluate(s.pre2); await p.waitForTimeout(300); }
  await settle(s.warm ?? ((k) => js(k, k * len)));
  if (s.span) {
    // every map and every tile's years this shot will show, fetched before the take from where the camera will be, so nothing arrives late
    for (let y = s.span[0]; y <= s.span[1]; y += 5) { const tt = s.at(y); await p.evaluate(js(tt / len, tt)); await p.evaluate((y) => lb.app.setYear(y, true), y); await p.waitForTimeout(450); await p.evaluate(() => lb.e.frame(0.05, __v.p)); }
    await p.evaluate((y) => lb.app.setYear(y, true), s.span[1]); await p.waitForTimeout(4000); await p.evaluate((y) => { lb.app.setYear(y, true); window.__y = null; }, s.span[0]); await p.waitForTimeout(2500); await settle((k) => js(k, 0));
  }
  if (STILLS) { for (const k of [0, 1]) { await p.evaluate(js(k, k * len)); const u = await p.evaluate(() => { for (let i = 0; i < 8; i++) lb.e.frame(0.016, __v.p); return __grab(); }); writeFileSync(`${RAW}/still_${s.n}_${k}.jpg`, Buffer.from(u.slice(u.indexOf(',') + 1), 'base64')); } if (s.post) await p.evaluate(s.post); await pass(); console.log('stills', s.n); continue; }
  await p.evaluate(js(0, 0)); await p.evaluate(() => { for (let i = 0; i < 6; i++) lb.e.frame(0.016, __v.p); }); const enc = encoder(file), acts = (s.acts ?? []).map((a) => [...a]);
  for (let i = 0; i < n; i++) {
    const tt = i / fps, t = i / Math.max(1, n - 1);
    for (const a of acts) if (!a[2] && tt >= a[0]) { a[2] = true; await p.evaluate(a[1]); }
    if (s.ui) { await p.evaluate(js(t, tt, `${s.each ?? ''};__step(${1000 / fps});__anim(${1000 / fps})`)); await put(enc, await p.screenshot({ type: 'jpeg', quality: 95 })); }
    else { const u = await p.evaluate(js(t, tt, `${s.each ?? ''};__step(${1000 / fps});return __grab()`)); await put(enc, Buffer.from(u.slice(u.indexOf(',') + 1), 'base64')); }
    if (i % (fps * 4) === 0) console.log(' ', s.n, tt.toFixed(0) + 's');
  }
  enc.stdin.end(); await new Promise((r) => enc.on('close', r)); if (s.post) { await p.evaluate(s.post); await p.waitForTimeout(300); }
  man.push({ n: s.n, s: n / fps, cap: s.cap ?? null, capY: s.capY ?? null, capW: s.capW ?? null, capIn: s.capIn ?? null }); console.log(s.n, n, 'frames', ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
await ctx.close();

// ---- the globe: its own page, stepped on a virtual clock like the city. It opens on Boston and travels to another living city.
if (run('world') && !STILLS && globe) {
  const g = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 }), q = await g.newPage(), len = LEN.world, n = Math.round(len * fps);
  await q.addInitScript(() => { const pn = performance.now.bind(performance), dn = Date.now.bind(Date); let vt = null, d0 = 0; window.__rq = [];
    window.__virtual = () => { vt = pn(); d0 = dn() - vt; performance.now = () => vt; Date.now = () => d0 + vt; window.requestAnimationFrame = (f) => { __rq.push(f); return __rq.length; }; };
    window.__tick = (ms) => { vt += ms; const l = __rq; __rq = []; for (const f of l) f(vt); }; });
  await q.goto(globe + '#boston', { waitUntil: 'load' }); await q.waitForTimeout(9000);
  await q.evaluate(() => __virtual()); await q.waitForTimeout(400); for (let i = 0; i < 30; i++) await q.evaluate(() => __tick(16.67));
  const enc = encoder(`${RAW}/world.mp4`), next = process.env.GLOBE_NEXT ?? 'dublin';
  for (let i = 0; i < n; i++) { if (i === Math.round(1.2 * fps)) await q.evaluate((h) => { location.hash = '#' + h; }, next); await q.evaluate((ms) => __tick(ms), 1000 / fps); await put(enc, await q.screenshot({ type: 'jpeg', quality: 95 })); }
  enc.stdin.end(); await new Promise((r) => enc.on('close', r)); await g.close(); man.push({ n: 'world', s: n / fps, cap: null }); console.log('world', n, 'frames');
}
}
if (STILLS) { await b.close(); process.exit(0); }
const MAN = `${RAW}/manifest.json`, old = (only || CUT) && existsSync(MAN) ? JSON.parse(readFileSync(MAN, 'utf8')) : null, M = CUT ? old : (globe ? [...names.filter((n) => n !== 'end'), 'world', 'end'] : names).map((n) => man.find((m) => m.n === n) ?? old?.find((m) => m.n === n)).filter((m) => m && (m.n !== 'world' || globe)); if (!CUT) writeFileSync(MAN, JSON.stringify(M));

// ---- titles and captions, as clear pictures laid over the shots
{
  const font = (f) => 'data:font/woff2;base64,' + readFileSync(`node_modules/@fontsource/newsreader/files/newsreader-latin-${f}-normal.woff2`).toString('base64'), sans = 'data:font/woff2;base64,' + readFileSync('node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2').toString('base64');
  const css = `@font-face{font-family:N;src:url(${font('500')})}@font-face{font-family:I;src:url(${sans});font-weight:400 700}*{margin:0;box-sizing:border-box}body{width:1920px;height:1080px;color:#fffdf6;font-family:I;position:relative;overflow:hidden}h1{font:500 124px/1 N;letter-spacing:-.018em;text-shadow:0 2px 30px #000a,0 0 4px #0008}p{text-shadow:0 2px 12px #000c,0 0 3px #0009}`
    + `.c{position:absolute;left:60px;bottom:56px;max-width:1560px;font-size:56px;font-weight:600;line-height:1.16;padding:14px 30px 18px;border-radius:18px;background:#0b0f14b8}`
    + `.t{position:absolute;left:84px;bottom:84px}.t:before{content:'';position:absolute;inset:-110px -220px -110px -160px;background:radial-gradient(closest-side,#0b0f14b0,#0b0f1400);z-index:-1}.t p{font-size:48px;font-weight:500;margin-top:24px}`
    + `.e{position:absolute;inset:0;display:grid;place-content:center;text-align:center;background:radial-gradient(60% 55% at 50% 50%,#0b0f14c0,#0b0f1400)}.e .u{font-size:56px;font-weight:600;letter-spacing:.01em;margin-top:34px}.e .v{font-size:42px;font-weight:500;margin-top:18px;color:#fffdf6e0}`
    + `.w{position:absolute;left:50%;transform:translateX(-50%);bottom:52px;text-align:center;white-space:nowrap;padding:16px 40px 22px;border-radius:22px;background:#0b0f14cc}.w p{font-size:44px;font-weight:500}.w .u{font-size:66px;font-weight:600;margin-top:6px}`;
  const tp = await b.newPage({ viewport: { width: 1920, height: 1080 } }), esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  for (const s of M) {
    const html = s.n === 'intro' ? '<div class=t><h1>Living Boston</h1><p>New this week: records, history, tours</p></div>' : s.n === 'end' ? '<div class=e><h1>Living Boston</h1><p class=u>boston.pja.fyi</p><p class=v>More cities at world.pja.fyi</p></div>'
      : s.n === 'world' ? '<div class=w><p>Other cities are coming to life</p><p class=u>world.pja.fyi</p></div>' : `<p class=c style="${s.capY ? `bottom:${s.capY}px;` : ''}${s.capW ? `max-width:${s.capW}px` : ''}">${esc(s.cap ?? '')}</p>`;
    await tp.setContent(`<style>${css}</style>${html}`); await tp.evaluate(() => document.fonts.ready); await tp.waitForTimeout(150); await tp.screenshot({ path: `${RAW}/cap_${s.n}.png`, omitBackground: true });
  }
}
await b.close();

// ---- the cut: cross-fades between shots, captions fading in and out over each
{
  const X = 0.5, TAG = ['-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'], inp = [], f = [], n = M.length;
  for (const s of M) inp.push('-i', `${RAW}/${s.n}.mp4`);
  for (const s of M) inp.push('-loop', '1', '-framerate', '60', '-t', s.s.toFixed(3), '-i', `${RAW}/cap_${s.n}.png`);
  M.forEach((s, i) => { const d = s.s, a = s.capIn ?? (s.n === 'intro' ? 3.7 : s.n === 'end' ? 0.9 : s.n === 'world' ? 0.5 : 0.3), out = i === n - 1 || s.n === 'intro' ? '' : `,fade=out:st=${(d - 1.05).toFixed(2)}:d=0.45:alpha=1`;
    f.push(`[${n + i}:v]format=rgba,fade=in:st=${a.toFixed(2)}:d=0.5:alpha=1${out}[c${i}];[${i}:v]settb=AVTB,fps=${fps}[v${i}];[v${i}][c${i}]overlay=0:0:format=auto,setpts=PTS-STARTPTS,settb=AVTB,fps=${fps},format=yuv420p[s${i}]`); });
  let cur = 's0', T = M[0].s; for (let i = 1; i < n; i++) { f.push(`[${cur}][s${i}]xfade=transition=fade:duration=${X}:offset=${(T - X).toFixed(3)}[x${i}]`); cur = `x${i}`; T += M[i].s - X; }
  f.push(`[${cur}]fade=in:st=0:d=0.6,fade=out:st=${(T - 1.0).toFixed(2)}:d=1.0,scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p[out]`); console.log('length', T.toFixed(1), 's');
  const go = (...a) => execFileSync(ff, ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' });
  go(...inp, '-filter_complex', f.join(';'), '-map', '[out]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-maxrate', '20M', '-bufsize', '40M', ...TAG, '-profile:v', 'high', '-movflags', '+faststart', '-r', '60', 'release/media/living-boston-2-1080p60.mp4');
  go('-i', 'release/media/living-boston-2-1080p60.mp4', '-vf', 'scale=1280:720:flags=lanczos,fps=30', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', ...TAG, '-movflags', '+faststart', 'release/media/living-boston-2-720p30.mp4');
  console.log('written release/media/living-boston-2-1080p60.mp4 and -720p30.mp4');
}
