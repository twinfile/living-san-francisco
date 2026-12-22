// Records the film: real data captured live for ~95 s, then rendered frame by frame on a virtual clock.
// Scenic shots grab the canvas; the "demo" shot drives the real interface with a drawn cursor and is captured as page screenshots.
//   node tools/dev/film.mjs <ffmpeg> [fps=60] [url] [only-shot-regex] [dpr=2]
import { launch } from './browser.mjs'; import { spawn } from 'node:child_process'; import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const [ff = 'ffmpeg', FPS = '60', url = 'http://localhost:8787/', only = '', DPR = '2'] = process.argv.slice(2), fps = +FPS, W = 1280, H = 720;
const b = await launch(W, H);
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +DPR }), p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGE', e.message));
await p.addInitScript(() => {
  localStorage.setItem('lb.met', 'true'); localStorage.setItem('lb.quality', '"high"'); localStorage.removeItem('lb.layers');
  const pn = performance.now.bind(performance), dn = Date.now.bind(Date), st = window.setTimeout.bind(window), ct = window.clearTimeout.bind(window);
  window.__v = null; performance.now = () => (window.__v ? window.__v.p : pn()); Date.now = () => (window.__v ? window.__v.d : dn()); window.__pn = pn; window.__dn = dn;
  // while __vt is set, timeouts run on the film's clock, so a 2.8 s toast lasts 2.8 s of film
  window.__tq = []; let id = 1e9;
  window.setTimeout = (f, ms = 0, ...a) => { if (!window.__vt || typeof f !== 'function') return st(f, ms, ...a); window.__tq.push({ id: ++id, at: window.__v.p + ms, f: () => f(...a) }); return id; };
  window.clearTimeout = (i) => { if (i > 1e9) window.__tq = window.__tq.filter((x) => x.id !== i); else ct(i); };
});
await p.goto(url, { waitUntil: 'commit' }); await p.waitForFunction(() => window.lb?.app && !document.querySelector('.boot'), null, { timeout: 90000 }); await p.waitForTimeout(25000);
console.log('capturing live data');
await p.evaluate(() => { const L = lb.live; window.__q = []; window.__skew = L.skew; const t0 = __pn(); L.__d = L.delta.bind(L); L.delta = (d) => __q.push([__pn() - t0, d]); lb.e.manual = true; lb.fleet.trails = true; lb.e.city.budget = 900e6; window.__v = { p: __pn(), d: __dn() }; window.__t0 = __v.p; lb.e.rig.drift = 0; lb.e.rig.follow = null; lb.live.state = () => {}; });
// after capture the page must never reconnect: a fresh snapshot would wipe the weather and pull the clock to the wall time
await p.waitForTimeout(95000); await p.evaluate(() => { const L = lb.live; L.es?.close(); L.es = null; clearInterval(L.dog); L.start = () => {}; L.skew = __skew; });

