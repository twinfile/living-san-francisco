import { Worker } from 'node:worker_threads';

/** If the event loop stops turning for `limitMs`, kill the process so the supervisor starts a fresh one. */
export function startWatchdog(limitMs = 60000) {
  const beat = new Int32Array(new SharedArrayBuffer(4));
  const w = new Worker(`const { workerData: { beat, limit } } = require('node:worker_threads'); let last = -1, since = Date.now();
    setInterval(() => { const n = Atomics.load(beat, 0), t = Date.now(); if (n !== last) { last = n; since = t; } else if (t - since > limit) { process.stderr.write(new Date().toISOString() + ' error event loop stalled; exiting for restart\\n'); process.kill(process.pid, 'SIGKILL'); } }, 5000);`, { eval: true, workerData: { beat, limit: limitMs } });
  w.unref(); w.on('error', () => {});
  setInterval(() => Atomics.add(beat, 0, 1), 1000).unref();
}
