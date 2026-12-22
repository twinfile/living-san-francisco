import { describe, expect, it } from 'vitest';
import { loadAdapters, loadRegistry } from '../../../server/src/core/load.ts';
import { localTime } from '../../../server/src/core/adapter.ts';
import { Intelligence } from '../../../server/src/intel/engine.ts';
import { Store } from '../../../server/src/core/store.ts';
import { RULES } from '../rules.ts';

describe('time', () => {
  it('parses times in San Francisco across DST', () => {
    expect(localTime('2026-11-30 19:05')).toBe(Date.parse('2026-11-30T19:05:00-08:00'));
    expect(localTime('2026-07-04T21:30:00')).toBe(Date.parse('2026-07-04T21:30:00-07:00'));
  });
});

describe('feeds', () => {
  it('does not load Boston, Chattanooga, Inglewood or London feed ids', async () => {
    const ids = (await loadAdapters()).map((a) => a.id);
    expect(ids.filter((id) => /boston|mbta|bluebikes|logan|kbos|carta|chattanooga|inglewood|culvercity|metro-bikes|santander|tfl-|london/i.test(id))).toEqual([]);
    expect(ids).toEqual(expect.arrayContaining(['weather-now', 'weather-forecast', 'air-quality', 'radar', 'nws-alerts', 'tide-san-francisco', 'usgs-water', 'bay-wheels', 'caltrans-lcs', 'transit-511', 'bart-trip-updates', 'ndbc', 'harbor-currents', 'nwps', 'mtc-mobility-hubs', 'fema-ipaws', 'safecast', 'safecast-air', 'firms-fires', 'space-weather', 'us-holidays', 'venues']));
  });
  it('keeps Bay Area live vehicles waiting for a 511 key', async () => {
    const ad = await loadAdapters(), reg = loadRegistry();
    expect(ad.find((a) => a.id === 'transit-511')?.requires).toEqual(['API_511_KEY']);
    expect(reg.find((r) => r.id === 'transit-511')?.status).toBe('needs-key');
  });
  it('notices a strong geomagnetic storm, a holiday and a high Golden Gate tide', () => {
    const now = Date.parse('2026-12-25T20:00:00Z'), s = new Store();
    s.setEnv({ key: 'aurora', value: { kp: 7 }, t: now, source: 'space-weather', basis: 'observed' });
    s.setEnv({ key: 'tide', value: { levelMsl: 1.2, trend: 'rising' }, t: now, source: 'tide-san-francisco', basis: 'observed' });
    s.setEvents('us-holidays', '', [{ id: 'us-holidays:2026-12-25:Christmas Day', kind: 'community', source: 'us-holidays', title: 'Christmas Day', t: now, start: now - 3600e3, end: now + 3600e3, severity: 0, basis: 'scheduled', props: { allDay: true } }]);
    new Intelligence(s, null, RULES).tick(now);
    expect([...s.observations.values()].map((o) => o.id)).toEqual(expect.arrayContaining(['aurora', 'holiday:us-holidays:2026-12-25:Christmas Day', 'high-tide']));
  });
});
