import type { IncomingMessage, ServerResponse } from 'node:http';
import { constants, deflateRawSync } from 'node:zlib';
import type { Store } from './store.ts';

// A gzip stream is a header plus raw deflate blocks. Ending each block with a full flush makes blocks independent, so every
// message is compressed once and the same bytes go to every viewer, whenever they joined.
const GZIP_HEADER = Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff]);
const pack = (s: string) => deflateRawSync(s, { level: 6, finishFlush: constants.Z_FULL_FLUSH });
interface Client { res: ServerResponse; gz: boolean; key: string }

export class Streams {
  private clients = new Set<Client>(); private perKey = new Map<string, number>(); private snap: { gz: Buffer; raw: string } | null = null;
  sent = 0; peak = 0;
  constructor(private store: Store, private max: number, private maxPerKey: number) {
    store.onDelta((d) => { this.snap = null; if (this.clients.size) this.broadcast(`event: d\ndata: ${JSON.stringify(d)}\n\n`); });
    setInterval(() => this.broadcast(`event: t\ndata: ${Date.now()}\n\n`), 15000).unref();
  }
  get size() { return this.clients.size; }
  /** Shared by the stream and /api/snapshot; rebuilt at most once per change. */
  snapshot() { if (!this.snap) { this.store.flush(); const raw = JSON.stringify(this.store.snapshot()); this.snap = { raw, gz: pack(`retry: 3000\nevent: s\ndata: ${raw}\n\n`) }; } return this.snap; }
  private broadcast(msg: string) { let z: Buffer | null = null; for (const c of this.clients) this.write(c, c.gz ? (z ??= pack(msg)) : msg); }
  private write(c: Client, b: Buffer | string) {
    // a viewer that cannot keep up is dropped; it reconnects to a fresh snapshot
    if (c.res.writableLength > 1.5e6) { c.res.destroy(); return; }
    c.res.write(b); this.sent += b.length;
  }
  open(req: IncomingMessage, res: ServerResponse, key: string): 'ok' | 'full' {
    if (this.clients.size >= this.max || (this.perKey.get(key) ?? 0) >= this.maxPerKey) return 'full';
    const gz = process.env.STREAM_GZIP !== '0' && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no', vary: 'accept-encoding', ...(gz ? { 'content-encoding': 'gzip' } : {}) });
    req.socket.setNoDelay(true); const c: Client = { res, gz, key }, s = this.snapshot(); if (gz) { res.write(GZIP_HEADER); res.write(s.gz); } else res.write(`retry: 3000\nevent: s\ndata: ${s.raw}\n\n`); this.sent += gz ? s.gz.length : s.raw.length;
    this.clients.add(c); this.perKey.set(key, (this.perKey.get(key) ?? 0) + 1); this.peak = Math.max(this.peak, this.clients.size); let done = false;
    const bye = () => { if (done) return; done = true; this.clients.delete(c); const n = (this.perKey.get(key) ?? 1) - 1; if (n > 0) this.perKey.set(key, n); else this.perKey.delete(key); }; res.on('close', bye); res.on('error', bye); return 'ok';
  }
  closeAll() { for (const c of this.clients) c.res.destroy(); }
}
