// Where the frame time goes: node tools/dev/perf.mjs "x,z,dist,az,tilt" [light] [w] [h] [dpr]
import { launch } from './browser.mjs';
const [pose = '260,-400,4300,58,24', light = '13.2', w = '1533', h = '827', dpr = '2', url = 'http://localhost:5173/'] = process.argv.slice(2);
const b = await launch(+w, +h, ['--disable-frame-rate-limit', '--disable-gpu-vsync']), ctx = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr }), p = await ctx.newPage();
await p.addInitScript(() => { localStorage.setItem('lb.met', 'true'); localStorage.setItem('lb.quality', '"high"'); });
await p.goto(url, { waitUntil: 'commit' }); await p.waitForFunction(() => window.lb?.app && !document.querySelector('.boot'), null, { timeout: 90000 });
await p.evaluate(([pose, light]) => { const [x, z, dist, az, tilt] = pose.split(',').map(Number); lb.e.rig.snap({ x, z, dist, az, tilt }); lb.clock.setLight(+light); }, [pose, light]);
await p.waitForTimeout(4000); await p.waitForFunction(() => lb.e.city.pending === 0 && lb.e.city.stats().queue === 0, null, { timeout: 60000 }).catch(() => {});
const m = async (name, js, undo) => { if (js) await p.evaluate(js); await p.waitForTimeout(2600); const s = await p.evaluate(() => [lb.e.frameMs.toFixed(1), lb.e.r.info.render.calls, (lb.e.r.info.render.triangles / 1e6).toFixed(2), lb.e.r.domElement.width + 'x' + lb.e.r.domElement.height]); console.log(name.padEnd(14), s.join('  ')); if (undo) await p.evaluate(undo); };
await m('all');
for (const t of (process.argv[9] ?? 'shadow,ao,msaa,trees,bld,base,overlay,sea,water,far,farov,fleet,world,labels,half').split(',')) {
  if (t === 'shadow') await m('no shadow', 'lb.s=lb.e.shadow;lb.e.shadow=()=>{}', 'lb.e.shadow=lb.s');
  else if (t === 'ao') await m('no ao', 'lb.e.post.aoOn=false', 'lb.e.post.aoOn=true');
  else if (t === 'msaa') await m('no msaa', 'lb.e.post.samples=0;lb.e.resize()', 'lb.e.post.samples=4;lb.e.resize()');
  else if (t === 'trees') await m('no trees', 'lb.e.city.showTrees=false', 'lb.e.city.showTrees=true');
  else if (t === 'fleet') await m('no fleet', 'lb.fleet.group.visible=false;lb.fleet.lines.visible=false', 'lb.fleet.group.visible=true;lb.fleet.lines.visible=true');
  else if (t === 'world') await m('no glyphs', 'lb.world.group.visible=false', 'lb.world.group.visible=true');
  else if (t === 'labels') await m('no labels', 'lb.labels.on=false', 'lb.labels.on=true');
  else if (t === 'half') await m('half res', 'lb.e.scale=.5;lb.e.resize()', 'lb.e.scale=1;lb.e.resize()');
  else await m('no ' + t, `lb.e.city.mats.${t}.visible=false`, `lb.e.city.mats.${t}.visible=true`);
}
await b.close();
