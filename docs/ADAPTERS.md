# Writing a data source adapter

A feed for one place goes in that city's folder. A feed that works anywhere, taking its place from `city.json` and naming none,
goes in the engine and reaches every city. Fetch, parse, and catalog URLs live in `@twinfile/feeds`. City adapters map those records onto the scene.

1. Add a record to a file in `cities/<id>/registry/` (or `registry/` for an engine feed). The type is `SourceRecord` in `shared/model.ts`.
2. Add `cities/<id>/adapters/<domain>/<name>.ts` (or `server/src/adapters/...`) that default-exports
   `defineAdapter({ id, intervalMs, poll })` or an array of them. It is discovered automatically; no core changes. Files starting
   with `_` are helpers. A city's feed replaces an engine feed of the same name.
3. `npm run probe -- '^your-id$'` runs it once against the real endpoint and prints what it produced.
   Add `--full` for more samples. `npm run typecheck` must stay clean.

See `cities/boston/adapters/transit/mbta-vehicles.ts` for a complete example, `cities/seattle/adapters/water/tide.ts` for the smallest
one, and `server/src/core/adapter.ts` for the contract and shared helpers (`csv`, `ical`, `xmlAll`, `plain`, `redact`, `ts`, `localTime`,
`distM`, `bearing`…). `localTime` and `localDate` use the city's own time zone.

## Rules

- **Never fabricate.** No invented endpoints, positions, times or sample data. If a feed is down, throw.
- `t` is the provider's timestamp, not the fetch time (unless the provider gives none).
- Set `basis` truthfully: observed / estimated / scheduled / historical / simulated.
  A published crime report is `historical`. A concert listing is `scheduled`.
- IDs are stable across polls: `${sourceId}:${nativeId}`.
- Be a polite client: poll no faster than the data changes or the limits allow. Fetchers do conditional requests for you.
- Use documented or clearly public endpoints, within their terms. No scraping behind logins, no key extraction, no bot-wall
  evasion, no spoofed browser identities. If terms prohibit it, record it as `restricted` and move on.
- Never put any personal details or contact addresses in requests. The shared generic User-Agent is enough.
- Secrets come only from `ctx.secret()`; declare them in `requires`/`optional`. Without `requires` the adapter is dormant.
- Privacy: no personal information; `redact()` any public-written free text, or better, do not publish it.
  Sensitive incidents (crime, fire, EMS) are delayed and generalized to roughly block/neighborhood level; nothing medical.
- Keep `props` small and display-ready: short keys, human-readable values. Plain text only, no HTML.
- Clip to the city's bounds (`inBounds`) unless it is sky/sea context.
- Titles are sentence case, concise, and specific: "Orange Line: delays of about 15 minutes", not "ALERT: DELAY".
- Keep each adapter's live payload bounded (hundreds of items, not tens of thousands). Aggregate or window if necessary.

## Props the renderer understands

| kind | props |
|---|---|
| any | `color` (hex), `status`, `url`, `image` (https still image URL), `layer` (override layer grouping) |
| transit | `route`, `to`, `stop`, `occupancy`, `cars`, `dir` |
| aircraft | `callsign`, `type` (ICAO type code), `typeName`, `category` (ADS-B A1..C3), `onGround`, `vr` (m/s), `squawk`, `from`, `to` |
| vessel | `class`: cargo·container·tanker·tug·passenger·cruise·ferry·fishing·sailing·pleasure·pilot·research·other; `length`, `beam`, `dest`, `status` |
| bikeshare | `bikes`, `ebikes`, `docks`, `capacity` |
| gauge/buoy/sensor | `readings: [{ name, value, unit }]` |
| venue | `venue` key; events refer to it via `props.venue` |
| camera | `image` |
| roadsegment | `path: [[lat,lon],…]`, `ratio` (current ÷ free-flow), `mph` |
| event with extent | `path` or `polygon: [[lat,lon],…]` |
