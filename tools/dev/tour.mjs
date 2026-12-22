import { launch } from './browser.mjs';
const url = process.argv[2] ?? 'http://localhost:5173/', only = process.argv[3];
const b = await launch(1600, 900);
const p = await b.newPage({ viewport: { width: 1600, height: 900 } }), errs = new Set(); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && errs.add(m.text().slice(0, 400))); p.on('response', (r) => r.status() >= 400 && errs.add(r.status() + ' ' + r.url().slice(0, 160))); p.on('pageerror', (e) => errs.add('PAGE ' + e.stack.slice(0, 400)));
await p.goto(url, { waitUntil: 'commit' }); await p.waitForFunction(() => window.lb?.app && !document.querySelector('.boot'), null, { timeout: 60000 }); await p.waitForTimeout(5000);
const pose = (s) => p.evaluate((s) => { const [x, z, dist, az, tilt] = s.split(',').map(Number); lb.e.rig.follow = null; lb.e.rig.snap({ x, z, dist, az, tilt }); }, s), settle = async (ms = 2500) => { await p.waitForTimeout(1200); await p.waitForFunction(() => lb.e.city.pending === 0, null, { timeout: 25000 }).catch(() => {}); await p.waitForTimeout(ms); };
const steps = {
  night: async () => { await pose('900,-300,5200,318,40'); await p.evaluate(() => lb.clock.setLight(19)); },
  nightlow: async () => { await pose('-1500,500,3000,70,34'); },
  train: async () => { await p.evaluate(() => { lb.clock.setLight(14); const t = [...lb.fleet.tracks.values()].find((t) => t.kind === 'lightrail' && t.u !== 1 && t.path && Math.hypot(t.x, t.z) < 8000); lb.e.rig.snap({ x: t.x, z: t.z, dist: 420, az: t.hd + 40, tilt: 30 }); lb.app.select({ t: 'entity', id: t.e.id }); lb.app.follow(); }); },
  plane: async () => { await p.evaluate(() => { const t = [...lb.fleet.tracks.values()].filter((t) => t.kind === 'aircraft').sort((a, b) => Math.hypot(a.x - 4600, a.z + 800) - Math.hypot(b.x - 4600, b.z + 800)).find((t) => t.y > 20) ?? [...lb.fleet.tracks.values()].find((t) => t.kind === 'aircraft'); lb.e.rig.snap({ x: t.x, z: t.z, dist: 900, az: t.hd + 35, tilt: 24 }); lb.app.select({ t: 'entity', id: t.e.id }); lb.app.follow(); }); },
  bus: async () => { await p.evaluate(() => { const t = [...lb.fleet.tracks.values()].find((t) => t.kind === 'bus' && Math.hypot(t.x, t.z) < 3500); lb.e.rig.snap({ x: t.x, z: t.z, dist: 380, az: t.hd + 40, tilt: 32 }); lb.app.select({ t: 'entity', id: t.e.id }); lb.app.follow(); }); },
  ferry: async () => { await p.evaluate(() => { const t = [...lb.fleet.tracks.values()].find((t) => t.kind === 'ferry'); if (!t) return; lb.e.rig.snap({ x: t.x, z: t.z, dist: 520, az: t.hd + 140, tilt: 24 }); lb.app.select({ t: 'entity', id: t.e.id }); lb.app.follow(); }); },
  logan: async () => { await p.evaluate(() => lb.app.select(null)); await pose('4300,-900,4200,300,32'); },
  obs: async () => { await p.evaluate(() => { const o = [...lb.live.obs.values()].sort((a, b) => b.evidence.length - a.evidence.length)[0]; lb.app.select({ t: 'obs', id: o.id }, true); }); },
  station: async () => { await p.evaluate(() => { const e = [...lb.live.entities.values()].find((e) => e.kind === 'station' && e.label === 'South Station'); lb.app.select({ t: 'entity', id: e.id }, true); }); },
  layers: async () => { await p.evaluate(() => { lb.app.select(null); lb.app.toggle('layers'); }); },
  sources: async () => { await p.evaluate(() => lb.app.toggle('sources')); },
  search: async () => { await p.evaluate(() => lb.app.toggle('search')); await p.keyboard.type('fenway'); },
  places: async () => { await p.evaluate(() => { lb.app.toggle('places'); lb.app.explore('Back Bay'); }); },
  under: async () => { await p.evaluate(() => { lb.app.explore(null); lb.app.close(); lb.app.underground(true); }); await pose('0,0,7000,330,42'); },
  snow: async () => { await p.evaluate(() => { lb.app.underground(false); lb.clock.setLight(11); lb.clock.preview = 'snow'; lb.clock.fire(); }); await pose('-350,-330,1900,340,38'); },
  autumn: async () => { await p.evaluate(() => { lb.clock.preview = 'autumn'; lb.clock.setLight(10); lb.clock.fire(); }); await pose('-900,-60,1500,60,34'); },
  rain: async () => { await p.evaluate(() => { lb.clock.preview = 'rain'; lb.clock.setLight(18); lb.clock.fire(); }); await pose('600,200,2000,320,34'); },
  wide: async () => { await p.evaluate(() => { lb.clock.preview = null; lb.clock.setLight(13); }); await pose('1500,0,82000,0,58'); },
  play: async () => { await p.evaluate(async () => { lb.clock.setLight(null); await lb.clock.seek(lb.clock.range.from + 60000); lb.clock.speed = 10; }); await pose('1200,600,9000,330,42'); },
  ambient: async () => { await p.evaluate(() => { lb.clock.goLive(); lb.app.setAmbient(true); }); await p.waitForTimeout(8000); },
  mobile: async () => { await p.evaluate(() => lb.app.setAmbient(false)); await p.setViewportSize({ width: 400, height: 840 }); await pose('900,-300,6200,318,42'); },
};
for (const [k, f] of Object.entries(steps)) { if (only && !new RegExp(only).test(k)) continue; try { await f(); await settle(); await p.screenshot({ path: `shots/t_${k}.png` }); console.log(k, await p.evaluate(() => [Math.round(lb.e.fps), lb.fleet.tracks.size, lb.fleet.visible.length, lb.world.shown.length].join(' '))); } catch (e) { console.log(k, 'FAIL', String(e).slice(0, 300)); } }
console.log([...errs].slice(0, 15).join('\n')); await b.close();