// ------------------------------------------------------------------ casting: who is really moving, and when
// Shot lengths decide when each vehicle is on screen, so they are fixed here and the cast is checked against those times.
const LEN = { open: 7.5, ship: 6, snow: 5, night: 10, demo: 24.4, end: 7 }, AT = {}; { let t = 0; for (const k of Object.keys(LEN)) { AT[k] = t; t += LEN[k]; } }
const DEMO = { click1: 2.2, leave: 7.1, layers: 7.8, clear: 8.7, rail: 9.5, under: 10.9, under2: 15.5, air: 16.5, close: 17.3, wide: 15.8, click2: 18.9 };
const cast = await p.evaluate(({ AT, DEMO, pick }) => {
  const T = [...lb.fleet.tracks.values()], MLAT = 111320, MLON = 82260, D = (x, z, a, c) => Math.hypot(x - a, z - c);
  const hist = {}; for (const [t, d] of __q) for (const x of d.patch ?? []) if (x.lat !== undefined || x.lon !== undefined || x.alt !== undefined) (hist[x.id] ??= []).push([t / 1000, x]);
  const at = (t, s) => { const e = { lat: t.e.lat, lon: t.e.lon, alt: t.e.alt ?? 0, speed: t.e.speed ?? 0 }; for (const [ts, x] of hist[t.e.id] ?? []) { if (ts > s) break; for (const k of ['lat', 'lon', 'alt', 'speed']) if (x[k] != null) e[k] = x[k]; } return { ...e, x: t.x + (e.lon - t.e.lon) * MLON, z: t.z - (e.lat - t.e.lat) * MLAT }; };
  const n = (t, a, c) => (hist[t.e.id] ?? []).filter(([s]) => s >= a && s <= c).length, moved = (t, a, c) => { const p = at(t, a), q = at(t, c); return Math.hypot(q.x - p.x, q.z - p.z); };
  const out = (t, extra = {}) => t && { id: t.e.id, kind: t.kind, label: t.e.label, p: t.e.props, x: Math.round(t.x), z: Math.round(t.z), y: Math.round(t.y), u: t.u, v: t.e.speed ?? 0, ...extra };
  const best = (f, s) => T.filter(f).sort((a, c) => s(a) - s(c))[0], named = (re) => (t) => re.test(t.e.label ?? '');
  const d0 = AT.demo, r0 = d0 + DEMO.click1 - 2, r1 = d0 + DEMO.leave + 1;
  const rail = (pick.rail && T.find(named(new RegExp(pick.rail)))) || best((t) => (t.kind === 'lightrail' || t.kind === 'subway') && t.u === 0 && t.path && D(t.x, t.z, -2500, 500) < 7000 && n(t, r0 - 4, r1) >= 2 && moved(t, r0, r1) > 90, (t) => D(t.x, t.z, -1200, -1300) - moved(t, r0, r1) * 3);
  const a0 = d0 + DEMO.wide, a1 = d0 + DEMO.click2, a2 = AT.end;
  // a flight low and close to Logan if there is one, otherwise anything airborne nearby
  const fly = (maxAlt, maxD) => best((t) => { if (t.kind !== 'aircraft' || /^(Boeing|Airbus|Embraer|Cessna|Bombardier|De Havilland|Gulfstream|Pilatus|Beech|Piper|Cirrus)/.test(t.e.label ?? '') || n(t, a0 - 6, a2) < 3) return false; const s = at(t, a1), e = at(t, a2); return s.speed > 55 && s.speed < 140 && s.alt > 150 && s.alt < maxAlt && e.alt > 70 && D(s.x, s.z, 4600, -800) < maxD; }, (t) => { const s = at(t, a1); return D(s.x, s.z, 6500, 0); });
  const plane = (pick.plane && T.find(named(new RegExp(pick.plane)))) || fly(1400, 9000) || fly(2600, 14000);
  const ships = T.filter((t) => t.kind === 'vessel' && !/^(Pleasure craft|Sailing vessel|Vessel|Fishing vessel)$/.test(t.e.label ?? '') && t.x > -600 && t.x < 6500 && t.z > -5000 && t.z < 3500).sort((a, c) => (c.e.speed ?? 0) - (a.e.speed ?? 0));
  const ship = (pick.ship && T.find(named(new RegExp(pick.ship)))) || (ships[0] && (ships[0].e.speed ?? 0) > 0.8 ? ships[0] : best((t) => t.kind === 'ferry' && moved(t, AT.ship, AT.ship + 6) > 20, (t) => D(t.x, t.z, 2300, -500)) ?? ships.find((t) => /Cargo|Tanker/.test(t.e.props?.type ?? '')) ?? ships[0]);
  return { rail: out(rail, rail && { moved: Math.round(moved(rail, r0, r1)) }), plane: out(plane, plane && { then: at(plane, a1) }), ship: out(ship), ships: ships.slice(0, 8).map((t) => [t.e.label, t.e.props?.type, +(t.e.speed ?? 0).toFixed(1), Math.round(t.x), Math.round(t.z)]), msgs: __q.length };
}, { AT, DEMO, pick: { rail: process.env.CAST_RAIL, plane: process.env.CAST_PLANE, ship: process.env.CAST_SHIP } });
console.log(JSON.stringify(cast).slice(0, 2400));
if (!cast.rail || !cast.plane || !cast.ship) console.log('WARNING: cast incomplete; affected shots are skipped or fall back');
const shipCap = cast.ship && (cast.ship.kind === 'ferry' ? `${cast.ship.label}${cast.ship.p.to ? ' to ' + cast.ship.p.to : ''}` : `${/^(Vessel|Other)/.test(cast.ship.p.type ?? 'Vessel') ? '' : cast.ship.p.type + ' '}${cast.ship.label}, live AIS position`);

// small boats get a closer camera
const shipD = cast.ship ? Math.min(760, Math.max(400, (cast.ship.p.length ?? 60) * 13)) : 760;

