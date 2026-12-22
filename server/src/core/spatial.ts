import { distM } from './adapter.ts';

/** Uniform lat/lon hash grid (~1.1 km cells). Cheap to update, exact on query. */
export class GridIndex<T> {
  private cells = new Map<number, Map<string, { lat: number; lon: number; v: T }>>();
  private where = new Map<string, number>();
  private key(lat: number, lon: number) { return Math.floor((lat + 90) * 100) * 40000 + Math.floor((lon + 180) * 100); }
  get size() { return this.where.size; }
  put(id: string, lat: number, lon: number, v: T) {
    const k = this.key(lat, lon), old = this.where.get(id);
    if (old !== undefined && old !== k) this.remove(id, old);
    let c = this.cells.get(k); if (!c) this.cells.set(k, (c = new Map()));
    c.set(id, { lat, lon, v }); this.where.set(id, k);
  }
  del(id: string) { const k = this.where.get(id); if (k !== undefined) { this.remove(id, k); this.where.delete(id); } }
  private remove(id: string, k: number) { const c = this.cells.get(k); if (c) { c.delete(id); if (!c.size) this.cells.delete(k); } }
  near(lat: number, lon: number, radiusM: number): { v: T; d: number }[] {
    const dLat = radiusM / 111195, dLon = radiusM / (111195 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
    const out: { v: T; d: number }[] = [];
    for (let y = Math.floor((lat - dLat + 90) * 100); y <= Math.floor((lat + dLat + 90) * 100); y++)
      for (let x = Math.floor((lon - dLon + 180) * 100); x <= Math.floor((lon + dLon + 180) * 100); x++) {
        const c = this.cells.get(y * 40000 + x); if (!c) continue;
        for (const p of c.values()) { const d = distM(lat, lon, p.lat, p.lon); if (d <= radiusM) out.push({ v: p.v, d }); }
      }
    return out.sort((a, b) => a.d - b.d);
  }
}
