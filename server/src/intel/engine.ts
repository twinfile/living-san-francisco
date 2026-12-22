import type { CityEvent, Entity, Observation } from '../../../shared/model.ts';
import type { Db } from '../core/db.ts';
import type { Store } from '../core/store.ts';

export interface Ctx {
  now: number; store: Store;
  env<T = any>(key: string): T | undefined;
  events(...kinds: CityEvent['kind'][]): CityEvent[];
  entities(...kinds: Entity['kind'][]): Entity[];
  /** remembered numbers, for "unusual compared with the last hours" */
  baseline(key: string, value: number): { mean: number; sd: number; n: number };
  seenBefore(key: string, ttlMs: number): boolean;
  emit(o: Omit<Observation, 't' | 'sources' | 'evidence'> & { t?: number; evidence?: (CityEvent | Entity)[]; sources?: string[] }): void;
}
export interface Rule { id: string; run(c: Ctx): void }

/** Cross-source pattern matching. Each tick recomputes the current set; stale observations fall away. */
export class Intelligence {
  private stats = new Map<string, { mean: number; v: number; n: number; at: number }>();
  private memory = new Map<string, number>();
  private written = new Map<string, string>();
  constructor(private store: Store, private db: Db | null, private rules: Rule[] = []) { const m = db?.kvGet('intel:stats'); if (m) this.stats = new Map(m); const s = db?.kvGet('intel:seen'); if (s) this.memory = new Map(s); }
  tick(now = Date.now()) {
    const evs = [...this.store.events.values()], ens = [...this.store.entities.values()], mine = new Map<string, Observation>();
    const c: Ctx = {
      now, store: this.store, env: (k) => this.store.envs.get(k)?.value as any,
      events: (...k) => evs.filter((e) => k.includes(e.kind)), entities: (...k) => ens.filter((e) => k.includes(e.kind)),
      baseline: (key, v) => {
        const s = this.stats.get(key) ?? { mean: v, v: 0, n: 0, at: 0 }; const out = { mean: s.mean, sd: Math.sqrt(s.v), n: s.n };
        if (now - s.at > 55e3) { const a = Math.max(0.02, 1 / (s.n + 1)), d = v - s.mean; s.mean += a * d; s.v = (1 - a) * (s.v + a * d * d); s.n++; s.at = now; this.stats.set(key, s); } return out;
      },
      seenBefore: (key, ttl) => { const t = this.memory.get(key); this.memory.set(key, now); return t !== undefined && now - t < ttl; },
      emit: (o) => { const ev = o.evidence ?? []; mine.set(o.id, { ...o, t: o.t ?? now, evidence: ev.map((e) => e.id).slice(0, 12), sources: [...new Set([...(o.sources ?? []), ...ev.map((e) => e.source)])], expires: o.expires ?? now + 90e3 }); },
    };
    for (const r of this.rules) { try { r.run(c); } catch (e) { console.error(`rule ${r.id}:`, e); } }
    for (const o of mine.values()) { this.store.putObservation(o); if (this.written.get(o.id) !== o.text) { this.written.set(o.id, o.text); try { this.db?.writeObs(this.store.observations.get(o.id)!); } catch { /* history optional */ } } }
    if (this.written.size > 2000) this.written.clear(); for (const [k, t] of this.memory) if (now - t > 3 * 86400e3) this.memory.delete(k);
    try { this.db?.kvSet('intel:stats', [...this.stats]); this.db?.kvSet('intel:seen', [...this.memory]); } catch { /* optional */ }
  }
}
