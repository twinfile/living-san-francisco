import { HttpError, type FetchOpts } from './adapter.ts';

/** Deliberately generic: no project, operator or contact. Operators may set their own identity with USER_AGENT. */
export const userAgent = () => process.env.USER_AGENT || 'open-data-client/1.0';
interface Cached { etag?: string; modified?: string; body: Buffer }

/** Conditional-request aware fetcher, one per adapter. */
export class Http {
  private cache = new Map<string, Cached>();
  lastLatency = 0;
  constructor(private signal: AbortSignal) {}

  async buffer(url: string, o: FetchOpts = {}): Promise<Buffer> {
    const t0 = performance.now(), key = url + '\n' + (o.body ?? ''), hit = this.cache.get(key);
    const headers: Record<string, string> = { 'user-agent': userAgent(), accept: '*/*', ...o.headers };
    if (hit?.etag) headers['if-none-match'] = hit.etag;
    if (hit?.modified) headers['if-modified-since'] = hit.modified;
    const res = await fetch(url, {
      method: o.method ?? (o.body ? 'POST' : 'GET'), body: o.body, headers, redirect: 'follow',
      signal: AbortSignal.any([this.signal, AbortSignal.timeout(o.timeoutMs ?? 20000)]),
    });
    if (res.status === 304 && hit) { this.lastLatency = performance.now() - t0; await res.body?.cancel(); return hit.body; }
    if (!res.ok) {
      const ra = res.headers.get('retry-after');
      const ms = ra ? (/^\d+$/.test(ra) ? +ra * 1000 : Date.parse(ra) - Date.now()) : undefined;
      throw new HttpError(res.status, url, ms && ms > 0 ? ms : undefined, await res.text().catch(() => ''));
    }
    const max = o.maxBytes ?? 30e6, chunks: Uint8Array[] = []; let n = 0;
    // 204 and 205 carry no body at all; that is an empty answer, not a failure
    if (res.body) for await (const c of res.body as any) { n += c.length; if (n > max) throw new Error(`response over ${max} bytes from ${new URL(url).host}`); chunks.push(c); }
    const body = Buffer.concat(chunks);
    this.lastLatency = performance.now() - t0;
    const etag = res.headers.get('etag') ?? undefined, modified = res.headers.get('last-modified') ?? undefined;
    if ((etag || modified) && body.length < 4e6) {
      this.cache.set(key, { etag, modified, body });
      if (this.cache.size > 40) this.cache.delete(this.cache.keys().next().value!);
    }
    return body;
  }
  async text(url: string, o?: FetchOpts) { return (await this.buffer(url, o)).toString('utf8'); }
  async json<T>(url: string, o?: FetchOpts): Promise<T> {
    const s = await this.text(url, o);
    try { return JSON.parse(s); } catch { throw new Error(`not JSON from ${new URL(url).host}: ${s.slice(0, 80).replace(/\s+/g, ' ')}`); }
  }
}
