import { MOVING, type CityEvent, type Delta, type Entity, type EntityPatch, type EnvReading, type Observation, type SourceHealth } from '../../../shared/model.ts';
import { GridIndex } from './spatial.ts';

const HOT = ['lat', 'lon', 'alt', 'heading', 'speed', 't', 'label', 'basis', 'expires', 'kind'] as const;
type Listener = (d: Delta) => void;

const okPos = (lat: unknown, lon: unknown) =>
  typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

/** In-memory truth. Adapters write, the hub drains coalesced deltas. */
export class Store {
  entities = new Map<string, Entity>();
  events = new Map<string, CityEvent>();
  envs = new Map<string, EnvReading>();
  observations = new Map<string, Observation>();
  health = new Map<string, SourceHealth>();
  entityIndex = new GridIndex<Entity>();
  eventIndex = new GridIndex<CityEvent>();
  /** events first seen after warm-up, newest last (feed candidates) */
  newEvents: CityEvent[] = [];

  private entityScope = new Map<string, Set<string>>();
  private eventScope = new Map<string, Set<string>>();
  private dirtyNew = new Set<string>();
  private dirtyPatch = new Map<string, EntityPatch>();
  private dirtyDel = new Set<string>();
  private evDirty = new Set<string>();
  private evDel = new Set<string>();
  private envDirty = new Set<string>();
  private obsDirty = new Set<string>();
  private obsDel = new Set<string>();
  private healthDirty = new Set<string>();
  private listeners = new Set<Listener>();
  startedAt = Date.now();

  setEntities(source: string, scope: string, list: Entity[]) {
    const key = source + '|' + scope, prev = this.entityScope.get(key) ?? new Set<string>(), next = new Set<string>();
    for (const e of list) if (this.putEntity(e)) next.add(e.id);
    for (const id of prev) if (!next.has(id)) this.dropEntity(id);
    this.entityScope.set(key, next);
  }

  putEntity(e: Entity): boolean {
    if (!okPos(e.lat, e.lon)) return false;
    const p = this.entities.get(e.id);
    this.entities.set(e.id, e);
    if (!p) {
      this.entityIndex.put(e.id, e.lat, e.lon, e);
      this.dirtyDel.delete(e.id); this.dirtyNew.add(e.id);
      return true;
    }
    this.entityIndex.put(e.id, e.lat, e.lon, e);
    if (this.dirtyNew.has(e.id)) return true;
    let patch: any = this.dirtyPatch.get(e.id), changed = false;
    for (const k of HOT) if (p[k] !== e[k]) { (patch ??= { id: e.id })[k] = e[k] ?? null; changed = true; }
    if (JSON.stringify(p.props) !== JSON.stringify(e.props)) { (patch ??= { id: e.id }).props = e.props; changed = true; }
    if (changed) this.dirtyPatch.set(e.id, patch);
    return true;
  }

  dropEntity(id: string) {
    if (!this.entities.delete(id)) return;
    this.entityIndex.del(id);
    this.dirtyPatch.delete(id);
    if (!this.dirtyNew.delete(id)) this.dirtyDel.add(id);
  }

  setEvents(source: string, scope: string, list: CityEvent[]) {
    const key = source + '|' + scope, prev = this.eventScope.get(key) ?? new Set<string>(), next = new Set<string>();
    for (const e of list) { this.putEvent(e); next.add(e.id); }
    for (const id of prev) if (!next.has(id)) this.dropEvent(id);
    this.eventScope.set(key, next);
  }

