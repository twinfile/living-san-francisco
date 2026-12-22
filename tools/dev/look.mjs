// Review harness: node tools/dev/look.mjs <name> '<json>'   (json: {poses:[[x,z,dist,az,tilt],..], light, preview, js, w, h, dpr, ui, q, url, perf})
import { launch } from './browser.mjs'; import { mkdirSync, writeFileSync } from 'node:fs';
const name = process.argv[2], o = JSON.parse(process.argv[3] ?? '{}'), w = o.w ?? 1600, h = o.h ?? 900, url = o.url ?? 'http://localhost:5173/';
mkdirSync('shots', { recursive: true });
const b = await launch(w, h, o.perf ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []), ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: o.dpr ?? 1 }), p = await ctx.newPage(), errs = new Set();
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && errs.add(m.text().slice(0, 300))); p.on('pageerror', (e) => errs.add('PAGE ' + e.message.slice(0, 300)));
await p.addInitScript((q) => { localStorage.setItem('lb.met', 'true'); if (q) localStorage.setItem('lb.quality', JSON.stringify(q)); }, o.q ?? null);
await p.goto(url, { waitUntil: 'commit' }); await p.waitForFunction(() => window.lb?.app && !document.querySelector('.boot'), null, { timeout: 90000 }); await p.waitForTimeout(4000);
let i = 0; for (const pose of o.poses ?? [[260, -400, 4300, 58, 24]]) {
  await p.evaluate(({ pose, o }) => { const [x, z, dist, az, tilt] = pose; lb.e.rig.follow = null; lb.e.rig.snap({ x, z, dist, az, tilt }); if (o.light !== undefined) lb.clock.setLight(o.light); if (o.preview !== undefined) { lb.clock.preview = o.preview; lb.clock.fire(); } if (o.ui === false) { document.getElementById('ui').style.opacity = 0; lb.labels.on = false; lb.world.group.visible = false; } if (o.js) (0, eval)(o.js); }, { pose, o });
  await p.waitForTimeout(1500); await p.waitForFunction(() => lb.e.city.pending === 0 && lb.e.city.stats().queue === 0, null, { timeout: 60000 }).catch(() => errs.add('tiles pending')); await p.waitForTimeout(o.wait ?? 3000);
  const s = await p.evaluate(() => { const e = lb.e; return { fps: Math.round(e.fps), ms: +e.frameMs.toFixed(1), tier: e.tier, scale: e.scale, ...e.city.stats(), calls: e.r.info.render.calls, tris: +(e.r.info.render.triangles / 1e6).toFixed(2), buf: [e.r.domElement.width, e.r.domElement.height] }; });
  const f = `shots/${name}${(o.poses?.length ?? 1) > 1 ? '_' + i : ''}.png`; await p.screenshot({ path: f, timeout: 60000 }); console.log(f, JSON.stringify(s)); i++;
}
if (errs.size) console.log([...errs].slice(0, 8).join('\n')); await b.close();
