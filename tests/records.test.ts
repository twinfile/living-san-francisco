import { afterEach, describe, expect, it, vi } from 'vitest';

// A building's record is found by its place in its tile: "<tile key>:<index>" picks row <index> of the tile's "b" list.
describe('building records', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  const serve = (files: Record<string, unknown>) => { const seen: string[] = []; vi.stubGlobal('fetch', async (u: string) => { seen.push(u); const k = u.split('?')[0]; return k in files ? { ok: true, json: async () => files[k] } : { ok: false, json: async () => null }; }); return seen; };

  it('finds the record of a picked building, and shares one fetch per tile', async () => {
    const seen = serve({ '/city/r/meta.json': { v: 'abc', sources: { y: 'Assessor' } }, '/city/r/-3_2.json': { p: [{ a: '1 Main St', y: 1900, c: 1 }, { u: 'School' }], b: [1, -1, 0, 0] } });
    const { recordOf } = await import('../web/src/live/records.ts');
    expect((await recordOf('b-3_2:0'))?.rec).toEqual({ u: 'School' });
    expect(await recordOf('b-3_2:1')).toBeNull();
    expect((await recordOf('b-3_2:3'))?.rec.a).toBe('1 Main St');
    expect(await recordOf('b-3_2:9')).toBeNull();
    expect(seen).toEqual(['/city/r/meta.json', '/city/r/-3_2.json?v=abc']);
  });

  it('is quiet in a city that has no records', async () => {
    const seen = serve({});
    const { recordOf } = await import('../web/src/live/records.ts');
    expect(await recordOf('b0_0:0')).toBeNull(); expect(await recordOf('b0_0:1')).toBeNull(); expect(await recordOf('nonsense')).toBeNull();
    expect(seen).toEqual(['/city/r/meta.json']);
  });
});
