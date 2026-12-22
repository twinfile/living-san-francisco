// Recuts the second film for the Living World post. It opens on the globe (so the first frame, which is what a feed shows before
// the film plays, is a picture and not a fade from black), flies to Boston, keeps the city shots promo.mjs recorded
// (release/media/raw2), and ends on a tour of other people's places before a card with both addresses.
//   node tools/dev/promo3.mjs <ffmpeg> [globe-url]
//   CUT=1 ... records nothing: it redraws the titles and cuts again from the shots already there
// The globe is its own page, stepped on a virtual clock like the city: time, frames, timeouts and CSS transitions move only
// when told to, so a flight can be slowed and the wait between two stops of the ambient tour skipped.
// The film is release/media/living-boston-3-1080p60.mp4, with a 720p30 copy and its first frame as a poster.
import { launch } from './browser.mjs'; import { spawn, execFileSync } from 'node:child_process'; import { readFileSync, writeFileSync } from 'node:fs';
const [ff = 'ffmpeg', globe = 'https://world.pja.fyi/'] = process.argv.slice(2), fps = 60, RAW = 'release/media/raw2', OUT = 'release/media/living-boston-3', CUT = !!process.env.CUT;
// the moment the globe is lit for: mid-morning in Boston, afternoon in Europe, so both shores of the Atlantic are in daylight
const WHEN = process.env.GLOBE_WHEN ?? '2026-12-09T15:20:00Z', STOPS = (process.env.GLOBE_STOPS ?? 'san-diego,dublin,paris,utrecht').split(',');
const OPEN = 3.5, STOP = 2.7, FAST = 1.25, WIDE = 1340;

