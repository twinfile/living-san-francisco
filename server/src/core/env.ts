import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './load.ts';

/** Minimal .env loader; real environment wins. */
export function loadEnv(path = join(ROOT, '.env')) {
  if (!existsSync(path)) return;
  for (const l of readFileSync(path, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l);
    if (m && process.env[m[1]] === undefined && m[2]) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
