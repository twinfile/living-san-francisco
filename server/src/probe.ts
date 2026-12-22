/** Run adapters once (or a stream for a few seconds) and print what they produce.
 *    npm run probe -- <id-regex> [seconds] [--full]                                   */
import { Store } from './core/store.ts';
import { Runner } from './core/runtime.ts';
import { loadAdapters } from './core/load.ts';
import { Db } from './core/db.ts';
import { loadEnv } from './core/env.ts';

loadEnv();
const args = process.argv.slice(2), re = new RegExp(args[0] ?? '.'), secs = +(args[1] ?? 0) || 15, full = args.includes('--full');
const store = new Store(), db = new Db(':memory:');
const list = await loadAdapters(re);
const runners = list.map((a) => new Runner(a, store, db));
await Promise.race([
  Promise.all(runners.map(async (r) => {
    const miss = (r.adapter.requires ?? []).filter((k) => !process.env[k]);
    if (miss.length) { r.health.state = 'dormant'; r.health.missing = miss; return; }
    await r.tick();
  })),
  new Promise((r) => setTimeout(r, secs * 1000)),
]);
const kinds = (xs: Iterable<{ source: string; kind: string }>, s: string) => {
  const c: Record<string, number> = {}; for (const x of xs) if (x.source === s) c[x.kind] = (c[x.kind] ?? 0) + 1;
  return Object.entries(c).map(([k, n]) => `${k}:${n}`).join(' ');
};
for (const r of runners) {
  const h = r.health, id = r.adapter.id, age = h.newestObservation ? Math.round((Date.now() - h.newestObservation) / 1000) + 's' : '-';
  console.log(`\n■ ${id}  ${h.state}${h.error ? '  ' + h.error : ''}${h.missing ? '  missing ' + h.missing : ''}  ${h.latencyMs ?? '-'}ms  newest ${age}`);
  console.log(`   entities ${kinds(store.entities.values(), id) || 0}   events ${kinds(store.events.values(), id) || 0}`);
  const n = full ? 12 : 2;
  for (const e of [...store.entities.values()].filter((x) => x.source === id).slice(0, n)) console.log('   E', JSON.stringify(e));
  for (const e of [...store.events.values()].filter((x) => x.source === id).slice(0, n)) console.log('   V', JSON.stringify(e));
  for (const e of [...store.envs.values()].filter((x) => x.source === id)) console.log('   ~', JSON.stringify(e).slice(0, full ? 4000 : 500));
}
runners.forEach((r) => r.stop());
setTimeout(() => process.exit(0), 200);
