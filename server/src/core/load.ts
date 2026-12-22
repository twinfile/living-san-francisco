import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { SourceRecord } from '../../../shared/model.ts';
import { cityId } from '../../../shared/city.ts';
import type { Adapter } from './adapter.ts';
import type { Rule } from '../intel/engine.ts';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
/** The folder that holds everything about the place being shown: cities/<CITY>/ */
export const CITY_DIR = join(ROOT, 'cities', cityId());
/** Where the baked tiles are: web/public/city, or the city/ folder under TILES_DIR. Read after the .env file is loaded. */
export const tilesDir = () => join(process.env.TILES_DIR ? resolve(ROOT, process.env.TILES_DIR) : join(ROOT, 'web/public'), 'city');
/** Tiles record the place they were baked for; ones baked before that was recorded are Boston's. */
export function tilesCity(): string | undefined { try { return JSON.parse(readFileSync(join(tilesDir(), 'meta.json'), 'utf8')).city ?? 'boston'; } catch { return undefined; } }
/** Feeds that work anywhere live with the engine; a city's own live in its folder. */
export const ADAPTER_DIRS = [join(CITY_DIR, 'adapters'), join(ROOT, 'server/src/adapters')];
export const REGISTRY_DIRS = [join(CITY_DIR, 'registry'), join(ROOT, 'registry')];

/**
 * Every .ts under an adapters folder that default-exports adapters is picked up. Files starting with _ are helpers.
 * The city's folder is read first, and a feed there replaces an engine feed of the same name: a place with a better
 * local source for, say, the weather keeps it.
 */
export async function loadAdapters(only?: RegExp): Promise<Adapter[]> {
  const out: Adapter[] = [], seen = new Map<string, string>();
  for (const dir of ADAPTER_DIRS) {
    if (!existsSync(dir)) continue;
    for (const f of (readdirSync(dir, { recursive: true }) as string[]).sort()) {
      if (!f.endsWith('.ts') || /(^|[\\/])_|\.test\.ts$/.test(f)) continue;
      try {
        const m = await import(pathToFileURL(join(dir, f)).href);
        for (const a of [m.default].flat().filter(Boolean) as Adapter[]) {
          if (only && !only.test(a.id)) continue;
          const first = seen.get(a.id);
          if (first === dir) { console.error(`duplicate adapter id ${a.id} in ${f}`); continue; }
          if (first) continue;
          seen.set(a.id, dir); out.push(a);
        }
      } catch (e) { console.error(`adapter ${f} failed to load:`, e); }
    }
  }
  return out;
}

/** Source records, the city's first; its record for a name replaces the engine's. */
export function loadRegistry(): SourceRecord[] {
  const out: SourceRecord[] = [], seen = new Set<string>();
  for (const dir of REGISTRY_DIRS) {
    if (!existsSync(dir)) continue;
    const mine: SourceRecord[] = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json') && !x.startsWith('_')).sort()) {
      try { mine.push(...(JSON.parse(readFileSync(join(dir, f), 'utf8')) as SourceRecord[])); } catch (e) { console.error(`registry ${f}:`, e); }
    }
    for (const r of mine) if (!seen.has(r.id)) out.push(r);
    for (const r of mine) seen.add(r.id);
  }
  return out;
}

/** What the city notices across its sources: cities/<id>/rules.ts exporting RULES. A city without the file notices nothing yet. */
export async function loadRules(): Promise<Rule[]> {
  const f = join(CITY_DIR, 'rules.ts');
  if (!existsSync(f)) return [];
  const m = await import(pathToFileURL(f).href);
  return (m.RULES ?? m.default ?? []) as Rule[];
}

/** A helper a city may provide for an engine route, such as live predictions for one stop. Undefined when it has none. */
export async function cityHelper<T>(file: string, name: string): Promise<T | undefined> {
  const f = join(CITY_DIR, file);
  if (!existsSync(f)) return undefined;
  return (await import(pathToFileURL(f).href))[name] as T | undefined;
}
