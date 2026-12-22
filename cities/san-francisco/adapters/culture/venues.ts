import { defineAdapter } from '../../../../server/src/core/adapter.ts';

const CHECKED = Date.parse('2026-12-22T12:00:00Z');
const VENUES = [
  { key: 'oracle-park', name: 'Oracle Park', kind: 'stadium', capacity: 41265, lat: 37.7786, lon: -122.3893 },
  { key: 'chase-center', name: 'Chase Center', kind: 'arena', capacity: 18064, lat: 37.7680, lon: -122.3877 },
  { key: 'golden-gate-bridge', name: 'Golden Gate Bridge', kind: 'landmark', lat: 37.8199, lon: -122.4783 },
  { key: 'ferry-building', name: 'Ferry Building', kind: 'landmark', lat: 37.7955, lon: -122.3937 },
];

/** Civic Center, waterfront and stadium venues. Points are the mapped locations. */
export default defineAdapter({
  id: 'venues',
  intervalMs: 24 * 3600e3,
  async poll(ctx) {
    ctx.setEntities(VENUES.map((v) => ({
      id: 'venues:' + v.key, kind: 'venue' as const, source: 'venues', label: v.name, lat: v.lat, lon: v.lon, t: CHECKED, basis: 'observed' as const,
      props: { venue: v.key, kind: v.kind, capacity: v.capacity },
    })));
  },
});