const b = await launch(980, 560);
const list = await (await fetch(globe + 'cities.json')).json(), count = (s) => list.cities.filter((c) => c.status === s).length;
if (!CUT) {
  const init = () => {
    const pn = performance.now.bind(performance), dn = Date.now.bind(Date), st = window.setTimeout.bind(window), ct = window.clearTimeout.bind(window);
    let vt = null, d0 = 0, id = 1e9; window.__rq = []; window.__tq = [];
    window.__virtual = () => { vt = pn(); d0 = dn() - vt; performance.now = () => vt; Date.now = () => d0 + vt; window.requestAnimationFrame = (f) => { __rq.push(f); return __rq.length; };
      window.setTimeout = (f, ms = 0, ...a) => { if (typeof f !== 'function') return st(f, ms, ...a); __tq.push({ id: ++id, at: vt + ms, f: () => f(...a) }); return id; };
      window.clearTimeout = (i) => { if (i > 1e9) __tq = __tq.filter((x) => x.id !== i); else ct(i); }; };
    window.__tick = (ms) => { vt += ms; const due = __tq.filter((x) => x.at <= vt); __tq = __tq.filter((x) => x.at > vt); for (const x of due) x.f(); const l = __rq; __rq = []; for (const f of l) f(vt);
      for (const a of document.getAnimations()) { if (a.__t === undefined) { a.pause(); a.__t = 0; } a.__t += ms; const end = a.effect?.getComputedTiming().endTime ?? 0; try { if (a.__t >= end) a.finish(); else a.currentTime = a.__t; } catch { /* already gone */ } } };
    window.__run = (ms, step = 1000 / 60) => { for (let t = 0; t < ms; t += step) __tick(step); };
  };
  const ctx = await b.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  const page = async (css, w = 960) => { const q = await ctx.newPage(); await q.setViewportSize({ width: w, height: 540 }); q.on('pageerror', (e) => console.log('PAGE', e.message)); await q.addInitScript(init); if (css) await q.addInitScript((c) => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = c; document.head.append(s); }), css);
    await q.goto(`${globe}?t=${WHEN}`, { waitUntil: 'load' }); await q.waitForTimeout(8000); await q.evaluate(() => __virtual()); await q.waitForTimeout(300); await q.evaluate(() => { dispatchEvent(new Event('resize')); __run(500); }); return q; };
  const encoder = (file) => spawn(ff, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=1920:1080:flags=lanczos', '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', '-pix_fmt', 'yuv420p', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const put = async (enc, buf) => { if (!enc.stdin.write(buf)) await new Promise((r) => enc.stdin.once('drain', r)); }, done = async (enc) => { enc.stdin.end(); await new Promise((r) => enc.on('close', r)); };

  // ---- the opening: the whole globe with every place alight, then a slowed flight to Boston that ends pushing in on its light.
  // The page keeps 420 px at the right for a place's card, so the window is that much wider than the picture taken of it: the
  // globe starts at the right, clear of the title, and comes to the middle as it turns to Boston.
  // Dublin's name goes above its light: beside it, a neighbour's ring crosses the letters in the first frame.
  {
    const q = await page('#places,.foot,.credit,.mast,#card{display:none!important}body::before{opacity:.3}html{background:#03050a}.pin{transition:none!important}.pin[href="#dublin"] span{left:-6px;top:-33px}', WIDE), n = Math.round(OPEN * fps), enc = encoder(`${RAW}/globe.mp4`);
    await q.mouse.move(680, 270); for (let i = 0; i < 2; i++) { await q.mouse.wheel(0, -120); await q.waitForTimeout(120); } await q.evaluate(() => __run(400));
    for (let i = 0; i < n; i++) {
      const tt = i / fps; if (i === Math.round(0.3 * fps)) await q.evaluate(() => { location.hash = '#boston'; });
      await q.evaluate(({ ms, k }) => { __tick(ms); const pin = document.querySelector('.pin.on'), b = document.body.style; if (pin && k > 0) { const r = pin.getBoundingClientRect(); if (!window.__o) window.__o = `${r.x}px ${r.y + r.height / 2}px`; b.transformOrigin = __o; b.transform = `scale(${1 + 5 * k * k * k})`; for (const o of document.querySelectorAll('.pin:not(.on)')) o.style.opacity = Math.max(0, 1 - 2.5 * k); } }, { ms: (1000 / fps) * (tt < 0.3 ? 0.3 : 0.62), k: Math.max(0, (tt - (OPEN - 0.75)) / 0.75) });
      await put(enc, await q.screenshot({ type: 'jpeg', quality: 95, clip: { x: 0, y: 0, width: 960, height: 540 } }));
    }
    await done(enc); await q.close(); console.log('globe', n, 'frames');
  }
  // ---- the close: the globe's own ambient tour, which visits the live places from west to east. Only the wanted stops are filmed:
  // the clock runs on, unrecorded, to the moment each one's words are called for, 6.2 s into a flight of 7 s. A stop is that and 15 s more.
  {
    const q = await page('#cap{transition-duration:.6s!important}'), tour = list.cities.filter((c) => c.status === 'live').sort((a, b) => a.lon - b.lon).map((c) => c.id), n = Math.round(STOP * fps); let t = 0;
    await q.evaluate((imgs) => Promise.all(imgs.map((u) => new Promise((r) => { const i = new Image(); i.onload = i.onerror = r; i.src = u; (window.__keep ??= []).push(i); }))), list.cities.flatMap((c) => (c.projects ?? []).map((j) => j.image).filter(Boolean)));
    await q.evaluate(() => { location.hash = '#ambient'; });
    for (const id of STOPS) {
      const k = tour.indexOf(id); if (k < 0) { console.log('not a live place:', id); continue; }
      const from = 21.2 * k + 6.2 - 0.05; await q.evaluate((ms) => __run(ms, 50), (from - t) * 1000); t = from;
      // the words of the stop before would still be on screen during the approach
      await q.evaluate(() => { const c = document.querySelector('#cap'); c.style.transition = 'none'; c.classList.remove('in'); void c.offsetWidth; c.style.transition = ''; });
      const enc = encoder(`${RAW}/world_${id}.mp4`);
      for (let i = 0; i < n; i++) { const ms = (1000 / fps) * FAST; await q.evaluate((ms) => __tick(ms), ms); t += ms / 1000; await q.waitForFunction(() => { const im = document.querySelector('#cap img'); return !im || (im.complete && im.naturalWidth > 0); }); await put(enc, await q.screenshot({ type: 'jpeg', quality: 95 })); }
      await done(enc); console.log('world', id, await q.evaluate(() => document.querySelector('#cap h2')?.textContent));
    }
    await q.close();
  }
  await ctx.close();
}

