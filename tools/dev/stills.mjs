// High-resolution stills and social images:  node tools/dev/stills.mjs [url]
import { launch } from './browser.mjs'; import { mkdirSync, writeFileSync } from 'node:fs';
const url = process.argv[2] ?? 'http://localhost:8787/', O = 'release/media/screenshots'; mkdirSync(O, { recursive: true });
const b = await launch(1920, 1080), ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1.75 }), p = await ctx.newPage(); await p.addInitScript(() => { localStorage.setItem('lb.met', 'true'); });
await p.goto(url, { waitUntil: 'commit' }); await p.waitForFunction(() => window.lb?.app && !document.querySelector('.boot'), null, { timeout: 90000 }); await p.evaluate(() => { lb.e.pxBudget = 1e9; lb.e.setQuality('high'); lb.e.auto = false; lb.e.post.dof = 0.7; }); await p.waitForTimeout(9000);
const only = process.argv[3];
const shot = async (n, { pose, light = null, preview = null, ui = false, glyphs = false, labels = false, js = '', follow = null, xray = 0, wait = 3000 }) => {
  if (only && !new RegExp(only).test(n)) return;
  if (follow) await p.waitForFunction((f) => [...lb.fleet.tracks.values()].some((0, eval)('(t)=>' + f)), follow.f, { timeout: 240000, polling: 400 }).catch(() => console.log(n, 'no subject'));
  await p.evaluate(({ pose, light, preview, ui, glyphs, labels, js, follow, xray }) => { const L = lb, r = L.e.rig; r.follow = null; r.drift = 0; L.app.select(null); L.app.close(); L.clock.preview = preview; L.clock.setLight(light); L.clock.fire(); L.fleet.xray = xray; document.getElementById('ui').style.opacity = ui ? 1 : 0; L.labels.on = labels; L.world.group.visible = glyphs; if (pose) r.snap(pose); if (js) (0, eval)(js); if (follow) { const t = [...L.fleet.tracks.values()].filter((t) => (0, eval)('(t)=>' + follow.f)(t)).sort((a, b) => (0, eval)('(t)=>' + (follow.s ?? '0'))(a) - (0, eval)('(t)=>' + (follow.s ?? '0'))(b))[0]; if (t) { const v = L.fleet.pos(t.e.id), az = follow.to ? (Math.atan2(follow.to[0] - v.x, v.z - follow.to[1]) * 180) / Math.PI : t.hd + (follow.az ?? 40); r.snap({ x: v.x, z: v.z, dist: follow.dist, az: az + (follow.daz ?? 0), tilt: follow.tilt }); r.startFollow(() => L.fleet.pos(t.e.id)); r.followBlend = 1; r.focusY = v.y; if (ui) L.app.select({ t: 'entity', id: t.e.id }); window.__last = t.e.label; } } }, { pose, light, preview, ui, glyphs, labels, js, follow, xray });
  await p.waitForTimeout(1500); await p.waitForFunction(() => lb.e.city.pending === 0 && lb.e.city.stats().queue === 0, null, { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(wait);
  if (ui || labels) { const f = `${O}/${n}.png`; await p.screenshot({ path: f, timeout: 60000 }); } else { const u = await p.evaluate(() => { lb.e.frame(0.001, performance.now()); return lb.e.canvas.toDataURL('image/png'); }); writeFileSync(`${O}/${n}.png`, Buffer.from(u.split(',')[1], 'base64')); } console.log(n);
};
await shot('01-skyline-golden-hour', { pose: { x: 260, z: -400, dist: 4300, az: 58, tilt: 23 }, light: 15.2 });
await shot('02-night-downtown', { pose: { x: 750, z: -450, dist: 4300, az: 262, tilt: 20 }, light: 18.6 });
await shot('03-back-bay-night', { pose: { x: -1500, z: 500, dist: 3000, az: 70, tilt: 30 }, light: 19 });
await shot('04-underground', { pose: { x: 250, z: -220, dist: 4200, az: 348, tilt: 42 }, light: 13.2, xray: 1 });
await shot('05-zakim', { pose: { x: -150, z: -1420, dist: 1250, az: 165, tilt: 21 }, light: 15 });
await shot('06-snow-beacon-hill', { pose: { x: -350, z: -300, dist: 1700, az: 35, tilt: 29 }, light: 11.2, preview: 'snow', wait: 9000 });
await shot('07-autumn-common', { pose: { x: -650, z: -60, dist: 1500, az: 62, tilt: 27 }, light: 15, preview: 'autumn' });
// 08 and 09 are frames from the film, where the vehicle was filmed in motion
await shot('10-greater-boston-night', { pose: { x: 1500, z: 0, dist: 60000, az: 350, tilt: 55 }, light: 18.6 });
await shot('11-fenway', { pose: { x: -3020, z: 990, dist: 1450, az: 40, tilt: 33 }, light: 15 });
await shot('12-app-live', { pose: { x: 260, z: -400, dist: 4300, az: 58, tilt: 24 }, light: null, ui: true, glyphs: true, labels: true });
await shot('13-app-station', { pose: { x: 560, z: 420, dist: 1900, az: 350, tilt: 36 }, ui: true, glyphs: true, labels: true, light: null, js: "lb.app.select({t:'entity',id:'mbta-stations:place-sstat'})", wait: 5000 });
await b.close();
