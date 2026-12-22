// node tools/dev/shot.mjs out.png "x,z,dist,az,tilt" [js to run] [w] [h] [url]
import { launch } from './browser.mjs';
const [out, pose, js = '', w = '1600', h = '900', url = 'http://localhost:5173/'] = process.argv.slice(2);
const b = await launch(+w, +h);
const p = await b.newPage({ viewport: { width: +w, height: +h } }); const errs = [];
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text().slice(0, 1500)); }); p.on('pageerror', (e) => errs.push('PAGE ' + e.message));
await p.goto(url, { waitUntil: 'commit' }); await p.waitForFunction(() => window.lb?.e?.city?.meta && window.lb.e.city.frame > 3, null, { timeout: 60000 }).catch(() => errs.push('no start')); await p.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 40000 }).catch(() => errs.push('boot stuck'));
for (const [k, q] of pose.split('|').entries()) {
  const [x, z, dist, az, tilt] = q.split(',').map(Number);
  await p.evaluate(([x, z, dist, az, tilt]) => (window.lb.e.rig.follow = null, 0) || window.lb.e.rig.snap({ x, z, dist, az, tilt }), [x, z, dist, az, tilt]);
  if (js) await p.evaluate(js);
  await p.waitForTimeout(1500); await p.waitForFunction(() => window.lb.e.city.pending === 0 && window.lb.e.city.stats().queue === 0, null, { timeout: 60000 }).catch(() => errs.push('tiles pending')); await p.waitForTimeout(2500);
  const s = await p.evaluate(() => { const e = window.lb.e; return { fps: Math.round(e.fps), ...e.city.stats(), calls: e.r.info.render.calls, tris: e.r.info.render.triangles, scale: e.scale }; });
  const f = pose.includes('|') ? out.replace('.png', `_${k}.png`) : out; await p.screenshot({ path: f, timeout: 60000 }); console.log(f, JSON.stringify(s));
}
console.log([...new Set(errs)].slice(0, 12).join('\n')); await b.close();