// ------------------------------------------------------------------ page-side helpers
await p.evaluate(({ DEMO, cast }) => {
  const S = (t) => t * t * (3 - 2 * t), C = (t) => Math.min(1, Math.max(0, t)), L = (a, b, t) => a + (b - a) * t, R = lb.e.rig, V3 = R.focus.constructor, ui = document.getElementById('ui');
  const mix = (a, b, k) => ({ x: L(a.x, b.x, k), z: L(a.z, b.z, k), dist: Math.exp(L(Math.log(a.dist), Math.log(b.dist), k)), az: a.az + (((((b.az - a.az) % 360) + 540) % 360) - 180) * k, tilt: L(a.tilt, b.tilt, k) });
  window.__frame = 0; window.__dt = 1 / 60; const sm = {};
  /** vehicle position, lightly smoothed so the camera does not inherit snaps between fixes */
  const pos = (id) => { const v = lb.fleet.pos(id); if (!v) return null; const s = (sm[id] ??= { x: v.x, z: v.z, f: -1 }); if (s.f !== __frame) { const k = s.f < __frame - 1 ? 1 : 1 - Math.exp(-__dt * 17); s.f = __frame; s.x += (v.x - s.x) * k; s.z += (v.z - s.z) * k; } return new V3(s.x, v.y, s.z); };
  /** place the camera; y, when given, is the height the lens settles on */
  const set = (q, y = null) => { R.follow = y == null ? null : () => new V3(q.x, y, q.z); R.snap(q); };
  const toCity = (v) => Math.atan2(850 - v.x, -(-420 - v.z)) * 57.2958;
  const scene = (on) => { lb.labels.on = on; lb.world.group.visible = on; };
  window.__ui = (o) => { ui.style.opacity = o; };
  window.__cam = (a, b, t) => set(mix(a, b, S(t)));
  let af = null; window.__abs = (id, dist, az, tilt, t, up = 0) => { const v = pos(id); if (!v) return; if (af?.id !== id) af = { id, az: toCity(v) }; set({ x: v.x, z: v.z, dist: L(dist[0], dist[1], S(t)), az: af.az + L(az[0], az[1], t), tilt: L(tilt[0], tilt[1], t) }, v.y + up); };
  window.__light = (h) => { lb.clock.lightOffset = h; };
  window.__step = (dt) => { __v.p += dt; __v.d += dt; __frame++; __dt = dt / 1000; if (window.__vt) { const due = __tq.filter((x) => x.at <= __v.p); __tq = __tq.filter((x) => x.at > __v.p); for (const x of due) x.f(); } const el = __v.p - __t0; while (__q.length && __q[0][0] <= el) lb.live.__d(__q.shift()[1], false); lb.e.frame(dt / 1000, __v.p); };
  /** CSS transitions and animations, advanced on the film's clock instead of the wall clock */
  window.__anim = (dt) => { for (const a of document.getAnimations()) { if (a.__t === undefined) { a.pause(); a.__t = 0; } a.__t += dt; const end = a.effect?.getComputedTiming().endTime ?? 0; try { if (a.__t >= end) a.finish(); else a.currentTime = a.__t; } catch { /* already gone */ } } };
  window.__grab = () => lb.e.canvas.toDataURL('image/jpeg', 0.95);
  window.__clean = () => { scene(false); ui.style.opacity = 0; window.__vt = false; lb.app.select(null); lb.app.close(); lb.fleet.xray = 0; cur.style.opacity = 0; R.follow = null; };

  // the drawn cursor
  const cur = document.createElement('div'); cur.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;opacity:0;will-change:transform';
  cur.innerHTML = '<i style="position:absolute;left:-17px;top:-17px;width:30px;height:30px;border-radius:50%;border:2px solid #fff;opacity:0;box-shadow:0 0 0 1px #0006"></i><svg width="25" height="25" viewBox="0 0 24 24" style="position:absolute;left:-4px;top:-2px;filter:drop-shadow(0 1px 2px #0009)"><path d="M4 2v17.500l4.800-4.300 3.100 7 2.800-1.200-3.100-7 6.600-.500z" fill="#fff" stroke="#15181c" stroke-width="1.300" stroke-linejoin="round"/></svg>';
  document.body.append(cur); const ring = cur.firstChild;

  // ---------------------------------------------------------------- the demo: one take with the interface on
  const mid = (el, dx = 0) => { if (!el) return null; const r = el.getBoundingClientRect(); return [dx ? r.left + dx : r.left + r.width / 2, r.top + r.height / 2]; };
  const proj = (id, dy = 0) => { const v = pos(id); if (!v) return null; const q = v.project(R.cam); return [((q.x + 1) / 2) * innerWidth, ((1 - q.y) / 2) * innerHeight + dy]; };
  const row = (name) => [...document.querySelectorAll('.drawer label.ly')].find((l) => l.querySelector('span')?.firstChild?.textContent === name);
  const tap = (name) => row(name)?.querySelector('input')?.click(), drawer = () => document.querySelector('.drawer');
  const rail = cast.rail?.id, plane = cast.plane?.id, T = DEMO;
  // cursor moves: from a to b seconds, toward a point that may itself be moving; "hold" keeps tracking it until that time
  const moves = [
    { a: 0.9, b: T.click1 - 0.15, hold: T.click1 + 0.1, to: () => proj(rail) },
    { a: T.click1 + 0.6, b: T.click1 + 1.7, to: () => [760, 470] },
    { a: T.leave - 0.75, b: T.leave - 0.1, to: () => mid(document.querySelector('.panel .x')) },
    { a: T.leave + 0.12, b: T.layers - 0.1, to: () => mid(document.getElementById('b-layers')) },
    { a: T.layers + 0.2, b: T.clear - 0.1, to: () => mid(document.querySelector('.drawer .dh button')) },
    { a: T.clear + 0.2, b: T.rail - 0.1, to: () => mid(row('Subway & trolleys'), 14) },
    { a: T.rail + 0.3, b: T.under - 0.15, hold: T.under, to: () => mid(row('Underground'), 14) },
    { a: T.under + 0.5, b: T.under + 1.4, to: () => [905, 610] },
    { a: T.under2 - 0.7, b: T.under2 - 0.1, to: () => mid(row('Underground'), 14) },
    { a: T.under2 + 0.2, b: T.air - 0.1, hold: T.air, to: () => mid(row('Aircraft'), 14) },
    { a: T.air + 0.15, b: T.close - 0.1, to: () => mid(document.getElementById('b-layers')) },
    { a: T.close + 0.35, b: T.click2 - 0.2, hold: T.click2 + 0.1, to: () => proj(plane) },
    { a: T.click2 + 0.7, b: T.click2 + 1.8, to: () => [800, 520] },
  ];
  const acts = [
    [T.click1, () => rail && lb.app.select({ t: 'entity', id: rail })],
    [T.leave, () => document.querySelector('.panel .x')?.click()],
    [T.layers, () => document.getElementById('b-layers').click()],
    [T.clear, () => document.querySelector('.drawer .dh button')?.click()],
    [T.rail, () => tap('Subway & trolleys')],
    [T.under, () => tap('Underground')],
    [T.under2, () => tap('Underground')],
    [T.air, () => tap('Aircraft')],
    [T.close, () => document.getElementById('b-layers').click()],
    [T.click2, () => plane && lb.app.select({ t: 'entity', id: plane })],
  ];
  const scroll = [[T.rail + 0.25, T.under - 0.35, 0, 1], [T.under2 + 0.15, T.air - 0.3, 1, 0]];
  const P1 = { x: 660, z: -330, dist: 5200, az: 338, tilt: 44 }, P2 = { x: 500, z: -160, dist: 3300, az: 356, tilt: 38 };
  let st = null;
  window.__demo = (tt) => {
    if (!st) { const v = pos(rail) ?? new V3(0, 0, 0); st = { c: [930, 590], done: new Set(), clickT: -9, P0: { x: v.x + 240, z: v.z - 110, dist: 2300, az: 300, tilt: 31 }, fh: lb.fleet.tracks.get(rail)?.hd ?? 0 }; scene(true); window.__vt = true; lb.clock.lightOffset = null; lb.clock.preview = null; lb.clock.fire(); }
    // camera
    const tr = pos(rail), pl = pos(plane), P0 = { ...st.P0, az: st.P0.az + 1.2 * Math.min(tt, T.click1) };
    const F = () => { const u = C((tt - T.click1) / (T.leave - T.click1)); return { x: tr.x, z: tr.z, dist: L(420, 300, S(u)), az: st.fh + L(152, 118, u), tilt: L(25, 21, u) }; };
    const Wd = () => ({ x: pl.x, z: pl.z, dist: 3400, az: st.faz, tilt: 13 }), Tt = () => { const u = C((tt - T.click2) / 5.5); return { x: pl.x, z: pl.z, dist: L(640, 430, S(u)), az: st.faz + L(15, -9, u), tilt: L(9, 11, u) }; };
    if (tt < T.click1 || !tr) set(P0);
    else if (tt < T.leave) { const k = S(C((tt - T.click1) / 2.3)); st.last = mix(P0, F(), k); set(st.last, tr.y); }
    else if (tt < T.wide || !pl) { const a = mix(st.last ?? P0, P1, S(C((tt - T.leave) / 2.6))), k = S(C((tt - T.rail) / (T.wide - T.rail))); st.mid = k > 0 ? mix(a, P2, k) : a; set(st.mid); }
    else { st.faz ??= toCity(pl); const k = S(C((tt - T.wide) / (T.click2 - T.wide - 0.3))), k2 = S(C((tt - T.click2) / 2.1)); set(mix(mix(st.mid, Wd(), k), Tt(), k2), L(0, pl.y, k) + 4 * k2); }
    // interface
    ui.style.opacity = S(C((tt - 0.25) / 0.9));
    for (const [t, f] of acts) if (tt >= t && !st.done.has(t)) { st.done.add(t); st.clickT = tt; f(); }
    for (const [a, b, from, to] of scroll) if (tt >= a && tt <= b + 0.05) { const d = drawer(); if (d) d.scrollTop = L(from, to, S(C((tt - a) / (b - a)))) * (d.scrollHeight - d.clientHeight); }
    // cursor
    for (const m of moves) { if (tt < m.a) break; if (tt > Math.max(m.b, m.hold ?? 0)) { if (!m.from) m.from = st.c; continue; } m.from ??= st.c; const to = m.to(); if (!to) continue; m.last = to; const k = S(C((tt - m.a) / (m.b - m.a))); st.c = [L(m.from[0], to[0], k), L(m.from[1], to[1], k)]; }
    const ck = (tt - st.clickT) / 0.45; cur.style.opacity = S(C((tt - 0.5) / 0.4)); cur.style.transform = `translate(${st.c[0].toFixed(1)}px,${st.c[1].toFixed(1)}px) scale(${ck >= 0 && ck < 0.25 ? 0.9 : 1})`; ring.style.opacity = ck >= 0 && ck < 1 ? (1 - ck) * 0.9 : 0; ring.style.transform = `scale(${0.35 + C(ck) * 1.1})`;
    return st.c;
  };
  window.__report = () => ({ rail: rail && { u: lb.fleet.tracks.get(rail)?.u, status: lb.fleet.tracks.get(rail)?.e.props.status }, plane: plane && { y: lb.fleet.tracks.get(plane)?.y } });
}, { DEMO, cast });