  putEvent(e: CityEvent) {
    if (e.lat != null && !okPos(e.lat, e.lon)) { e = { ...e }; delete e.lat; delete e.lon; }
    const p = this.events.get(e.id), text = JSON.stringify(e);
    if (p && JSON.stringify(p) === text) return;
    // Keep a copy that owns its strings. A title cut from a feed can share that feed's whole text in memory, and an
    // event stays for days: without this, every poll that brought a new event kept its entire download alive.
    e = JSON.parse(text);
    this.events.set(e.id, e);
    if (e.lat != null) this.eventIndex.put(e.id, e.lat, e.lon!, e); else this.eventIndex.del(e.id);
    this.evDel.delete(e.id); this.evDirty.add(e.id);
    if (!p) { this.newEvents.push(e); if (this.newEvents.length > 2000) this.newEvents.splice(0, 1000); }
  }

  dropEvent(id: string) {
    if (!this.events.delete(id)) return;
    this.eventIndex.del(id); this.evDirty.delete(id); this.evDel.add(id);
  }

  setEnv(r: EnvReading) {
    const p = this.envs.get(r.key);
    if (p && p.t === r.t && JSON.stringify(p.value) === JSON.stringify(r.value)) return;
    this.envs.set(r.key, r); this.envDirty.add(r.key);
  }

  putObservation(o: Observation) {
    const p = this.observations.get(o.id);
    if (p && p.text === o.text) { p.expires = o.expires; return; }
    if (p) o.t = p.t; // same phenomenon, refined wording: keep its place in the feed
    this.observations.set(o.id, o); this.obsDel.delete(o.id); this.obsDirty.add(o.id);
  }
  dropObservation(id: string) { if (this.observations.delete(id)) { this.obsDirty.delete(id); this.obsDel.add(id); } }

  setHealth(h: SourceHealth) { this.health.set(h.id, h); this.healthDirty.add(h.id); }

  countBy(source: string) {
    let entities = 0, events = 0;
    for (const [k, v] of this.entityScope) if (k.startsWith(source + '|')) entities += v.size;
    for (const [k, v] of this.eventScope) if (k.startsWith(source + '|')) events += v.size;
    return { entities, events };
  }

  sweep(now = Date.now()) {
    for (const [id, e] of this.entities) if (e.expires && e.expires < now) this.dropEntity(id);
    for (const [id, e] of this.events) if (e.expires && e.expires < now) this.dropEvent(id);
    for (const [id, o] of this.observations) if (o.expires && o.expires < now) this.dropObservation(id);
  }

  snapshot(): Delta {
    return {
      now: Date.now(), up: [...this.entities.values()], ev: [...this.events.values()], env: [...this.envs.values()],
      obs: [...this.observations.values()], health: [...this.health.values()],
    };
  }

  drain(): Delta | null {
    const d: Delta = { now: Date.now() };
    if (this.dirtyNew.size) d.up = [...this.dirtyNew].map((i) => this.entities.get(i)!).filter(Boolean);
    if (this.dirtyPatch.size) d.patch = [...this.dirtyPatch.values()];
    if (this.dirtyDel.size) d.del = [...this.dirtyDel];
    if (this.evDirty.size) d.ev = [...this.evDirty].map((i) => this.events.get(i)!).filter(Boolean);
    if (this.evDel.size) d.evDel = [...this.evDel];
    if (this.envDirty.size) d.env = [...this.envDirty].map((i) => this.envs.get(i)!);
    if (this.obsDirty.size) d.obs = [...this.obsDirty].map((i) => this.observations.get(i)!).filter(Boolean);
    if (this.obsDel.size) d.obsDel = [...this.obsDel];
    if (this.healthDirty.size) d.health = [...this.healthDirty].map((i) => this.health.get(i)!);
    for (const s of [this.dirtyNew, this.dirtyDel, this.evDirty, this.evDel, this.envDirty, this.obsDirty, this.obsDel, this.healthDirty]) s.clear();
    this.dirtyPatch.clear();
    return Object.keys(d).length > 1 ? d : null;
  }

  onDelta(fn: Listener) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  flush() { const d = this.drain(); if (d) for (const l of this.listeners) l(d); }

  *moving() { for (const e of this.entities.values()) if (MOVING.has(e.kind)) yield e; }
}
