import type { IncomingMessage } from 'node:http';

/** Token buckets per visitor and class of request. Memory is bounded; nothing about visitors is stored or logged. */
export class RateLimiter {
  private m = new Map<string, { n: number; t: number }>();
  constructor(private max = 20000) {}
  /** true when allowed; `rate` tokens per second up to `burst` */
  take(key: string, rate: number, burst: number, now = Date.now(), cost = 1): boolean {
    let b = this.m.get(key);
    if (!b) { if (this.m.size >= this.max) this.prune(now); b = { n: burst, t: now }; this.m.set(key, b); }
    b.n = Math.min(burst, b.n + ((now - b.t) / 1000) * rate); b.t = now;
    if (b.n < cost) return false; b.n -= cost; return true;
  }
  prune(now = Date.now()) { for (const [k, b] of this.m) if (now - b.t > 120e3) this.m.delete(k); if (this.m.size >= this.max) { let i = this.max >> 2; for (const k of this.m.keys()) { if (!i--) break; this.m.delete(k); } } }
  get size() { return this.m.size; }
}

/** Visitor identity for limiting. Proxy headers are believed only when TRUST_PROXY says a proxy is in front.
 *  IPv6 is grouped by /64, the smallest block a single subscriber normally controls. */
export function clientKey(req: IncomingMessage, trust: string): string {
  let ip = '';
  if (trust === 'cloudflare') ip = String(req.headers['cf-connecting-ip'] ?? '');
  else if (trust === 'proxy') ip = String(req.headers['x-forwarded-for'] ?? '').split(',').pop()!.trim();
  if (!ip || ip.length > 45) ip = req.socket.remoteAddress ?? '?';
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip.includes(':')) { const [a, b = ''] = ip.split('::'), h = a ? a.split(':') : [], t = b ? b.split(':') : []; const full = ip.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h; ip = full.slice(0, 4).join(':'); }
  return ip;
}

/** Runs at most `n` jobs at once with a short queue; beyond that, callers are told to come back. */
export class Gate {
  private active = 0; private q: (() => void)[] = [];
  constructor(private n: number, private maxQueue: number) {}
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.n) { if (this.q.length >= this.maxQueue) throw new Busy(); await new Promise<void>((r) => this.q.push(r)); }
    this.active++; try { return await fn(); } finally { this.active--; this.q.shift()?.(); }
  }
}
export class Busy extends Error { constructor() { super('busy'); } }

/** Size-bounded LRU of response bodies. */
export class BodyCache {
  private m = new Map<string, Buffer>(); bytes = 0;
  constructor(private max: number) {}
  get(k: string) { const b = this.m.get(k); if (b) { this.m.delete(k); this.m.set(k, b); } return b; }
  set(k: string, b: Buffer) { const o = this.m.get(k); if (o) this.bytes -= o.length; this.m.delete(k); if (b.length > this.max / 2) return; this.m.set(k, b); this.bytes += b.length; for (const [x, v] of this.m) { if (this.bytes <= this.max) break; this.m.delete(x); this.bytes -= v.length; } }
}