// ------------------------------------------------------------------ the shots
const V = (x, z, dist, az, tilt) => JSON.stringify({ x, z, dist, az, tilt });
const shots = [
  { n: 'open', cap: null, f: `__light(L(14.7,15.45));__cam(${V(150, -300, 6000, 34, 27)},${V(350, -420, 3900, 66, 21)},t)` },
  cast.ship && { n: 'ship', cap: shipCap, f: `__light(13.4);__abs('${cast.ship.id}',[${shipD},${Math.round(shipD * 0.72)}],[${cast.ship.v > 0.8 ? '14,-12' : '26,-22'}],[8.6,7.4],t,${cast.ship.kind === 'ferry' ? 34 : 30})` },
  { n: 'snow', cap: 'Snow on Beacon Hill (weather preview)', warm: `lb.clock.preview='snow';__light(11.2)`, f: `lb.clock.preview='snow';__light(11.2);__cam(${V(-420, -260, 2300, 20, 34)},${V(-300, -330, 1500, 44, 28)},t)`, after: `lb.clock.preview=null` },
  { n: 'night', cap: 'Dusk over the harbor (light preview)', f: `__light(L(15.2,19.2));__cam(${V(750, -500, 5200, 236, 21)},${V(650, -420, 3900, 270, 19)},t)` },
  cast.rail && cast.plane && { n: 'demo', cap: null, ui: true },
  { n: 'end', cap: null, f: `__light(18.6);__cam(${V(600, -300, 6500, 322, 34)},${V(1800, 300, 52000, 346, 50)},t)` },
].filter(Boolean);
mkdirSync('release/media/raw', { recursive: true }); const man = [];
// the default layer switches, to put back after the demo
const layers0 = await p.evaluate(() => { lb.app.toggle('layers'); const s = Object.fromEntries([...document.querySelectorAll('.drawer label.ly')].map((l) => [l.querySelector('span').firstChild.textContent, l.querySelector('input').checked])); lb.app.close(); return s; });
const settle = async (setup) => { for (const k of [0, 0.5, 1]) for (let i = 0; i < 60; i++) { await p.evaluate(setup(k)); const pend = await p.evaluate(() => { lb.e.frame(0.05, __v.p); return lb.e.city.pending + lb.e.city.stats().queue; }); await p.waitForTimeout(60); if (i > 14 && !pend) break; } };
const encoder = (file) => spawn(ff, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=1920:1080:flags=lanczos', '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', '-pix_fmt', 'yuv420p', file], { stdio: ['pipe', 'inherit', 'inherit'] });
const put = async (enc, buf) => { if (!enc.stdin.write(buf)) await new Promise((r) => enc.stdin.once('drain', r)); };
for (const s of shots) {
  const len = LEN[s.n], n = Math.round(len * fps), skip = only && !new RegExp(only).test(s.n), file = `release/media/raw/${s.n}.mp4`, t0 = Date.now(); await p.evaluate(() => __clean());
  if (s.ui) {
    // loading the three places the take visits, so nothing pops in mid-shot
    const v = cast.rail, a = cast.plane.then; await settle((k) => `(()=>{lb.clock.lightOffset=null;lb.e.rig.snap(${k === 0 ? V(v.x + 240, v.z - 110, 2300, 300, 31) : k === 0.5 ? V(660, -330, 5200, 338, 44) : V(Math.round(a.x), Math.round(a.z), 4300, 250, 19)})})()`);
    if (skip) { await p.evaluate((ms) => { for (let i = 0; i < ms / 50; i++) __step(50); }, len * 1000); continue; }
    await p.evaluate(`lb.e.rig.snap(${V(v.x + 240, v.z - 110, 2300, 300, 31)});for(let i=0;i<6;i++)lb.e.frame(0.016,__v.p)`); const enc = encoder(file);
    for (let i = 0; i < n; i++) { const c = await p.evaluate(`(()=>{const c=__demo(${(i / fps).toFixed(4)});__step(${1000 / fps});__anim(${1000 / fps});return c})()`); await p.mouse.move(c[0], c[1]); await put(enc, await p.screenshot({ type: 'jpeg', quality: 95 })); if (i % (fps * 4) === 0) console.log('  demo', (i / fps).toFixed(0) + 's', JSON.stringify(await p.evaluate(() => __report()))); }
    enc.stdin.end(); await new Promise((r) => enc.on('close', r));
    // put the layer switches back as they were
    await p.evaluate((s0) => { window.__vt = false; lb.app.select(null); lb.app.close(); lb.app.toggle('layers'); for (const l of document.querySelectorAll('.drawer label.ly')) { const i = l.querySelector('input'), k = l.querySelector('span').firstChild.textContent; if (k in s0 && i.checked !== s0[k]) i.click(); } lb.app.close(); lb.fleet.xray = 0; }, layers0);
  } else {
    const setup = (k) => `(()=>{const t=${k};const L=(a,b)=>a+(b-a)*t;${s.f}})()`; if (s.warm) await p.evaluate(s.warm); else await p.evaluate(`lb.clock.preview=null`);
    await settle(setup); if (s.n === 'snow') for (let i = 0; i < 80; i++) await p.evaluate(() => lb.e.frame(0.1, __v.p));
    if (skip) { await p.evaluate((ms) => { for (let i = 0; i < ms / 50; i++) __step(50); }, len * 1000); if (s.after) await p.evaluate(s.after); continue; }
    await p.evaluate(setup(0)); await p.evaluate(() => { for (let i = 0; i < 6; i++) lb.e.frame(0.016, __v.p); }); const enc = encoder(file);
    for (let i = 0; i < n; i++) { const u = await p.evaluate(`(()=>{const t=${i / Math.max(1, n - 1)};const L=(a,b)=>a+(b-a)*t;${s.f};__step(${1000 / fps});return __grab()})()`); await put(enc, Buffer.from(u.slice(u.indexOf(',') + 1), 'base64')); }
    enc.stdin.end(); await new Promise((r) => enc.on('close', r)); if (s.after) await p.evaluate(s.after);
  }
  man.push({ n: s.n, s: n / fps, cap: s.cap }); console.log(s.n, n, 'frames', ((Date.now() - t0) / 1000).toFixed(0) + 's', s.cap ?? '');
}
// a partial run replaces only the shots it rendered
const MAN = 'release/media/raw/manifest.json', old = only && existsSync(MAN) ? JSON.parse(readFileSync(MAN, 'utf8')) : null;
writeFileSync(MAN, JSON.stringify(old ? old.map((o) => man.find((m) => m.n === o.n) ?? o) : man)); await b.close();
