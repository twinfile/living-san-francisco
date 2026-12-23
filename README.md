# Living San Francisco

**A miniature San Francisco that runs on the real city's live data, from Sausalito and the Marin Headlands across the Golden Gate to SFO.** Bay Wheels docks, aircraft at SFO, the tide at the Golden Gate and the weather at SFO move with the real city.

Part of [Living World](https://world.pja.fyi), a globe of places other people have built. Built on [Living Boston](https://github.com/RealMithrandir/living-boston).

**Build your own city:** [Start a city](docs/NEW_CITY.md). One folder holds the place; the worldwide bake builds its map from open data.

## What it does

- **A real place.** Buildings, streets, rail, the Golden Gate, Sausalito, the Marin Headlands, downtown, the bay and SFO come from OpenStreetMap, Overture Maps and USGS elevation, baked for San Francisco from the Marin side of the Golden Gate to the airport.
- **Real motion.** Bay Wheels docks fill and empty with the live station list. Aircraft around SFO and vessels on the bay come from the worldwide feeds. BART trip updates name late trains at the next San Francisco stop. Muni and BART vehicles appear when a 511.org key is set. Baked BART and Muni lines still appear on the map.
- **Real conditions.** Sun, moon, cloud, rain, fog, visibility and wind shape the scene. The 48-hour forecast, precipitation radar and air quality follow the same live feeds. The weather is the METAR at KSFO, filled in by Open-Meteo. The bay in the model rises and falls with the NOAA tide gauge at the Golden Gate. Offshore buoys set the wave height.
- **A city that notices things.** Rules read across sources: an NWS warning, gusts at SFO, a high tide, a satellite fire detection, a US holiday. Each note says whether it is observed and what it rests on.
- **Roads and venues.** Caltrans District 4 lane closures sit on the map. Oracle Park, Chase Center, the Golden Gate Bridge and the Ferry Building are marked as venues. Satellite fire detections appear when a pass sees one inside the city. Safecast is watched and drawn only if a current local reading appears.
- **Also:** search, saved views, weather and time previews, playback, ambient mode, source health.

Every item shows its source, its age, and whether it is *observed, estimated, scheduled, historical* or *simulated*.

## Run it

Needs Node 22.12 or newer. Node 20.19 and later 20 releases also work.

```sh
git clone https://github.com/twinfile/living-san-francisco && cd living-san-francisco
npm install
npm run bake      # needs uv; builds the map from the Northern California OSM extract
npm run build
npm start         # http://localhost:8787
```

`.env.example` already sets `CITY=san-francisco`. Bay Wheels, the tide, NWS and Caltrans need no key. Muni and BART live vehicles need `API_511_KEY`. `npm run dev` gives hot reload on port 5173.

The bake needs [uv](https://docs.astral.sh/uv/), several GB of disk, and a few minutes. All of it runs on Linux and macOS, and on Windows inside WSL.

**Deploy it** on a small server with Docker and Cloudflare: [docs/DEPLOY.md](docs/DEPLOY.md).

## How it works

```
 public sources ──► adapters ──► store ──► one shared stream ──► browser
                       │           ├──► rules ──► observations
                       │           └──► SQLite history
 OSM · Overture · elevation ──► bake ──► compressed tiles ──► browser
```

Three.js with hand-written shaders, one Node process, SQLite, server-sent events. Everything about this place is in `cities/san-francisco/`. `cities/boston/` and `cities/seattle/` stay as engine references. Details: [ARCHITECTURE.md](ARCHITECTURE.md), [writing an adapter](docs/ADAPTERS.md).

## Data

The records live in `cities/san-francisco/registry/` and `registry/engine.json`. Probe one with `CITY=san-francisco npm run probe -- '<id>' 10`.

San Francisco feeds in use: weather at KSFO, the 48-hour forecast, radar, air quality, NWS alerts for San Francisco, storm reports from MTR, the Golden Gate tide, harbor wind and tide predictions, PORTS currents, NDBC buoys, USGS and NWPS gauges, Bay Wheels, BART trip updates, MTC mobility hubs, Caltrans District 4 lane closures, FEMA IPAWS, FIRMS fire detections, a Safecast watch, NOAA space weather, US holidays that apply in California, and mapped venues. Live Muni and BART vehicles wait for a 511.org key. The bake lays USGS 3DEP LiDAR ground elevation over the worldwide elevation tiles where those rasters cover the city.

Worldwide feeds: aircraft, ships, Open-Meteo, sky, earthquakes and iNaturalist.

Privacy: no named people, no 311 street addresses, no camera video.

## Other cities

A city is one folder, `cities/<id>/`. To start yours, follow [docs/NEW_CITY.md](docs/NEW_CITY.md). The engine default remains Boston when `CITY` is unset; this fork sets San Francisco in `.env.example`, the Dockerfile and Compose.

Keep the OpenStreetMap attribution with the tiles. The default aircraft feed is for personal, non-commercial use.

About still shows **Built on Living Boston** and **Part of Living World**. That credit is how people find the other places.

## Using it

Drag to pan, right-drag to turn and tilt, scroll to zoom. On touch, pinch and twist. Click anything; double-click a vehicle to ride along.
`/` search · `L` layers · `P` places · `T` time and playback · `M` ambient · `H` hide interface · `?` about

## Known limits

- Building heights come from mapped values or from the kind of building. Trees, lit windows and some street detail are stylized.
- Muni and BART live vehicles wait for a 511.org key. Baked lines still appear on the map.
- Tide is the NOAA gauge at the Golden Gate, not a survey of every shoreline.
- No CHP incident map.

## Development

`npm test` · `npm run typecheck` · `CITY=san-francisco npm run probe -- 'bay-wheels|tide|caltrans|weather|nws' 20`

Code is [MIT](LICENSE). Data keeps its own licenses. Not affiliated with or endorsed by the City and County of San Francisco, SFMTA, BART or any data provider. Not for navigation or safety decisions.
