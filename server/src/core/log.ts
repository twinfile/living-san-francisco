/** One line per event with a timestamp and level. Container runtime handles rotation. Visitor addresses are never logged. */
const at = () => new Date().toISOString().slice(0, 19) + 'Z';
export function installLog() {
  const raw = { log: console.log, warn: console.warn, error: console.error };
  const line = (lvl: string, out: (...a: any[]) => void) => (...a: any[]) => out(at(), lvl, ...a.map((x) => (x instanceof Error ? (x.stack ?? x.message) : x)));
  console.log = line('info', raw.log); console.warn = line('warn', raw.warn); console.error = line('error', raw.error);
}
