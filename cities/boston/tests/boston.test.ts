import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { loadRegistry, ROOT, tilesCity, tilesDir } from '../../../server/src/core/load.ts';
import { localTime } from '../../../server/src/core/adapter.ts';
import { sunMoon, phenology } from '../../../web/src/engine/sky.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import { decodeHeight } from '../../../web/src/engine/codec.ts';
import { Intelligence } from '../../../server/src/intel/engine.ts';
import { Store } from '../../../server/src/core/store.ts';
import type { CityEvent, Entity } from '../../../shared/model.ts';
import { RULES } from '../rules.ts';

// What is true of Boston in particular. The tests every city must pass are in tests/.

describe('time', () => {
  it('parses times in Boston across DST', () => {
    expect(localTime('2026-11-30 19:05')).toBe(Date.parse('2026-11-30T19:05:00-05:00'));
    expect(localTime('2026-07-04T21:30:00')).toBe(Date.parse('2026-07-04T21:30:00-04:00'));
  });
});

describe('sky', () => {
  it('puts the sun where the almanac says', () => { const rise = sunMoon(Date.parse('2026-11-30T06:54:00-05:00')).sun.alt, set = sunMoon(Date.parse('2026-11-30T16:13:00-05:00')).sun.alt; expect(Math.abs(rise + 0.8)).toBeLessThan(1); expect(Math.abs(set + 0.8)).toBeLessThan(1); const noon = sunMoon(Date.parse('2026-06-21T12:46:00-04:00')).sun; expect(noon.alt).toBeCloseTo(71.1, 0); expect(noon.az).toBeGreaterThan(176); expect(noon.az).toBeLessThan(184); });
  it('turns the leaves in October and drops them by December', () => { expect(phenology(Date.UTC(2026, 6, 1)).leaf).toBe(1); expect(phenology(Date.UTC(2026, 9, 20)).autumn).toBeGreaterThan(0.8); expect(phenology(Date.UTC(2026, 11, 5)).leaf).toBeLessThan(0.05); });
});

const city = tilesDir();
describe.skipIf(!existsSync(city + '/meta.json') || tilesCity() !== 'boston')('baked city', () => {
  const meta = existsSync(city + '/meta.json') ? JSON.parse(readFileSync(city + '/meta.json', 'utf8')) : null;
  it('has sane downtown buildings with real names', () => { const b = gunzipSync(readFileSync(city + '/b/0_0.bin.gz')), n = b.readUInt32LE(4), head = JSON.parse(b.subarray(8, 8 + n).toString()); expect(b.subarray(0, 4).toString()).toBe('LBT2'); expect(head.names).toContain('Old State House'); expect(head.s.info[1] / 7).toBeGreaterThan(200); });
  it('puts Beacon Hill above the Back Bay', () => { const z = gunzipSync(readFileSync(city + '/height.bin.gz')), h = decodeHeight(z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength) as ArrayBuffer, meta.gw, meta.gh), at = (lat: number, lon: number) => h[Math.round((-toZ(lat) - meta.gn0) / meta.cell) * meta.gw + Math.round((toX(lon) - meta.gx0) / meta.cell)] / 16; expect(at(42.3588, -71.0638)).toBeGreaterThan(18); expect(at(42.3505, -71.0810)).toBeLessThan(10); });
});

describe('intelligence', () => {
  const now = Date.now(), ev = (id: string, o: Partial<CityEvent>): CityEvent => ({ id, kind: '311', source: 'boston-311', title: 'Fallen tree: Elm St', t: now - 6e5, severity: 0, basis: 'observed', props: {}, lat: 42.3, lon: -71.1, ...o }), v = (id: string, o: Partial<Entity>): Entity => ({ id, kind: 'lightrail', source: 'mbta-vehicles', label: 'D', lat: 42.3465, lon: -71.0971, t: now, basis: 'observed', props: {}, ...o });
  const run = (f: (s: Store) => void) => { const s = new Store(); f(s); new Intelligence(s, null, RULES).tick(now); return [...s.observations.values()]; };
  it('links a storm with fallen trees as correlation, not cause', () => { const o = run((s) => { s.setEnv({ key: 'weather', value: { gustMps: 21, text: 'Windy' }, t: now, source: 'weather-now', basis: 'observed' }); for (let i = 0; i < 4; i++) s.putEvent(ev('t' + i, { lat: 42.3 + i * 0.02 })); }).find((x) => x.id === 'storm'); expect(o?.certainty).toBe('correlation'); expect(o?.evidence.length).toBe(4); expect(o?.text).not.toMatch(/caus|because/i); });
  it('says nothing about a calm day', () => expect(run((s) => s.setEnv({ key: 'weather', value: { gustMps: 3, tempC: 10 }, t: now, source: 'w', basis: 'observed' }))).toEqual([]));
  it('notices a crowd near a big game', () => { const o = run((s) => { s.putEntity({ ...v('venues:fenway-park', {}), kind: 'venue', label: 'Fenway Park', props: { venue: 'fenway-park', capacity: 37755 } }); s.putEvent(ev('g', { kind: 'sports', title: 'Yankees at Red Sox', start: now - 36e5, end: now + 72e5, place: 'Fenway Park', lat: 42.3465, lon: -71.0971, props: { venue: 'fenway-park' } })); for (let i = 0; i < 6; i++) s.putEntity(v('v' + i, { props: { occupancy: 'FULL' } })); }); expect(o.map((x) => x.certainty).sort()).toEqual(['correlation', 'observed']); });
  it('calls out a rare heavy but ignores routine jets and privacy-hidden types', () => { const o = run((s) => { s.putEntity(v('a', { kind: 'aircraft', lat: 42.37, lon: -71.1, alt: 900, props: { type: 'A388', typeName: 'Airbus A380' } })); s.putEntity(v('b', { kind: 'aircraft', lat: 42.37, lon: -71.1, alt: 900, props: { type: 'B738', typeName: 'Boeing 737-800' } })); s.putEntity(v('c', { kind: 'aircraft', lat: 42.37, lon: -71.1, alt: 900, props: {} })); }).filter((x) => x.id.startsWith('rare:')); expect(o.length).toBe(1); expect(o[0].text).toMatch(/A380/); });
  it('does not repeat a past report as if it were happening', () => expect(run((s) => s.putEvent(ev('c', { kind: 'crime-report', basis: 'historical', severity: 0 })))).toEqual([]));
});

describe('the words about Boston', () => {
  const reg = loadRegistry(), n = (st: string) => reg.filter((r) => r.status === st).length, readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  // the README says how many sources are in use; the registry is where that number comes from
  it('counts sources in the README as the registry does', () => {
    const used = /(\d+) sources in use/.exec(readme), live = /(\d+) of them live feeds that need no key/.exec(readme), seen = /(\d+) sources were investigated/.exec(readme);
    if (used) expect(+used[1]).toBe(n('integrated') + n('baked'));
    if (live) expect(+live[1]).toBe(n('integrated'));
    if (seen) expect(+seen[1]).toBe(reg.length);
  });
  it('describes Boston the same way in the city file, the package and the README', () => {
    const d = JSON.parse(readFileSync(join(ROOT, 'cities/boston/city.json'), 'utf8')).description;
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    if (pkg.name === 'living-boston') expect(pkg.description).toBe(d);
    if (/^# Living Boston/.test(readme)) expect(readme.includes(`**${d}**`)).toBe(true);
  });
});
