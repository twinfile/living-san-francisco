export interface Reading { name: string; value: number; unit: string }
/** Display-ready readings: drops missing values, rounds to something a person would read. */
export function readings(rows: [string, number | undefined | null, string][]): Reading[] {
  const out: Reading[] = [];
  for (const [name, v, unit] of rows) {
    if (v == null || !Number.isFinite(v)) continue;
    const a = Math.abs(v), d = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3;
    out.push({ name, value: Math.round(v * 10 ** d) / 10 ** d, unit });
  }
  return out;
}
