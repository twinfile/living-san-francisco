# Data sources

Generated 2026-12-22 20:18 UTC by `npm run registry` from the registry files. Do not edit by hand; edit the registry.

**36 sources investigated.** 31 integrated with no credentials, 4 integrated but waiting for a key, 1 baked into the city, 0 verified but not integrated, 0 restricted by terms or access, 0 unavailable, 0 rejected.

Classes: *live*, *near-real-time*, *scheduled*, *historical*, *static*, *simulated*. "Age" is how old the newest observation was when we last heard from the source. Full fields (endpoints, limits, licenses, caveats) are in the registry files and in the app under data sources.

## Waiting for a key

| Source | What it adds | To activate |
|---|---|---|
| Bay Area 511 live vehicles | GTFS-realtime vehicle positions | Request a 511.org token at https://511.org/open-data/token and set API_511_KEY |
| Birds | JSON | EBIRD_API_KEY |
| AIS Stream | AIS position and static messages over websocket | AISSTREAM_API_KEY (free at aisstream.io) |
| AISHub data exchange | Latest vessel positions JSON | AISHUB_USERNAME (run and share an AIS receiver) |

## Integrated (30)

| Source | Provider | Class | State | Age | Response | License | Known limitations |
|---|---|---|---|---|---|---|---|
| [AirNow monitoring sites](https://docs.airnowapi.org/docs/HourlyDataFactSheet.pdf) | EPA AirNow | near-real-time | – | – | – | US Government work, public domain | Preliminary AirNow values, not regulatory AQS data. A listed site is drawn only when the hourly file has a pollutant reading newer than 6 h… |
| [AQI, pollutants and UV](https://docs.airnowapi.org/) | EPA AirNow file + CAMS via Open-Meteo | near-real-time | – | – | – | US Government work, public domain; CAMS via Open-Meteo CC B… | Official AQI is area-wide; concentrations are modelled. |
| [Live aircraft positions (adsb.fi, fallback adsb.lol)](https://github.com/adsbfi/opendata) | adsb.fi / adsb.lol | live | – | – | ~0.2 s HTTP, position a… | adsb.fi: personal, non-commercial use, must cite and link a… | PIA, LADD, military, government, police, medical and unowned rotorcraft are withheld. Private aircraft carry a salted id and no registratio… |
| [FEMA IPAWS public alerts](https://www.fema.gov/emergency-managers/practitioners/integrated-public-alert-warning-system) | FEMA | historical | – | – | – | US Government work, public domain | The archive can lag live IPAWS. Area text is used because the compact feed does not keep county FIPS. |
| [US public holidays](https://date.nager.at/api) | Nager.Date | scheduled | – | – | – | Nager.Date public holiday API; credit Nager.Date | A calendar of public holidays, not a local events listing. |
| [SFO daily normals and records](https://www.rcc-acis.org/docs_webservices.html) | NWS / NOAA RCC-ACIS | historical | – | – | – | US Government work, public domain | Airport climate record, not a downtown San Francisco station. |
| [San Francisco venues](https://www.openstreetmap.org/) | OpenStreetMap locations | static | – | – | – | Venue names and published capacities; locations from OpenSt… | Points only. No live occupancy or ticket feed. |
| [Earthquakes](https://earthquake.usgs.gov/fdsnws/event/1/) | USGS | live | – | – | 0.29 s | US Government work, public domain | Small events can appear hours later, after review. |
| [FIRMS fire detections](https://firms.modaps.eosdis.nasa.gov/) | NASA FIRMS | near-real-time | – | – | – | NASA FIRMS public data; credit NASA FIRMS | Satellite hotspots, not confirmed fires. Low-confidence hits are dropped. |
| [Wildlife seen in the last 48 h](https://api.inaturalist.org/v2/docs/) | iNaturalist | near-real-time | – | – | 0.69 to 1.2 s | per observation, mostly CC BY-NC | People excluded by taxon. Positions rounded to 100 m, obscured ones to 0.1 degree and kept obscured. No observer names; photos only when CC… |
| [Safecast air](https://safecast.org/) | Safecast / Blues Airnote | near-real-time | – | – | – | Safecast ingest CC BY-NC; Airnote CC0 | Watched source. Pins appear only when a PM reading inside the city is newer than 14 days. |
| [Safecast radiation](https://api.safecast.org/) | Safecast | live | – | – | – | CC0 | Watched source. Pins appear only when a reading inside the city is newer than 14 days. |
| [Caltrans District 4 lane closures](https://cwwp2.dot.ca.gov/documentation/lcs/lcs.htm) | Caltrans Commercial Wholesale Web Portal | live | – | – | – | Caltrans CWWP2 open data; credit Caltrans | Planned and current lane closures, not CHP collisions. |
| [Buoys and coastal stations](https://www.ndbc.noaa.gov/docs/) | NOAA NDBC | live | – | – | – | US Government work, public domain | Wave height is not always in the latest-obs row; the adapter then reads the station file. FTPC1 is skipped as the tide gauge. |
| [Asteroid close approaches](https://ssd-api.jpl.nasa.gov/doc/cad.html) | NASA JPL CNEOS | scheduled | – | – | 0.36 to 0.64 s | US Government work, public domain | Sizes are a range inferred from brightness. |
| [Kp, aurora, flares, solar wind](https://www.swpc.noaa.gov/products) | NOAA SWPC | live | – | – | – | US Government work, public domain | Aurora from San Francisco is uncommon. Notices use a high Kp threshold. |
| [Moon, planets, meteor showers, eclipses](https://www.imo.net/) | Computed (Meeus; JPL approximate elemen… | scheduled | – | – | – | own computation | Moon 0.02 degree, planets a few arcminutes; planet magnitudes rough. |
| [Satellites overhead and ISS/Tiangong/Hubble passes](https://celestrak.org/NORAD/documentation/gp-data-formats.php) | CelesTrak + local SGP4 | live | – | – | 0.46 to 3.8 s | free, credit CelesTrak (as commonly published by the provid… | Basis is estimated. Near-Earth orbits only. Elements refreshed every 6 h (limit 1 per 2 h). Reboosts shift passes by seconds to minutes unt… |
| [BART trip updates](https://www.bart.gov/schedules/developers/gtfs-realtime) | BART | live | – | – | – | BART developer terms; credit BART | This is delay at the next stop, not a live car position. Vehicle positions still need 511. |
| [Bay Wheels docks](https://www.lyft.com/bikes/bay-wheels/system-data) | Bay Wheels / Lyft | live | – | – | – | CC BY 4.0 | The regional feed also covers the East Bay and Peninsula; the adapter keeps stations inside city bounds. |
| [MTC mobility hubs](https://abag.ca.gov/technical-assistance/mobility-hubs-program-overview) | Metropolitan Transportation Commission | historical | – | – | – | MTC planning data, as-is | A 2020 planning inventory, not a live occupancy feed. Urban District stops are left off the map. |
| [Open Waters AIS](https://openwaters.io/api/ais/) | Open Waters | live | – | – | median 40 s, 90% under … | Free personal use, beta, no SLA. Volunteer-receiver data CC… | Depends on volunteer receivers near the harbor; one station supplies most positions. Aids to navigation and base stations are dropped. Boat… |
| [NWPS creek and flood gauges](https://water.noaa.gov/) | NOAA National Water Prediction Service | near-real-time | – | – | – | US Government work, public domain | Creek stages are small. Flood events appear only when a gauge is at action stage or above. |
| [San Francisco Bay PORTS currents](https://tidesandcurrents.noaa.gov/ports/index.html?port=sf) | NOAA CO-OPS | live | – | – | – | US Government work, public domain | The historic Golden Gate current meter is not in the live PORTS list. These meters sit on the bay approaches. |
| [San Francisco tide](https://tidesandcurrents.noaa.gov/stationhome.html?id=9414290) | NOAA CO-OPS | live | – | – | – | US Government work, public domain | The gauge is at the Golden Gate. The scene uses its level for bay water. Water temperature is often missing at this station; wind, predicti… |
| [USGS stream gauges](https://api.waterdata.usgs.gov/ogcapi/v0/) | USGS Water Data | live | – | – | – | US Government work, public domain | Readings older than 12 hours are dropped. Groundwater wells are not drawn. |
| [48 h forecast and 10 day history](https://open-meteo.com/en/docs) | Open-Meteo + RCC-ACIS | scheduled | – | – | – | Open-Meteo CC BY 4.0 non-commercial; ACIS public | Forecast values are model output. |
| [Current weather at SFO](https://www.weather.gov/documentation/services-web-api) | NWS + aviationweather.gov + Open-Meteo | live | – | – | – | US Government work, public domain; Open-Meteo CC BY 4.0, no… | Newest of the two KSFO reports wins; Open-Meteo fills upper cloud, precipitation and snow depth. |
| [NEXRAD composite frames](https://mesonet.agron.iastate.edu/ogc/) | Iowa Environmental Mesonet | live | – | – | – | NOAA data public domain; IEM asks for credit | WMS-T images have no CORS header, so the page loads them through the local image relay. |
| [NWS local storm reports](https://mesonet.agron.iastate.edu/GIS/apps/rview/warnings.phtml) | Iowa Environmental Mesonet, from NWS MTR | near-real-time | – | – | – | US Government work, public domain; IEM asks for credit | Spotter reports, not a complete census of damage. |
| [NWS watches, warnings and advisories](https://www.weather.gov/documentation/services-web-api) | National Weather Service | live | – | – | – | US Government work, public domain | Civil emergency messages are left to other channels. |

## Baked into the city (1)

| Source | Provider | License | Result | Limitations |
|---|---|---|---|---|
| [USGS 3DEP LiDAR ground elevation](https://planetarycomputer.microsoft.com/dataset/3dep-lidar-dtm-native) | USGS via Planetary Computer | US Government work, public domain | Bake uses the same Planetary Computer 3DEP search Inglewood uses, clipped to San Francisco bounds. | Bake overlays 3DEP ground elevation on Terrarium. |