// ---- the shots in order: the file, where in it to begin, how fast to run it, and what is written over it
const old = JSON.parse(readFileSync(`${RAW}/manifest.json`, 'utf8')), was = (n) => old.find((m) => m.n === n), X = 0.5, XW = 0.4;
const SHOTS = [
  { n: 'globe', file: 'globe.mp4', len: OPEN, title: ['Living World', 'Live miniatures of real places,<br>built by different people from open data.'], capIn: null, capOut: OPEN - 1.3 },
  // promo.mjs opened on the years running by, which this film keeps for its own shot later: the title goes over what follows them
  { n: 'intro', file: 'intro.mp4', ss: 4.15, len: was('intro').s - 4.15, title: ['Living Boston', 'New: building records, old maps, walking tours'], capIn: 0.3, hold: true },
  ...['ride', 'bus', 'dusk', 'record'].map((n) => ({ ...was(n), file: `${n}.mp4`, len: was(n).s })),
  { ...was('under'), file: 'under.mp4', speed: 1.1, len: was('under').s / 1.1 },
  { ...was('years'), file: 'years.mp4', speed: 1.25, len: was('years').s / 1.25 },
  ...['tour', 'many'].map((n) => ({ ...was(n), file: `${n}.mp4`, len: was(n).s })),
  { n: 'world', file: 'world.mp4', len: STOPS.length * STOP - (STOPS.length - 1) * XW, world: true, capIn: 0.4 },
  { n: 'end', file: 'end.mp4', len: 5, end: true, capIn: 0.9 },
];
const go = (...a) => execFileSync(ff, ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' });
// the stops of the tour, dissolved into one shot
{ const f = []; let cur = '0:v', T = STOP; for (let i = 1; i < STOPS.length; i++) { f.push(`[${cur}][${i}:v]xfade=transition=fade:duration=${XW}:offset=${(T - XW).toFixed(3)}[w${i}]`); cur = `w${i}`; T += STOP - XW; }
  go(...STOPS.flatMap((id) => ['-i', `${RAW}/world_${id}.mp4`]), '-filter_complex', f.join(';'), '-map', `[${cur}]`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', '-pix_fmt', 'yuv420p', `${RAW}/world.mp4`); }

// ---- titles and captions, as clear pictures laid over the shots
{
  const font = (f) => 'data:font/woff2;base64,' + readFileSync(`node_modules/@fontsource/newsreader/files/newsreader-latin-${f}-normal.woff2`).toString('base64'), sans = 'data:font/woff2;base64,' + readFileSync('node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2').toString('base64');
  const css = `@font-face{font-family:N;src:url(${font('500')})}@font-face{font-family:I;src:url(${sans});font-weight:400 700}*{margin:0;box-sizing:border-box}body{width:1920px;height:1080px;color:#fffdf6;font-family:I;position:relative;overflow:hidden}h1{font:500 124px/1 N;letter-spacing:-.018em;text-shadow:0 2px 30px #000a,0 0 4px #0008}p{text-shadow:0 2px 12px #000c,0 0 3px #0009}`
    + `.c{position:absolute;left:60px;bottom:56px;max-width:1560px;font-size:56px;font-weight:600;line-height:1.16;padding:14px 30px 18px;border-radius:18px;background:#0b0f14b8}`
    + `.t{position:absolute;left:84px;bottom:84px}.t:before{content:'';position:absolute;inset:-110px -220px -110px -160px;background:radial-gradient(closest-side,#0b0f14b0,#0b0f1400);z-index:-1}.t p{font-size:56px;font-weight:500;line-height:1.2;margin-top:24px}`
    + `.w{position:absolute;left:60px;top:52px;padding:16px 32px 20px;border-radius:18px;background:#0b0f14b8}.w p{font-size:56px;font-weight:600;line-height:1.16}.w .v{font-size:42px;font-weight:500;margin-top:8px;color:#fffdf6e0}`
    + `.e{position:absolute;inset:0;display:grid;place-content:center;background:radial-gradient(62% 60% at 50% 50%,#0b0f14cc,#0b0f1400)}.e div{display:grid;grid-template-columns:auto auto;gap:26px 64px;align-items:baseline}.e h1{font-size:104px}.e .u{font-size:56px;font-weight:600;letter-spacing:.01em}.e .v{grid-column:1/3;text-align:center;font-size:40px;font-weight:500;margin-top:22px;color:#fffdf6d0}`;
  const tp = await b.newPage({ viewport: { width: 1920, height: 1080 } }), esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  for (const s of SHOTS) {
    const html = s.title ? `<div class=t><h1>${s.title[0]}</h1><p>${s.title[1]}</p></div>`
      : s.world ? `<div class=w><p>Other people are building their own</p><p class=v>${count('live')} places on the globe are live, ${count('building')} more are being built</p></div>`
      : s.end ? '<div class=e><div><h1>Living Boston</h1><p class=u>boston.pja.fyi</p><h1>Living World</h1><p class=u>world.pja.fyi</p><p class=v>by Philip Anderson</p></div></div>'
      : `<p class=c style="${s.capY ? `bottom:${s.capY}px;` : ''}${s.capW ? `max-width:${s.capW}px` : ''}">${esc(s.cap ?? '')}</p>`;
    await tp.setContent(`<style>${css}</style>${html}`); await tp.evaluate(() => document.fonts.ready); await tp.waitForTimeout(150); await tp.screenshot({ path: `${RAW}/cap3_${s.n}.png`, omitBackground: true });
  }
}
await b.close();

// ---- the cut: cross-fades between shots, captions fading in and out over each. Nothing fades from or to black: the first
// frame is the poster, and the last stays on the addresses.
{
  const TAG = ['-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'], inp = [], f = [], n = SHOTS.length;
  for (const s of SHOTS) inp.push('-i', `${RAW}/${s.file}`);
  for (const s of SHOTS) inp.push('-loop', '1', '-framerate', '60', '-t', s.len.toFixed(3), '-i', `${RAW}/cap3_${s.n}.png`);
  SHOTS.forEach((s, i) => { const d = s.len, a = s.capIn === undefined ? 0.3 : s.capIn, last = i === n - 1;
    const fin = a == null ? '' : `,fade=in:st=${a.toFixed(2)}:d=0.5:alpha=1`, fout = last || s.hold ? '' : `,fade=out:st=${(s.capOut ?? d - 1.05).toFixed(2)}:d=0.45:alpha=1`;
    f.push(`[${n + i}:v]format=rgba${fin}${fout}[c${i}];[${i}:v]${s.ss ? `trim=start=${s.ss},` : ''}setpts=(PTS-STARTPTS)/${s.speed ?? 1},settb=AVTB,fps=${fps},trim=duration=${d.toFixed(3)}[v${i}];[v${i}][c${i}]overlay=0:0:format=auto:shortest=1,setpts=PTS-STARTPTS,settb=AVTB,fps=${fps},format=yuv420p[s${i}]`); });
  let cur = 's0', T = SHOTS[0].len; for (let i = 1; i < n; i++) { f.push(`[${cur}][s${i}]xfade=transition=fade:duration=${X}:offset=${(T - X).toFixed(3)}[x${i}]`); cur = `x${i}`; T += SHOTS[i].len - X; }
  f.push(`[${cur}]scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p[out]`); console.log('length', T.toFixed(1), 's');
  go(...inp, '-filter_complex', f.join(';'), '-map', '[out]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-maxrate', '20M', '-bufsize', '40M', ...TAG, '-profile:v', 'high', '-movflags', '+faststart', '-r', '60', `${OUT}-1080p60.mp4`);
  go('-i', `${OUT}-1080p60.mp4`, '-vf', 'scale=1280:720:flags=lanczos,fps=30', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', ...TAG, '-movflags', '+faststart', `${OUT}-720p30.mp4`);
  go('-i', `${OUT}-1080p60.mp4`, '-frames:v', '1', '-q:v', '2', `${OUT}-poster.jpg`);
  console.log(`written ${OUT}-1080p60.mp4, -720p30.mp4 and -poster.jpg`);
}
