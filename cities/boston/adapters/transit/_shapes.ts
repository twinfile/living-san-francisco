import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { distM } from '../../../../server/src/core/adapter.ts';
import { decodePolyline, network, type Getter, type Line } from './_mbta.ts';

export interface TransitShape { route: string; color: string; name: string; type: Line['type']; path: [number, number][] }

const length = (p: [number, number][]) => p.reduce((s, q, i) => (i ? s + distM(p[i - 1][0], p[i - 1][1], q[0], q[1]) : 0), 0);
function segDist(p: [number, number], a: [number, number], b: [number, number]) {
  const kx = 111320 * Math.cos((p[0] * Math.PI) / 180), ky = 110574, ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * ky, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky;
  const l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}
const near = (p: [number, number], path: [number, number][], tol: number) => path.some((b, i) => i > 0 && segDist(p, path[i - 1], b) < tol);

/** Canonical alignments of every subway, trolley, commuter rail, Silver Line and ferry route, without near-duplicates. */
export async function transitShapes(ctx: Getter): Promise<TransitShape[]> {
  const n = await network(ctx), out: TransitShape[] = [];
  for (const line of Object.values(n.lines).sort((a, b) => a.sort - b.sort)) {
    // opposite tracks of a rail line are one corridor; Silver Line directions can use different streets
    const tol = line.type === 'silverline' ? 30 : line.type === 'ferry' ? 250 : 70, rail = line.type !== 'silverline' && line.type !== 'ferry';
    const cand = n.patterns.filter((p) => p.line === line.id && (p.canonical || p.typicality <= 2 || (rail && p.typicality === 3)))
      .map((p) => ({ path: decodePolyline(p.shape), pri: p.canonical ? 0 : p.typicality })).map((c) => ({ ...c, len: length(c.path) }))
      .filter((c) => c.path.length > 1).sort((a, b) => Math.min(a.pri, 2) - Math.min(b.pri, 2) || b.len - a.len);
    const kept: [number, number][][] = [];
    for (const c of cand) {
      const step = Math.max(1, Math.floor(c.path.length / 150)), sample = c.path.filter((_, i) => i % step === 0);
      const covered = sample.filter((p) => kept.some((k) => near(p, k, tol))).length / sample.length;
      if (covered > 0.94) continue;
      kept.push(c.path);
    }
    for (const path of kept) out.push({ route: line.id, color: line.color, name: line.name, type: line.type, path });
  }
  return out;
}

// `npx tsx server/src/adapters/transit/_shapes.ts` refreshes data/transit-shapes.json
if (process.argv[1]?.endsWith('_shapes.ts')) {
  const json = async (url: string) => { const r = await fetch(url, { headers: { 'user-agent': process.env.USER_AGENT || 'open-data-client/1.0' } }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as any; };
  const shapes = await transitShapes({ json }), file = join(process.cwd(), 'data/transit-shapes.json');
  writeFileSync(file, JSON.stringify(shapes));
  for (const s of shapes) console.log(s.type.padEnd(10), s.route.padEnd(18), String(s.path.length).padStart(5), 'pts', (length(s.path) / 1000).toFixed(1), 'km');
  console.log('wrote', file);
}
