# Data sources

Generated 2026-12-05 16:10 UTC by `npm run registry` from the registry files and a running server. Do not edit by hand; edit the registry.

**447 sources investigated.** 153 integrated with no credentials, 19 integrated but waiting for a key, 29 baked into the city, 73 verified but not integrated, 68 restricted by terms or access, 68 unavailable, 37 rejected. At generation time 143 adapters were healthy and 3 were failing.

Classes: *live*, *near-real-time*, *scheduled*, *historical*, *static*, *simulated*. "Age" is how old the newest observation was when we last heard from the source. Full fields (endpoints, limits, licenses, caveats) are in the registry files and in the app under data sources.

## Waiting for a key

| Source | What it adds | To activate |
|---|---|---|
| MLB Stats API (Red Sox) | JSON | Set SPORTS_LEAGUE_FEEDS_OK=1 only after deciding your use is permitted |
| NHL web API (Bruins) | JSON | Set SPORTS_LEAGUE_FEEDS_OK=1 only after deciding your use is permitted |
| National Park Service events | JSON | NPS_API_KEY |
| Ticketmaster Discovery API v2 | JSON | TICKETMASTER_API_KEY |
| SeatGeek API | JSON | SEATGEEK_CLIENT_ID |
| PredictHQ events | JSON | PREDICTHQ_TOKEN |
| PurpleAir | JSON | PURPLEAIR_API_KEY |
| OpenAQ | JSON | OPENAQ_API_KEY |
| AirNow monitoring sites | JSON | AIRNOW_API_KEY |
| ISO New England five-minute fuel mix and load | JSON | ISONE_USER, ISONE_PASSWORD |
| Open Charge Map | JSON | OPENCHARGEMAP_API_KEY (free) |
| Traffic flow vector tiles | Vector tiles: speed relative to free flow, closures | TOMTOM_API_KEY (free, no card) |
| Traffic incidents | JSON | TOMTOM_API_KEY |
| Real-time traffic flow | JSON: speed, free flow, jam factor, shape | HERE_API_KEY |
| Traffic incidents | JSON | HERE_API_KEY |
| Connected Work Zones feed (CWZ 1.0 / WZDx) | GeoJSON | MASSDOT_CWZ_API_KEY (free account) |
| Birds | JSON | EBIRD_API_KEY |
| Cloudflare Radar outages | JSON | CLOUDFLARE_RADAR_TOKEN |
| AIS Stream | AIS position and static messages over websocket | AISSTREAM_API_KEY (free at aisstream.io) |
| AISHub data exchange | Latest vessel positions JSON | AISHUB_USERNAME (run and share an AIS receiver) |
| Amtrak live trains (Amtraker v3) | JSON train positions | set AMTRAKER_PERMISSION=1 after obtaining permission |

## Integrated (153)

| Source | Provider | Class | State | Age | Response | License | Known limitations |
|---|---|---|---|---|---|---|---|
| Boston 311 service requests (Open311) | City of Boston | live | ok | 2 min | 935 ms | City of Boston open data terms | Free text, photos and status notes are never published. Sensitive categories dropped; private-property categories rounded to ~100 m without… |
| [Cambridge Commonwealth Connect requests](https://data.cambridgema.gov/d/2z9k-mv9g) | City of Cambridge | near-real-time | ok | 11 h | newest about 8 h old (o… | Open Data Commons PDDL | Same privacy filters as Boston; "Other" dropped |
| [Somerville 311](https://data.somervillema.gov/d/4pyi-uqq6) | City of Somerville | near-real-time | ok | 11 h | newest about 17 h old | Public domain (city open data) | City strips locations, so one city-wide summary only |
| [AQI, pollutants and UV](https://docs.airnowapi.org/) | EPA AirNow file + CAMS via Open-Meteo | near-real-time | ok | 10 min | 758 ms | US Government work, public domain; CAMS via Open-Meteo CC B… | Official AQI is area-wide; concentrations are modelled. No open pollen source for Boston was found. |
| [Sensor.Community](https://github.com/opendata-stuttgart/meta/wiki/EN-APIs) | Sensor.Community | live | ok | 89 s | 2371 ms | Open Database License (as commonly published by the provide… | Sparse here. The provider already rounds positions. |
| [Cambridge public art](https://www.cambridgema.gov/GIS/gisdatadictionary) | Cambridge GIS | static | ok | 1461 d | rows last edited from 2… | Open Data Commons PDDL | Outdoor works only |
| [adsb.lol API](https://www.adsb.lol/docs/open-data/api/) | adsb.lol | live | – | – | 0.9-16.7 s HTTP; one 25… | ODbL 1.0 | Used only as a fallback at most every 175 s. No owner or description fields, and one aircraft flagged LADD by adsb.fi carried no flag here. |
| [Callsign routes and airlines (Virtual Radar Server)](https://github.com/vradarserver/standing-data) | Virtual Radar Server community | static | – | – | 0.19 s HTTP | CC0 1.0 (GitHub licence API) | Community-maintained schedules, not filed plans. Each leg is checked against the aircraft position; legs with unreasonable detour are dropp… |
| [FAA NAS airport status](https://nasstatus.faa.gov/) | FAA ATCSCC | live | ok | 4 s | 10 ms | US government work | Coverage depends on FAA listing BOS. "Closed to" NOTAM restrictions are ignored. |
| [FAA operations plan](https://nasstatus.faa.gov/) | FAA ATCSCC | near-real-time | – | – | 0.15 s HTTP | US government work | Free text; only lines naming BOS are used. Undocumented JSON behind the public status site. |
| [FAA temporary flight restrictions](https://tfr.faa.gov/) | FAA | near-real-time | ok | – | 1092 ms | US government work | No local TFR available to verify the polygon join end to end. |
| [Live aircraft positions (adsb.fi, fallback adsb.lol)](https://github.com/adsbfi/opendata) | adsb.fi / adsb.lol | live | ok | 1 s | 142 ms | adsb.fi: personal, non-commercial use, must cite and link a… | PIA, LADD, military, government, police, medical and unowned rotorcraft are withheld. Private aircraft carry a salted id and no registratio… |
| [Logan D-ATIS](https://atis.info/) | FAA D-ATIS via atis.info | live | ok | 15 min | 129 ms | US government broadcast text, third-party relay | Third-party relay with no published terms found. Runways parsed from free text. |
| [OurAirports airports and runways](https://ourairports.com/data/) | OurAirports | static | – | – | 0.4-0.8 s HTTP | Public domain | Large file, so only names/coords of medium and large airports are kept (cached 30 days). |
| [Pilot reports (PIREP)](https://aviationweather.gov/data/api/) | NWS Aviation Weather Center | near-real-time | ok | 31 min | 372 ms | US government work | Only reports with turbulence, icing or wind shear are shown. |
| [TSA typical checkpoint waits at BOS](https://www.tsa.gov/) | TSA | historical | ok | 5 d | 0.15-0.36 s HTTP, updat… | US government work | Statistical pattern, not a live queue. Undocumented JSON; the TSA APIs page returned 404. |
| [Food establishment and Licensing Board licences](https://data.boston.gov/dataset/active-food-establishment-licenses) | City of Boston, Analyze Boston | near-real-time | ok | 5 d | 5.7 days | Open Data Commons PDDL | Can be a relicensing rather than an opening |
| [Food truck schedule](https://data.boston.gov/dataset/food-truck-schedule) | City of Boston, Analyze Boston | scheduled | ok | 20 h | 22 days | Open Data Commons PDDL | Weekly plan expanded by weekday; trucks may not show |
| [Boston Light, Bunker Hill and Dorchester Heights webcams](https://www.nps.gov/bost/learn/photosmultimedia/webcams.htm) | National Park Service | live | ok | 38 s | newest still 14 s old | U.S. government work, public domain; credit National Park S… | Positions and directions are from the NPS API webcams endpoint, read once. Cameras older than 2 h are withheld. |
| [Brookline alert center](https://www.brooklinema.gov/rss.aspx) | Town of Brookline | near-real-time | ok | – | 358 ms | Municipal public notice | Mostly empty; carries snow emergencies, closures and water breaks when they happen. Populated parsing not exercised today. |
| [City services status and snow emergencies](https://www.boston.gov/jsonapi) | City of Boston | near-real-time | ok | 0 s | 31 ms | City of Boston website content, public information | Recurrence rules are evaluated here. City alerts are reused and retitled by editors, so activity is judged by the date range. |
| [Boston daily normals and records since 1872](https://www.rcc-acis.org/docs_webservices.html) | NWS / NOAA RCC-ACIS | historical | ok | 5 h | 1.1 s | US Government work, public domain | Threaded record: the station moved to Logan in 1936. |
| [Special event and block party street use](https://data.cambridgema.gov/d/4ixn-jz5x) | City of Cambridge | scheduled | ok | 5 d | 240 ms | ODC Public Domain Dedication and License (PDDL) | Funerals and wakes excluded (the separate funeral dataset is not used). |
| [Weekly traffic advisories](https://www.boston.gov/jsonapi) | City of Boston Transportation Department | scheduled | ok | 13 min | 0.5 s; newest 2026-11-27 | City of Boston website content, public information | Prose parsed by heading; placed at neighborhood centers. The RSS feed (boston.gov/feeds/traffic-advisories) is gone (404). |
| [Excavation, obstruction and traffic-clearance permits](https://data.cambridgema.gov/d/nuxx-d95m) | City of Cambridge | scheduled | ok | 11 d | 5-10 s cold | ODC Public Domain Dedication and License (PDDL) | Permit windows, not confirmed work. Applicant names and free-text reasons are not read. |
| [Public Works active work zones](https://data.boston.gov/dataset/public-works-active-work-zones) | City of Boston | near-real-time | ok | 16 h | 0.5 s query; updated 20… | ODC Public Domain Dedication and License (PDDL) | No coordinates in the data; addresses geocoded with the Census geocoder and rejected when far from the stated neighborhood. Intersections a… |
| [Daily bicycle and vehicle counts](https://data.boston.gov/dataset/streets-daily-bike-counts) | City of Boston | historical | ok | 79 d | 0.6 s; newest count 202… | ODC Public Domain Dedication and License (PDDL) | Single-day counts taken a few times a year; the hourly dataset (137,710 rows) is the same survey. |
| [Miovision intersection counts](https://data.cambridgema.gov/d/jwtp-n65u) | City of Cambridge | near-real-time | ok | 5 d | newest bin 2026-11-29 2… | ODC Public Domain Dedication and License (PDDL) | Previous day, so basis is historical. One odd intersection name cannot be matched. |
| [Police crash log](https://data.cambridgema.gov/d/h6fp-bp8s) | Cambridge Police Department | historical | ok | 46 h | newest 2026-11-25; 8 s … | ODC Public Domain Dedication and License (PDDL) | At least 24 h old; hundred-block or intersection only, about 100 m; injuries and house numbers not published. |
| [Vision Zero crash records](https://data.boston.gov/dataset/vision-zero-crash-records) | City of Boston / Boston EMS | historical | ok | 34 d | 0.5 s; newest record 20… | ODC Public Domain Dedication and License (PDDL) | A month behind; coordinates rounded to about 100 m, times to the hour, mode only. Covers crashes with a public-safety response. |
| [Approved building permits](https://data.boston.gov/dataset/approved-building-permits) | City of Boston, Analyze Boston | near-real-time | ok | 3 d | about half a day; newes… | Open Data Commons PDDL | At least $100k, or new building/demolition, 14 days, 1-4 family homes excluded. Applicants and comments never requested. |
| [Article 80 development projects](https://data.boston.gov/dataset/article80-development-projects) | City of Boston, Analyze Boston | scheduled | ok | 32 d | 22 days | Open Data Commons PDDL | Dates are last filing or approval |
| [Cambridge development log](https://data.cambridgema.gov/d/wjwg-93qh) | Cambridge Community Development | scheduled | ok | 26 d | 320 ms | Open Data Commons PDDL | t is the dataset row update |
| [Cambridge new construction, alteration and demolition permits](https://data.cambridgema.gov/d/9qm7-wbdc) | City of Cambridge | near-real-time | ok | 10 d | 5.6 days | Open Data Commons PDDL | Alterations only if non-residential and at least $100k |
| [Somerville permits and licences](https://data.somervillema.gov/d/nneb-s3f7) | City of Somerville | near-real-time | ok | 2 d | 18 days (dataset update… | Public domain | Names, phones and descriptions never requested |
| [Earthquakes](https://earthquake.usgs.gov/fdsnws/event/1/) | USGS | live | ok | 18 h | 314 ms | US Government work, public domain | Small New England events appear hours later after review. |
| [Seismic stations](https://service.iris.edu/fdsnws/station/1/) | EarthScope/IRIS, New England Seismic Ne… | static | ok | 0 s | 0.34 to 0.56 s | open (as commonly published by the provider; terms not re-r… | Locations only, no waveforms. |
| [Tsunami messages](https://www.tsunami.gov/) | NOAA NTWC | live | ok | 16 h | 32 ms | US Government work, public domain | Event only when a warning, watch or advisory names this coast. That path has not been seen live. |
| [Weather balloons](https://github.com/projecthorus/sondehub-infra/wiki) | SondeHub | live | ok | 2 h | 456 ms | CC BY-SA 2.0 (as commonly published by the provider; terms … | Airborne around 11 and 23 UTC. Chatham no longer appears as a launch site. Receiver callsigns and positions dropped. |
| [IPAWS archived alerts](https://www.fema.gov/openfema-data-page/ipaws-archived-alerts-v1) | FEMA OpenFEMA | historical | ok | 11 d | newest national record … | US Government public domain | Names and descriptions in alerts are discarded; cancellations, tests and weather skipped |
| [Non-weather public alerts (AMBER, evacuation, hazmat, 911 outage)](https://www.weather.gov/documentation/services-web-api) | NOAA National Weather Service | live | ok | – | 138 ms | US Government public domain | Event type, area and times only: descriptions may name people. Weather alerts belong to the env domain. Populated path not seen live. |
| [Boston gasoline price](https://www.eia.gov/opendata/) | EIA | near-real-time | ok | 5 d | 16 to 29 s | US Government work, public domain | Weekly survey. |
| [New England generation mix](https://www.eia.gov/opendata/) | EIA-930 | near-real-time | ok | 11 h | 0.7 to 68 s, very uneven | US Government work, public domain | Half a day behind. Yields to isone-grid when that is configured. |
| [Alternative fuel stations: EV charging](https://developer.nlr.gov/docs/transportation/alt-fuel-stations-v1/nearest/) | U.S. DOE AFDC / National Laboratory of … | near-real-time | ok | 10 h | 1.7 s; records confirme… | U.S. government work, public domain; credit AFDC | Locations and equipment only, no live occupancy. |
| Arnold Arboretum events | Arnold Arboretum / The Events Calendar | scheduled | ok | 5 d | n/a | publisher terms | Unlocated unless the venue is in our list or the feed has coordinates |
| [Bentley University events](https://developer.localist.com/doc/api) | Bentley University / Localist | scheduled | ok | – | up to a few hours | publisher terms | Feed coordinates used; private, virtual, thesis and support-group entries dropped |
| Boch Center events | Boch Center / Carbonhouse | scheduled | ok | 0 s | n/a | published RSS | Run start and end rather than each performance |
| [Boston College events](https://developer.localist.com/doc/api) | Boston College / Localist | scheduled | ok | 54 min | up to a few hours | publisher terms | Feed coordinates used; private, virtual, thesis and support-group entries dropped |
| Boston Lyric Opera events | Boston Lyric Opera / The Events Calendar | scheduled | ok | 4 d | n/a | publisher terms | Unlocated unless the venue is in our list or the feed has coordinates |
| Boston Public Library events | BPL / BiblioCommons | scheduled | ok | 0 s | built 07:46 UTC same day | publisher terms | Recurring help desks, story times and classes filtered. gateway.bibliocommons.com JSON also answers 200. |
| Brookline calendar | Brookline / CivicPlus | scheduled | ok | 13 h | n/a | public record | Unlocated text addresses; HTML calendar and iCal answer 403 |
| [City of Boston events](https://www.boston.gov/events) | City of Boston | scheduled | ok | 48 min | 923 ms | City of Boston terms | Datetimes end in Z but are local time (handled). Address only. |
| City of Everett events | City of Everett / The Events Calendar | scheduled | ok | 44 h | 45 ms | publisher terms | Unlocated unless the venue is in our list or the feed has coordinates |
| Downtown Boston Alliance events | Downtown Boston Alliance / The Events C… | scheduled | ok | 4 d | n/a | publisher terms | Unlocated unless the venue is in our list or the feed has coordinates |
| Harvard Gazette calendar | Harvard University / Trumba | scheduled | ok | 0 s | n/a | publisher terms; robots allows all | No coordinates in the feed, only venue-list matches are published; capped at 1000 rows |
| Harvard Square Business Association events | Harvard Square Business Association / T… | scheduled | ok | 24 h | n/a | publisher terms | Unlocated unless the venue is in our list or the feed has coordinates |
| Kendall Square Association events | Kendall Square Association / The Events… | scheduled | ok | 4 d | n/a | publisher terms | Unlocated unless the venue is in our list or the feed has coordinates |
| Longy School of Music events | Longy School of Music / The Events Cale… | scheduled | ok | 3 d | 151 ms | publisher terms | Unlocated unless the venue is in our list or the feed has coordinates |
| Malden calendar | Malden / CivicPlus | scheduled | error | – | n/a | public record | Unlocated text addresses |
| [MIT events calendar](https://developer.localist.com/doc/api) | MIT / Localist | scheduled | ok | 3 h | 91 ms | publisher terms | Feed coordinates used; private, virtual, thesis and support-group entries dropped |
| Mount Auburn Cemetery events | Mount Auburn Cemetery / The Events Cale… | scheduled | ok | 44 d | 312 ms | publisher terms | Unlocated unless the venue is in our list or the feed has coordinates |
| New England Aquarium events | New England Aquarium / The Events Calen… | scheduled | ok | 15 d | n/a | publisher terms | Unlocated unless the venue is in our list or the feed has coordinates |
| [Northeastern events](https://developer.localist.com/doc/api) | Northeastern / Localist | scheduled | ok | 3 h | up to a few hours | publisher terms | Feed coordinates used; private, virtual, thesis and support-group entries dropped |
| Paul Revere House events | Paul Revere House / The Events Calendar | scheduled | ok | 4 d | n/a | publisher terms | Unlocated unless the venue is in our list or the feed has coordinates |
| Rose Kennedy Greenway events | Greenway Conservancy | scheduled | ok | 0 s | n/a | publisher terms | pubDate is the event start |
| SoWa Boston events | SoWa Boston / The Events Calendar | scheduled | stale | 267 d | n/a | publisher terms | Unlocated unless the venue is in our list or the feed has coordinates |
| [Special event licences](https://data.boston.gov/dataset/special-event-license-applications) | City of Boston, Analyze Boston | scheduled | ok | 3 d | 3 days | not specified | Dates without hours. No coordinates in the source: mapped only when the address is a known venue. Block parties and personal celebrations d… |
| The Sinclair events | The Sinclair / Carbonhouse | scheduled | ok | 17 d | n/a | published RSS | Date without hour |
| Tufts events | Tufts University / Trumba | scheduled | ok | 0 s | n/a | publisher terms; robots allows all | No coordinates in the feed, only venue-list matches are published; entries marked not open to the public dropped |
| [Harbor Islands, Cathleen Stone Island and Provincetown ferry timetables](https://www.nps.gov/subjects/developer/gtfs.htm) | National Park Service; Bay State Cruise… | scheduled | ok | 16 h | 369 ms | U.S. government work, public domain (NPS); Bay State feed p… | Positions are interpolated from the timetable (basis scheduled), never observed. NPS feeds ended 2026-10-13 and are republished each spring. |
| [MBTA ferries](https://api-v3.mbta.com/) | MBTA | live | – | – | – | MassDOT developer license | Handled by the transit domain (mbta-vehicles); listed so harbor coverage is complete. |
| [Campus network visibility](https://stat.ripe.net/docs/) | RIPEstat | near-real-time | ok | 7 h | 0.5 to 7.5 s; data up t… | RIPEstat terms | Updated every 8 h, so it will not catch short outages. |
| [Data centers and the cable landing at Lynn](https://www.peeringdb.com/apidocs/) | PeeringDB | static | ok | 14 d | 0.34 to 0.39 s | PeeringDB acceptable use | User-maintained. |
| [Internet outage signals](https://api.ioda.inetintel.cc.gatech.edu/v2/) | IODA, Georgia Tech | near-real-time | ok | 18 min | 1320 ms | copyright Georgia Tech, data license unclear | Responses carry "All Rights Reserved" and no data license was found. The related software is licensed for academic use. Get permission befo… |
| [Internet probes online](https://atlas.ripe.net/docs/apis/) | RIPE NCC | live | ok | 0 s | 130 ms | RIPE Atlas terms | Counts only: probe descriptions can identify volunteers, so they are not requested. |
| [One-time entertainment licences](https://data.boston.gov/dataset/one-time-entertainment-licenses) | City of Boston, Analyze Boston | near-real-time | ok | 4 d | 3 days | Open Data Commons PDDL | Licence period, not performance date. State-plane coordinates converted. |
| [Aids to navigation discrepancies](https://www.arcgis.com/home/item.html?id=1d781fdac3e84cce9258d0ab773a7a30) | U.S. Coast Guard | near-real-time | ok | 10 d | 0.25 s HTTP; records la… | U.S. government work, public domain | Lags the daily NAVCEN files by several days; used because it can be filtered by area (the NAVCEN files are 2 MB nationally). |
| [Charles River sailing flag](https://www.community-boating.org/) | Community Boating Inc. | live | ok | 0 s | 61 ms | No explicit license; public widget endpoint of the CBI home… | Undocumented but public and unauthenticated. No timestamp. Closed roughly November to March. |
| [Local Notices to Mariners (Maritime Safety Information)](https://www.navcen.uscg.gov/msi) | U.S. Coast Guard Navigation Center | near-real-time | ok | 45 h | 1-3 s per file; files 1… | U.S. government work, public domain | Files are the public downloads of the NAVCEN MSI map, not a versioned API. Names of organizers and phone numbers are dropped sentence by se… |
| [Right whale slow zones and seasonal speed areas](https://www.fisheries.noaa.gov/national/endangered-species-conservation/reducing-vessel-strikes-north-atlantic-right-whales) | NOAA Northeast Fisheries Science Center | near-real-time | ok | 17 h | 0.27-0.37 s HTTP; item … | U.S. government work, public domain | The feed carries an expiry but no trigger time, so t is when this server first saw the zone. |
| Arlington calendar | Town of Arlington | scheduled | ok | 23 h | 20 min | public record | No locations |
| [Boston City Council, School Committee, ZBA and board meetings](https://webapi.legistar.com/Help) | Legistar Web API | scheduled | ok | 23 h | 15 min | public record | Hearing rooms are often missing from the feed |
| [Public notices](https://www.boston.gov/public-notices) | City of Boston | scheduled | ok | 0 s | 937 ms | City of Boston terms | 25 newest only. datetime is true UTC here, unlike the events feed. Virtual meetings are unlocated. |
| [Somerville meetings](https://webapi.legistar.com/Help) | Legistar Web API | scheduled | ok | 21 h | 5 days | public record | Mostly virtual |
| [Zoning Board of Appeal tracker](https://data.boston.gov/dataset/zoning-board-of-appeal-tracker) | City of Boston, Analyze Boston | scheduled | ok | 2 d | same day | Open Data Commons PDDL | Counts per hearing date only; contact names not requested |
| [PhenoCam canopy cameras](https://phenocam.nau.edu/webcam/) | PhenoCam Network | near-real-time | ok | 5 d | 7.5 s list, 0.7 s image | open data, credit PhenoCam (as commonly published by the pr… | Camera list carries contact details, which are discarded. The list API can hang; it is cached for a week. |
| [Plant phenology](https://www.usanpn.org/data/web_services) | USA National Phenology Network | near-real-time | ok | 3 d | 2.0 to 2.2 s | open with citation (as commonly published by the provider; … | Sites may be gardens: rounded to 0.01 degree. |
| [Whales heard by buoys and gliders](https://robots4whales.whoi.edu/) | WHOI Robots4Whales | near-real-time | ok | 4 h | 0.13 to 2.9 s; newest c… | credit WHOI; terms not stated | Analyst-reviewed, so hours behind. The position is the hydrophone. Page markup may change. |
| [Wildlife seen in the last 48 h](https://api.inaturalist.org/v2/docs/) | iNaturalist | near-real-time | ok | 7 min | 727 ms | per observation, mostly CC BY-NC | People excluded by taxon. Positions rounded to 100 m, obscured ones to 0.1 degree and kept obscured. No observer names; photos only when CC… |
| Boston Restaurant Talk | Boston Restaurant Talk | near-real-time | ok | 17 h | hours | © author | Headline and link only. Crime, death and personal tragedy headlines are filtered out. Publisher terms page not found for some feeds; remove… |
| Cambridge Day | Cambridge Day | near-real-time | ok | 17 h | 42 ms | © Cambridge Day | Headline and link only. Crime, death and personal tragedy headlines are filtered out. Publisher terms page not found for some feeds; remove… |
| City of Boston news | City of Boston | near-real-time | ok | 42 min | 741 ms | City of Boston terms | Headline and link. Snow and parking emergencies promoted to alerts. |
| City of Somerville news | City of Somerville | near-real-time | ok | – | 39 days | City of Somerville | Feed has gone quiet |
| StreetsblogMASS | StreetsblogMASS | near-real-time | ok | 21 h | hours | © Streetsblog | Headline and link only. Crime, death and personal tragedy headlines are filtered out. Publisher terms page not found for some feeds; remove… |
| Universal Hub | Universal Hub | near-real-time | stale | 15 h | 15 min | © Adam Gaffin and posters | Headline and link only. Crime, death and personal tragedy headlines are filtered out. Publisher terms page not found for some feeds; remove… |
| WBUR news | WBUR news | near-real-time | ok | 21 h | 48 ms | © Trustees of Boston University | Headline and link only. Crime, death and personal tragedy headlines are filtered out. Publisher terms page not found for some feeds; remove… |
| [PortWatch daily port calls, Boston](https://portwatch.imf.org/) | International Monetary Fund / Universit… | historical | ok | 8 d | 10-22 s per query, abou… | IMF terms (https://www.imf.org/external/terms.htm, which re… | Cargo ships over a size threshold only; not cruise, tugs or ferries. Layer rejects ORDER BY. |
| [Boston Fire Department incident reporting](https://data.boston.gov/dataset/fire-incident-reporting) | City of Boston, Analyze Boston | historical | ok | 7 d | about 2-3 days | Open Data Commons PDDL | Addresses discarded; fire, hazard and technical rescue counts by ZIP. ZIP points derived from the mean of geocoded city permits. |
| [BPD crime incident reports](https://data.boston.gov/dataset/crime-incident-reports-august-2015-to-date-source-new-system) | City of Boston, Analyze Boston | historical | ok | 3 d | about 2 days | Open Data Commons PDDL | Only counts by police district over 7 days, over 24 h old. Property and traffic groups only: assault, sexual, domestic, juvenile, medical, … |
| [Cambridge daily police log](https://data.cambridgema.gov/d/3gki-wyrb) | Cambridge Police Department | historical | ok | 2 d | newest entry 9 days old… | Open Data Commons PDDL | Narratives are never requested; single city-wide weekly summary |
| [Somerville police crime reports](https://data.somervillema.gov/d/aghs-hqvg) | City of Somerville | historical | ok | 31 d | 32 days | Public domain (city open data) | Deliberately delayed by the city; block code only; one city-wide summary |
| [Gamma radiation, Boston](https://www.epa.gov/radnet) | EPA RadNet | near-real-time | ok | 72 min | 0.44 s (693 kB); readin… | US Government work, public domain | No published street position, so env radiation rather than a pin. |
| [Shortwave radio conditions](https://wspr.live/) | WSPR.live | live | ok | 3 min | 736 ms | free, volunteer service (as commonly published by the provi… | Totals only, no callsigns. |
| [Argo floats](https://erddap.ifremer.fr/erddap/) | Argo GDAC via Ifremer ERDDAP | near-real-time | ok | 6 h | 1.1 to 1.5 s | open, cite Argo (as commonly published by the provider; ter… | Surface about every 10 days; positions can be two weeks old. |
| [Boston Harbor PORTS current and wind](https://tidesandcurrents.noaa.gov/ports/) | NOAA CO-OPS | live | ok | 14 min | 63 ms | US Government work, public domain | Near-surface bin only. |
| [Boston Harbor tide](https://api.tidesandcurrents.noaa.gov/api/prod/) | NOAA CO-OPS | live | ok | 7 min | 48 ms | US Government work, public domain | Flood stages are published above station datum and converted with the MLLW datum (1.074 m). The station has no water thermometer; NDBC 4401… |
| [BuoyBarn: UMaine A01, Stone Living Lab, harbor gauges](https://buoybarn.neracoos.org/) | NERACOOS | live | ok | 11 min | 206 ms | open data with attribution (as commonly published by the pr… | Two unit labels are wrong (A01 current is cm/s, Rainsford temperature is C); corrected from the ERDDAP metadata. Its 44013 entry is stale, … |
| [Buoys and coastal stations](https://www.ndbc.noaa.gov/docs/) | NOAA NDBC | live | ok | 26 min | 1802 ms | US Government work, public domain | 44013 did not report visibility. BHBM3 and CSIM3 omitted as duplicates. |
| [Sea surface temperature](https://coastwatch.pfeg.noaa.gov/erddap/) | NASA JPL MUR via NOAA CoastWatch | near-real-time | ok | 31 h | 0.64 s | US Government work, public domain | Analysis, a day or more behind. |
| [Underwater gliders](https://gliders.ioos.us/) | IOOS Glider DAC | near-real-time | ok | 17 h | 73 ms | open with credit (as commonly published by the provider; te… | Several hours behind. |
| [Asteroid close approaches](https://ssd-api.jpl.nasa.gov/doc/cad.html) | NASA JPL CNEOS | scheduled | ok | 11 h | 0.36 to 0.64 s | US Government work, public domain | Sizes are a range inferred from brightness. |
| [Kp, aurora, flares, solar wind](https://www.swpc.noaa.gov/products) | NOAA SWPC | live | ok | 62 min | 62 ms | US Government work, public domain | Products now use objects instead of arrays of arrays; both shapes are handled. |
| [Moon, planets, meteor showers, eclipses](https://www.imo.net/) | Computed (Meeus; JPL approximate elemen… | scheduled | ok | 0 s | – | own computation | Moon 0.02 degree, planets a few arcminutes; planet magnitudes rough. |
| [Rocket launches visible from Boston](https://thespacedevs.com/llapi) | The Space Devs, Launch Library 2 | scheduled | ok | 26 h | 129 ms | attribution (as commonly published by the provider; terms n… | Visibility from Boston depends on an azimuth the feed does not give; text says so. |
| [Satellites above Boston and ISS/Tiangong/Hubble passes](https://celestrak.org/NORAD/documentation/gp-data-formats.php) | CelesTrak + local SGP4 | live | ok | 0 s | 0.46 to 3.8 s | free, credit CelesTrak (as commonly published by the provid… | Basis is estimated. Near-Earth orbits only. Elements refreshed every 6 h (limit 1 per 2 h). Reboosts shift passes by seconds to minutes unt… |
| [Boston College athletics calendar](https://bceagles.com/calendar) | Boston College / SIDEARM Sports | scheduled | ok | 0 s | 237 ms | published for calendar subscription | Schedules and final results, no live scores. |
| [Boston University athletics calendar](https://goterriers.com/calendar) | Boston University / SIDEARM Sports | scheduled | ok | 0 s | n/a | published for calendar subscription | Schedules and final results, no live scores. |
| [Harvard athletics calendar](https://gocrimson.com/calendar) | Harvard / SIDEARM Sports | scheduled | ok | 0 s | n/a | published for calendar subscription | Schedules and final results, no live scores. Intermittently returns a header-only file; the adapter retries. |
| [MIT athletics calendar](https://mitathletics.com/calendar) | MIT / SIDEARM Sports | scheduled | ok | 0 s | 186 ms | published for calendar subscription | Schedules and final results, no live scores. |
| [Northeastern athletics calendar](https://nuhuskies.com/calendar) | Northeastern / SIDEARM Sports | scheduled | ok | 0 s | n/a | published for calendar subscription | Schedules and final results, no live scores. |
| [TD Garden events (Bruins, Celtics, concerts)](https://www.tdgarden.com/events) | TD Garden / Carbonhouse | scheduled | ok | 0 s | 406 ms | published RSS | True UTC start times; no scores. Supplies the NHL/NBA home schedule without league feeds. |
| [Tufts athletics calendar](https://gotuftsjumbos.com/calendar) | Tufts / SIDEARM Sports | scheduled | ok | 0 s | n/a | published for calendar subscription | Schedules and final results, no live scores. |
| [UMass Boston athletics calendar](https://www.beaconsathletics.com/calendar) | UMass Boston / SIDEARM Sports | scheduled | ok | 0 s | 181 ms | published for calendar subscription | Schedules and final results, no live scores. |
| [Street sweeping calendar](https://data.cambridgema.gov/d/uvf3-2xt3) | City of Cambridge | scheduled | ok | 29 h | 6-8 s cold | ODC Public Domain Dedication and License (PDDL) | Dates only; posted hours are on street signs. Weather permitting. |
| [Street sweeping today](https://data.boston.gov/dataset/street-sweeping-schedules) | City of Boston | scheduled | ok | 7 h | 0.3 s | ODC Public Domain Dedication and License (PDDL) | Posted schedule, not sweeper positions. Holiday cancellations come from boston-city-status. Season dates (April-November, North End March-D… |
| [Census batch geocoder](https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html) | U.S. Census Bureau | static | – | – | 4.8 s for 4 addresses; … | U.S. government work, public domain | Helper used by boston-work-zones and cambridge-crash-log; results cached 60 days. |
| [Bluebikes GBFS](https://gbfs.bluebikes.com/gbfs/gbfs.json) | Bluebikes / Lyft | live | ok | 30 s | 2224 ms | Public GBFS feed; no licence stated in the feed, operator d… | Station-level counts only. Stations not yet installed are skipped. |
| [Brockton Area Transit static](https://www.ridebat.com/) | Brockton Area Transit | scheduled | – | – | 0.3 s HTTP | Public feed | Used with the live feed. |
| [MBTA live vehicles](https://api-v3.mbta.com/) | MBTA | live | ok | 2 s | 193 ms | MassDOT Developers License Agreement; attribution to MassDO… | Positions are unpredicted between reports. |
| [MBTA predictions (on demand)](https://api-v3.mbta.com/) | MBTA | live | – | – | – | MassDOT Developers License Agreement; attribution to MassDO… | Fetched only when a station is opened, not polled. |
| [MBTA service alerts and elevator/escalator outages](https://api-v3.mbta.com/docs/swagger/index.html) | MBTA | live | ok | 15 min | 62 ms | MassDOT Developers License Agreement; attribution to MassDO… | Some alerts are system-wide and have no coordinates. Street-stop coordinates are fetched at most 40 at a time and cached. |
| [MBTA stations](https://api-v3.mbta.com/) | MBTA | static | ok | 9 min | 0.5-1.5 s HTTP | MassDOT Developers License Agreement; attribution to MassDO… | Silver Line street stops are excluded. |
| [TransitMatters slow zones](https://dashboard.transitmatters.org/) | TransitMatters | near-real-time | ok | 6 h | 148 ms | MIT licensed code; data terms not stated; attribution given | Baseline-relative estimate. The backend API is not offered for third-party use; only this static file is read. |
| [University shuttles on Passio Go](https://www.transit.land/) | Passio Technologies | live | ok | 2 s | 39 ms | Listed as public feeds in Transitland; no licence stated | Harvard was empty at test time. Terms are not published; shut off if Passio objects. |
| Boston Water and Sewer Commission news | BWSC | near-real-time | ok | 16 d | 60 ms | public agency site | Ten items, titles only; breaks appear only when BWSC posts them |
| [ODIN real-time outages (county)](https://odin.ornl.gov/) | Oak Ridge National Laboratory / US DOE | near-real-time | ok | 5 h | 83 ms | No licence stated; public US DOE programme | County level. National Grid is the only utility reporting in eastern Massachusetts: no Eversource, so Boston proper is not covered. Happy p… |
| Curated venues | Living Boston | static | ok | 4 d | – | © OpenStreetMap contributors (ODbL) for coordinates | Disagreements over 120 m with prior estimates were reviewed individually; some entries resolve to a street address rather than the building… |
| [Open Waters AIS](https://openwaters.io/api/ais/) | Open Waters | live | ok | 0 s | 318 ms | Free personal use, beta, no SLA. Volunteer-receiver data CC… | Depends on volunteer receivers near the harbor; one station supplies most positions. Aids to navigation and base stations are dropped. Boat… |
| [Groundwater observation wells](https://www.bostongroundwater.org/) | Boston Groundwater Trust | near-real-time | ok | 21 h | 0.2 s | Published openly by the Trust; no reuse terms stated | The vertical datum is not stated in the service. A well's reading can be months old; its date is shown. |
| [MWRA sewer overflow notifications](https://www.mwra.com/harbor/html/cso_reporting.htm) | MWRA | near-real-time | ok | 8 d | 0.5 s | public notification | Public notice page, so markup may change. MWRA outfalls only; Boston, Cambridge, Chelsea and Somerville report separately. Volumes prelimin… |
| [Quabbin and Wachusett levels](https://www.mwra.com/your-water-system/reservoirs-watersheds/water-supply-demand) | MWRA | historical | ok | 33 d | 0.5 s | public information | First-of-month figures only. |
| [River flood categories and forecasts](https://api.water.noaa.gov/nwps/v1/docs/) | NOAA National Water Prediction Service | near-real-time | ok | 25 min | 291 ms | US Government work, public domain | Emits env rivers and flood events; gauges themselves come from usgs-water. Several gauges have no defined flood stages. |
| [Stream, reservoir and groundwater gauges](https://api.waterdata.usgs.gov/ogcapi/v0/) | USGS Water Data | near-real-time | ok | 8 min | 488 ms | US Government work, public domain | Provisional data. latest-continuous also returns long-dead series, which are filtered by age. |
| [48 h forecast and 10 day history](https://open-meteo.com/en/docs) | Open-Meteo + RCC-ACIS | scheduled | ok | 0 s | 198 ms | Open-Meteo CC BY 4.0 non-commercial; ACIS public | Forecast values are model output. ACIS reports M until the day closes; model fills those. |
| [Airport weather stations](https://aviationweather.gov/data/api/) | FAA/NWS via aviationweather.gov | live | ok | 16 min | 70 ms | US Government work, public domain | Ceiling stands in for a ceilometer feed; Logan's lidar/ceilometer raw data is not public. |
| [Current weather at Logan](https://www.weather.gov/documentation/services-web-api) | NWS + aviationweather.gov + Open-Meteo | live | ok | 12 min | 3924 ms | US Government work, public domain; Open-Meteo CC BY 4.0, no… | Newest of the two KBOS reports wins; Open-Meteo (HRRR and others) fills upper cloud, precipitation and snow depth. Ceilometer sees only the… |
| [Lightning strike density](https://nowcoast.noaa.gov/) | NOAA nowCOAST / OPC | near-real-time | ok | 25 min | 558 ms | US Government work, public domain | 8 km, 15 min density derived from NLDN and GLD360; metadata states it is appropriate for public distribution. The renderer smooths color ou… |
| [Local storm reports](https://mesonet.agron.iastate.edu/geojson/) | NWS Boston via IEM | near-real-time | ok | – | 174 ms | US Government work, public domain | Remarks pass through redact(). |
| [NEXRAD composite frames](https://mesonet.agron.iastate.edu/ogc/) | Iowa Environmental Mesonet | live | ok | 2 min | 125 ms | NOAA data public domain; IEM asks for credit (as commonly p… | Proxy WMS-T images for canvas use, or use the tiles. |
| [Volunteer rain and snow gauges](https://data.cocorahs.org/) | CoCoRaHS | near-real-time | ok | 2 h | 852 ms | free with credit (as commonly published by the provider; te… | Once a day around 7 am. Gauges are at homes: positions rounded to 0.01 degree. Served as text/html though it is JSON. |
| [Weather watches and warnings](https://www.weather.gov/documentation/services-web-api) | National Weather Service | live | ok | 5 h | 107 ms | US Government work, public domain | Civil and AMBER messages are excluded (civic domain). Polygon only when NWS issues one. Zone-only alerts have no position. |
| [OpenStreetMap edits in Boston](https://wiki.openstreetmap.org/wiki/API_v0.6) | OpenStreetMap | live | ok | 4 h | 432 ms | ODbL | Editor names dropped, comments redacted, large changesets skipped. |
| [Wikipedia articles about Boston places, recently edited](https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits) | Wikimedia | live | ok | 2 h | 98 ms | CC BY-SA 4.0 | Wikimedia gives 200 requests/min only to clients whose User-Agent carries contact details. Ours deliberately has none, so the adapter stays… |

## Baked into the city (29)

| Source | Provider | License | Result | Limitations |
|---|---|---|---|---|
| [Aerial imagery, 1990s to 2025](https://tiles.arcgis.com/tiles/hGdibHYSPO59RG1h/arcgis/rest/services/Massachusetts_Aerial_Imagery_2025/MapServer) | MassGIS | Credit MassGIS; the 2025 set says "No restriction… | 7 sets relayed: 1990s, 2001-03, 2008-09, 2015, 2021, 2023, 2025 | Tiles are labelled as plain bytes by the service, so the relay checks how each starts. |
| [Atlascope: georeferenced urban atlases](https://atlascope.org/) | Leventhal Map & Education Center at the… | No terms on the tiles; the atlases are catalogued… | 133 atlases listed for the area, 1798 to 1938, zoom 13 to 20 | Only the list is baked. Tiles stay with the Center and are relayed on request, then kept by the CDN for a month. One atlas with n… |
| [Boston 3D Buildings (Existing)](https://data.boston.gov/dataset/boston-3d-buildings-existing) | City of Boston Planning Department | PDDL (public domain) | 827 leaf nodes, 34.5 M vertices decoded; 116,173 models (115.6k buildings, 122 bridges) after de-duplication | Retaining walls omitted. A few models are stacked twice upstream. Layer dated September 2026. |
| [Boston Landmarks Commission landmarks](https://data.boston.gov/dataset/boston-landmarks-commission-blc-landmarks) | City of Boston Landmarks Commission | PDDL (public domain) | 196 landmarks (133 approved, 63 pending) on 909 parcels | Individual landmarks only; historic districts are not shown yet. |
| [Building energy reporting (BERDO), 2026 disclosure](https://data.boston.gov/dataset/building-emissions-reduction-and-disclosure-ordinance) | City of Boston Environment Department | PDDL (public domain) | 5,591 buildings listed; energy and emissions placed on 1,874 parcels | Calendar year 2025. About a third of listed buildings did not report; campuses report once for many buildings. |
| [Cambridge buildings with heights](https://github.com/cambridgegis/cambridgegis_data) | City of Cambridge GIS | Open data, attribution | 18,235 footprints read | Heights joined to Overture footprints by location |
| [Climate Ready Boston sea level rise flood extents](https://data.boston.gov/dataset/climate-ready-boston-sea-level-rise-inundation) | City of Boston Environment Department | PDDL (public domain) | Three layers used: a 1% yearly flood after 9, 21 and 36 inches of sea level rise, as outlines | Modelled. The shapes are thinned to about 3 m. Outlines only, not filled water. |
| [Electric power transmission lines](https://services1.arcgis.com/Hp6G80Pky0om7QvQ/arcgis/rest/services/Electric_Power_Transmission_Lines/FeatureServer/0) | HIFLD (U.S. Department of Homeland Secu… | No terms on the service; a federal compilation | 75 lines in the area (115, 230 and 345 kV), 32 of them underground | Frozen in 2023. Distribution lines are not published by anyone. |
| [Historic high water line (tidelands)](https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/tidelands_juris/FeatureServer/5) | MassGIS, Office of Coastal Zone Managem… | Credit MassGIS and CZM; no reuse terms stated | 3,927 lines in the area, drawn as the shoreline before the land was filled | Drawn from historical plans; the made land is the ground between this line and today's shore. |
| [Inventory of Historic and Archaeological Assets (MACRIS)](https://mhc-macris.net/) | Massachusetts Historical Commission, vi… | Published by MassGIS with credit to the Massachus… | 58,298 points in the area; 9,600 Boston parcels carry a name, date, style or maker | Points are joined to the parcel they fall in. The inventory says it is not a substitute for regulatory review. |
| [MBTA GTFS (static)](https://github.com/mbta/gtfs-documentation) | MBTA | MassDOT developers license agreement | 146 bus routes read | Baked; re-run tools/bake/shapes.py after service changes |
| [Microsoft building footprints](https://github.com/microsoft/GlobalMLBuildingFootprints) | Microsoft | ODbL | Present inside Overture (11,153 local footprints) | Used through Overture |
| [Neighborhood boundaries](https://data.boston.gov/dataset/bpda-neighborhood-boundaries) | City of Boston Planning Department | PDDL | Read | Planning boundaries; residents may draw them differently |
| [New England electrical transmission substations](https://services1.arcgis.com/7iJyYTjCtKsZS1LR/arcgis/rest/services/New_England_Electrical_Transmission_Substations/FeatureServer/2) | NOAA Coastal Services Center, via Massa… | No terms stated | 19 substations in the area | Transmission level only. |
| [OpenStreetMap (Geofabrik Massachusetts extract)](https://download.geofabrik.de/north-america/us/massachusetts.html) | OpenStreetMap contributors / Geofabrik | ODbL 1.0, attribution required | 312 MB in under 3 min; parsed with pyosmium | Sidewalk widths and lane counts are inferred where untagged |
| [Overture Maps base: water](https://docs.overturemaps.org/guides/base/) | Overture Maps Foundation | ODbL 1.0 | 5 ocean polygons and 2,600+ inland read | Inland water in use comes from OSM directly |
| [Overture Maps buildings](https://docs.overturemaps.org/guides/buildings/) | Overture Maps Foundation | ODbL 1.0 | 815,808 footprints; only 2.3% carry a height, so LiDAR supplies it | Heights where untagged come from LiDAR or an estimate |
| [Parcels 2026](https://data.boston.gov/dataset/parcels-2025) | City of Boston Assessing | PDDL (public domain) | 98,451 polygons, read in 50 pages | Joins a building to its record by the middle of the building's box. |
| [Parcels with wood pilings](https://www.bostongroundwater.org/) | Boston Groundwater Trust | Published openly by the Trust; no reuse terms sta… | 1,603 lots recorded with wood foundations, drawn as outlines | 13,481 of the layer's 15,676 lots have no foundation recorded, so absence means unknown. |
| [Property Assessment FY2026](https://data.boston.gov/dataset/property-assessment) | City of Boston Assessing | PDDL (public domain) | 184,552 rows on 98,427 parcels; a record reaches 116,143 buildings, 110,871 with a year built | Kept by parcel, so outbuildings share the main building's record. Years before 1940 are often round guesses. The owner's mailing … |
| [Streetlight locations](https://data.boston.gov/dataset/streetlight-locations) | City of Boston | PDDL | 74,065 lamps read | Outside Boston, lamp light is drawn along roads and is representative |
| [Terrain Tiles (Terrarium)](https://registry.opendata.aws/terrain-tiles/) | Mapzen / AWS Open Data | Open, attribution required | z13 read; mean difference from LiDAR 0.95 m where both exist | Coarser; used only where LiDAR has gaps |
| [USGS 3DEP LiDAR ground elevation](https://planetarycomputer.microsoft.com/dataset/3dep-lidar-dtm-native) | USGS via Microsoft Planetary Computer | Public domain | 36 tiles read | Resampled to 31 m nodes and lightly smoothed |
| [USGS 3DEP LiDAR height above ground, 2 m](https://planetarycomputer.microsoft.com/dataset/3dep-lidar-hag) | USGS via Microsoft Planetary Computer | Public domain | 36 tiles read; supplies building heights, tree canopy positions and bridge deck heights | Flown 2013-14: newer buildings and trees are missing or outdated outside Boston and Cambridge |
| [MBTA route shapes](https://api-v3.mbta.com/) | MBTA | MassDOT Developers License Agreement; attribution… | 49 canonical shapes written to data/transit-shapes.json (446 kB) | Near-duplicate patterns removed; rerun after each schedule change with _shapes.ts. |
| [Boston 3D Buildings (Development Projects)](https://www.bostonplans.org/3d-data-maps/3d-smart-model/3d-data-download) | City of Boston Planning Department | No licence on the item; its sibling, the existing-buildings model, is PDDL. Described as for visualization purposes only | 344 models after de-duplication: 251 board approved, 93 under construction; 784,000 triangles | Shown among today's buildings, including any they will replace. Massing only: no materials. A project that is cancelled stays until the City removes it. |
| [National Park Service tours of Boston](https://www.nps.gov/subjects/developer/api-documentation.htm) | National Park Service | Park Service material is generally in the public domain (nps.gov/aboutus/disclaimer.htm) | 7 tours kept (two translations and three repeats left out), 80 stops, 70 with narration | Narration and pictures are relayed from nps.gov on request, not copied. One tour, the Charlestown Navy Yard, has no narration. Stops are joined by straight lines, not the walking route. |
| [Wikidata: places with an article or a picture](https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service) | Wikimedia Foundation | CC0 | 9,237 items with coordinates in the area; 5,727 with an English article or a picture; 837 structures placed on a Boston lot | Only buildings and other structures are joined to lots, and one to a lot. A place on a lot it does not stand on gets the wrong building. |
| [Wikipedia article summaries and Wikimedia Commons pictures](https://en.wikipedia.org/api/rest_v1/) | Wikimedia Foundation and its contributors | Text CC BY-SA 4.0; pictures under each file's own licence, shown with its maker | Fetched one at a time when a card is opened, for items the records name, and kept a day | English only. A picture's credit is what Commons records, which is sometimes a user name. |

## Verified, not integrated (73)

| Source | Provider | Tested | Why |
|---|---|---|---|
| [Boston 311 (Analyze Boston extract)](https://data.boston.gov/dataset/311-service-requests) | City of Boston, Analyze Boston | 2026-11-30: HTTP 200; new-system table live | Superseded by Open311; also holds closure comments and photos we do not want |
| [AWC SIGMET JSON](https://aviationweather.gov/data/api/) | NWS Aviation Weather Center | 2026-11-30: HTTP 200, 1.5 kB | Regional hazards overlap with the environment domain alerts. |
| [clowd.io D-ATIS](https://datis.clowd.io/) | clowd.io | 2026-11-30: HTTP 200 in 0.41 s, identical text to atis.info (redirects there) | Duplicate of atis.info; kept as a possible fallback. |
| [FAA airport events JSON](https://nasstatus.faa.gov/) | FAA ATCSCC | 2026-11-30: HTTP 200 in 0.13 s, 7 airports, BOS not present | Runway configuration appears only for airports with an active event; XML feed used instead. |
| [FAA runways (ArcGIS)](https://adds-faa.opendata.arcgis.com/) | FAA | 2026-11-30: Service listing HTTP 200; OurAirports geometry used instead | Not queried in detail. |
| [FAA UAS facility maps](https://udds-faa.opendata.arcgis.com/) | FAA | 2026-11-30: HTTP 200, Boston query returned features | Static drone ceilings; not mapped yet. Live drones (Remote ID/UTM) have no public feed. |
| [OpenSky Network states](https://openskynetwork.github.io/opensky-api/rest.html) | OpenSky Network | 2026-11-30: HTTP 200 in 0.45 s, 8 kB, X-Rate-Limit-Remaining 398 | Too few credits for continuous polling; no owner or LADD data, so it cannot be privacy-filtered. |
| [SondeHub radiosondes](https://v2.sondehub.org/) | SondeHub | 2026-11-30: HTTP 200, empty list for a 300 km radius over the last 3 h | No balloon in range at test; may be covered by the science domain. |
| Bridge inventory | MassDOT | 2026-11-30: HTTP 200, 8,463 structures | Static; no closure status. |
| [Drawbridge operation regulations, 33 CFR 117](https://www.ecfr.gov/developers/documentation/api/v1) | Office of the Federal Register | 2026-11-30: HTTP 406 without compression (endpoint requires Accept-Encoding); reachable | Legal opening rules, not bridge state. |
| [CAMNET haze cameras, Boston and Blue Hill](https://hazecam.net/) | NESCAUM | 2026-11-30: HTTP 200 image/jpeg 99 kB, Last-Modified 20:16 GMT at 20:29 | Not shown: embedding is not expressly allowed. Ask NESCAUM. |
| [CityScore](https://data.boston.gov/dataset/cityscore) | City of Boston, Analyze Boston | 2026-11-30: HTTP 200; last calculated 2026-11-13 | Good panel material if refreshed more often |
| Boston Marathon and Patriots Day closures | City of Boston OEM | 2026-11-30: HTTP 200, last modified 2026-04-06 | Worth an adapter each April. |
| [Work zone feed registry](https://data.transportation.gov/d/69qe-yiui) | U.S. DOT | 2026-11-30: HTTP 200; one Massachusetts entry: massdot__cwz, active, key required, added 2026-03-30 | Directory only. |
| [Bicycle and pedestrian counts](https://data.somervillema.gov/d/qu9x-4xq5) | City of Somerville | 2026-11-30: HTTP 200, 2025 counts | Two hours a year per site. |
| [Traffic count stations and AADT](https://mhd.ms2soft.com/) | MassDOT | 2026-11-30: Map service HTTP 200; the MS2 viewer answers 403 to automated clients | Annual averages; could weight simulated traffic at build time. |
| [IMPACT crash portal](https://apps.impact.dot.state.ma.us/cdp/home) | MassDOT | 2026-11-30: HTTP 200, service folder lists closed-year layers | Not near-real-time; city sources preferred. |
| [Police crash data](https://data.somervillema.gov/d/mtik-28va) | City of Somerville | 2026-11-30: HTTP 200, newest sampled crash 2026-10-29 | Exact addresses and injury fields; would need heavy generalization. |
| [After hours construction](https://data.boston.gov/dataset/after-hours-construction) | City of Boston, Analyze Boston | 2026-11-30: HTTP 200 | Addresses without coordinates, and visible date errors (start 2202, end before start) |
| Cambridge excavation, crane, dumpster, tent, sign, temporary food, food truck permits | City of Cambridge | 2026-11-30: HTTP 200 for excavation, crane, tent, temporary food and food truck sets | Street works belong to the roads domain; others add little |
| [Weston Observatory](https://www.bc.edu/content/bc-web/schools/mcas/sites/weston-observatory.html) | Boston College | 2026-11-30: HTTP 200 page | No feed; its station is in seismographs. |
| FEMA disaster declarations | FEMA OpenFEMA | 2026-11-30: HTTP 200 | Rarely relevant to a live view |
| City of Boston EV charging locations | City of Boston | 2026-11-30: HTTP 200, municipal lots with installed and planned ports, modified 2026-10-08 | Covered by afdc-ev for installed ports. |
| MassDOT EV stations | MassDOT | 2026-11-30: HTTP 200, 3,372 rows | Derived from AFDC. |
| [Boston Harbor City Cruises](https://citycruises.com/boston) | City Experiences | 2026-11-30: Site HTTP 200 in 1.1 s; no machine-readable timetable. Harbor Islands service is covered by the NPS GTFS | Whale-watch and sightseeing trips not covered. |
| [Seaport Ferry (North Station-Fan Pier)](https://seaportferry.com/) | Seaport TMA | 2026-11-30: Site HTTP 200 in 2.1 s; no feed. A community project reads its boats from aprs.fi, whose terms do not allow backgroun… | No open feed. |
| [Boston Buildings with Roof Breaks](https://data.boston.gov/dataset/boston-buildings-with-roof-breaks) | City of Boston Planning Department | 2026-11-30: Service metadata 200; layer 0 returned 404. GeoJSON/SHP download exists | Superseded by the 3D model for this project |
| [Boston park and street trees](https://data.boston.gov/dataset/bprd-trees) | Boston Parks and Recreation | 2026-11-30: Catalog verified; not downloaded | Candidate: real species for street trees |
| [BPDA 3D tile downloads](https://www.bostonplans.org/3d-data-maps/3d-smart-model/3d-data-download) | City of Boston Planning Department | 2026-11-30: Page 200; tile grid zip 200 (3.8 MB) | Same content as the scene layer, which is easier to automate |
| [USGS LiDAR MA Central Eastern 2021](https://registry.opendata.aws/usgs-lidar/) | USGS | 2026-11-30: Bucket prefixes list 200 | Best upgrade available for suburban heights and trees; needs a point-cloud step |
| [Broadcast Notices to Mariners, Sector Boston](https://www.navcen.uscg.gov/subscribe-email-rss-feeds) | U.S. Coast Guard Navigation Center | 2026-11-30: Search page HTTP 200 in 3.8 s; a guessed GovDelivery topic feed returned 404 and LNM XML paths return 403 | Form-based; the same information reaches uscg-msi within 15 minutes. |
| [BirdCast migration](https://birdcast.org/) | Cornell Lab | 2026-11-30: HTTP 200 dashboard page | Seasonal (ended in mid November), no documented API. |
| [Whale Alert](https://whalealert.org/) | IFAW and partners | 2026-11-30: HTTP 200, redirects to an IFAW page | App only. |
| Banker & Tradesman | Banker & Tradesman | 2026-11-30: HTTP 200 | Paywalled real estate news |
| Massachusetts Film Office feed | Massachusetts Film Office feed | 2026-11-30: HTTP 200 | Industry news, no shoot locations |
| [Parking meters](https://data.boston.gov/dataset/parking-meters) | City of Boston | 2026-11-30: Catalog entry updated 2026-11-08, PDDL | Locations and rates only; no occupancy feed exists. Whether meters run today is in boston-city-status. |
| [FCC license and tower downloads](https://www.fcc.gov/uls/transactions/daily-weekly) | FCC | 2026-11-30: data.fcc.gov listing HTTP 200; www.fcc.gov page HTTP 403 access denied, left alone | Large national files, better baked at build time. |
| [OpenCelliD](https://opencellid.org/) | Unwired Labs | 2026-11-30: HTTP 200 site | Needs a token; CC BY-SA. |
| [PSK Reporter](https://pskreporter.info/pskdev.html) | PSK Reporter | 2026-11-30: HTTP 200 | Identifies licensed individuals by callsign; WSPR totals cover it. |
| [Marine forecast](https://open-meteo.com/en/docs/marine-weather-api) | Open-Meteo | 2026-11-30: HTTP 200; wave height, period and SST | Model. Buoys preferred. |
| [NERACOOS ERDDAP](https://data.neracoos.org/erddap/) | NERACOOS | 2026-11-30: HTTP 200 search and metadata; the old dataset id A01_met_all is 404 | Used here only to check units. |
| [Red tide / HAB](https://habhub.whoi.edu/) | WHOI HABhub | 2026-11-30: HTTP 200 web app; shellfish pages guessed on mass.gov were 404 | Off season; no documented feed located. |
| [UNOLS ship schedules](https://www.unols.org/) | UNOLS | 2026-11-30: HTTP 200 home; guessed schedule path 404 | No feed found. |
| [Fireballs](https://ssd-api.jpl.nasa.gov/doc/fireball.html) | NASA JPL CNEOS | 2026-11-30: HTTP 200; newest Oct 4 | Weeks behind and rarely near Boston. |
| [Gamma-ray burst circulars](https://gcn.nasa.gov/) | NASA GCN | 2026-11-30: HTTP 200 | Not tied to place; skipped. |
| [NASA ISS trajectory](https://spotthestation.nasa.gov/trajectory_data.cfm) | NASA JSC | 2026-11-30: HTTP 200; created 17:26 UTC the same day | Used to validate SGP4. |
| [NASA NeoWs](https://api.nasa.gov/) | NASA | 2026-11-30: HTTP 200 with DEMO_KEY, 16 objects | Same data as CNEOS, with a key limit. |
| [Where the ISS at?](https://wheretheiss.at/w/developer) | wheretheiss.at | 2026-11-30: HTTP 200; agrees with local SGP4 to 0.001 degree | Cross-check only. |
| [Snow emergency parking and routes](https://data.boston.gov/dataset/snow-emergency-parking) | City of Boston | 2026-11-30: HTTP 200, 52 garages and lots | Static; relevant only while a snow emergency is in effect. |
| [Snow emergency status and tow routes](https://www.cambridgema.gov/snow) | City of Cambridge | 2026-11-30: Snow Center page HTTP 200; tow-route dataset updated 2026-11-25 | Status exists only as page text; no feed found, and guessing at it risks a false alarm. |
| Boston Athletic Association races | Boston Athletic Association races | 2026-11-30: HTTP 200 HTML; no calendar feed (BAA tribe endpoint 404) | Annual; licensed road events also show up in boston-special-events |
| Head of the Charles | Head of the Charles | 2026-11-30: HTTP 200 HTML; no calendar feed (BAA tribe endpoint 404) | Annual; licensed road events also show up in boston-special-events |
| Hockey East schedule | Hockey East | 2026-11-30: HTTP 200 HTML | School iCal feeds cover it |
| Toll gantries | MassDOT | 2026-11-30: Listed in the Roads folder; FeatureServer variant returns error 500 "extension not found"; MapServer HTTP 200, 27 rows | Static; a build-time concern. |
| [Massport and Logan Express schedules](https://mobilitydatabase.org/feeds/gtfs/mdb-441) | Massport | 2026-11-30: HTTP 200, 702 kB (HEAD); Logan Express static 310 kB 200 | Schedules only. No live Massport shuttle feed found. |
| [MBTA GTFS-realtime feeds](https://www.mbta.com/developers/gtfs-realtime) | MBTA | 2026-11-30: HTTP 200, 85 kB protobuf | Duplicates the v3 API. Useful fallback for vehicles if the API limit is ever hit. |
| [MBTA LAMP performance data](https://performancedata.mbta.com/) | MBTA | 2026-11-30: HTTP 200, 426 kB index; daily parquet for 2019-2026 | Parquet needs a decoder dependency, so it is not used live. |
| [MBTA monthly ridership by mode](https://mbta-massdot.opendata.arcgis.com/) | MassDOT | 2026-11-30: HTTP 200, features returned | Monthly totals; useful for context panels. |
| [MBTA open data portal datasets](https://mbta-massdot.opendata.arcgis.com/) | MassDOT | 2026-11-30: HTTP 200; services for ridership, headways and OTP listed | Historical aggregates. |
| [MWRTA static schedule](http://vc.mwrta.com/) | MetroWest RTA | 2026-11-30: HTTP 200, 348 kB; no live feed found | Schedule only; no live positions. |
| [Other Massachusetts RTA and coach schedules](https://mobilitydatabase.org/) | various via Trillium | 2026-11-30: Catalogue HTTP 200, 3.1 MB; lists LRTA, MVRTA, CATA, GATRA, P&B and others | Schedules only for most; live feeds found only for Passio agencies and MVRTA (key). |
| [Charles River flagging program](https://www.crwa.org/flagging-program) | Charles River Watershed Association | 2026-11-30: HTTP 200 description page; current flag colors were not in the HTML | Seasonal (summer). No data endpoint found. |
| [Blue Hill Observatory](https://bluehill.org/) | Blue Hill Observatory & Science Center | 2026-11-30: HTTP 200 page | No documented feed; permission needed before reuse. |
| [CWOP / MADIS](https://madis.ncep.noaa.gov/) | NOAA | 2026-11-30: HTTP 200 public directory listing | NetCDF needs a decoder; home stations. |
| [GOES-19 Lightning Mapper](https://registry.opendata.aws/noaa-goes/) | NOAA open data | 2026-11-30: HTTP 200; files present for the current hour | 20 s cadence, individual flashes and lawful, but NetCDF4/HDF5 needs a decoder dependency. |
| [IEM current ASOS values](https://mesonet.agron.iastate.edu/api/1/docs) | Iowa Environmental Mesonet | 2026-11-30: HTTP 200 | Same stations as asos, so not integrated. |
| [KHB35 broadcast text](https://www.weather.gov/nwr/) | National Weather Service | 2026-11-30: HTTP 200; the spoken NOAA Weather Radio script | Delightful, not integrated yet. |
| [MRMS precipitation rate GRIB2](https://mrms.ncep.noaa.gov/) | NOAA/NCEP | 2026-11-30: HTTP 200 directory listing | GRIB2 needs a decoder the project does not carry. |
| [NOAA MRMS radar WMS](https://opengeo.ncep.noaa.gov/) | NOAA/NCEP | 2026-11-30: HTTP 200 capabilities and GetMap; CORS * | Good fallback for the IEM composite. |
| [RainViewer radar tiles](https://www.rainviewer.com/api.html) | RainViewer | 2026-11-30: HTTP 200, 13 past frames, nowcast list empty; tiles send CORS * | Terms read: personal, educational and small community use only, attribution with link mandatory. IEM preferred. |
| [Snow analysis](https://www.nohrsc.noaa.gov/) | NOAA NOHRSC | 2026-11-30: HTTP 200 identify, returned the raster footprint | Snow depth already comes from CoCoRaHS, ACIS and Open-Meteo. |
| [OpenStreetMap minutely diffs](https://wiki.openstreetmap.org/wiki/Planet.osm/diffs) | OpenStreetMap | 2026-11-30: HTTP 200, one minute behind | Whole planet per minute; changesets suffice. |
| [Wikipedia page views](https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/) | Wikimedia | 2026-11-30: HTTP 200; daily views for Boston | Daily, a day behind. Shares the rate class above. |

## Restricted (68)

| Source | Provider | Tested | Why |
|---|---|---|---|
| [SeeClickFix API v2 (Cambridge, Malden, Medford, Salem, Winthrop, Randolph, Needham, Reading...)](https://dev.seeclickfix.com/) | SeeClickFix / CivicPlus | 2026-11-30: HTTP 200 in 2-3 s, 35,134 issues in the bounding box. /organizations answered 401 | Data licence requires prior contact for continuous reuse, and robots.txt excludes ClaudeBot entirely with a 15 s crawl delay for others. About five m… |
| OpenStreetMap artwork via Overpass | OpenStreetMap | 2026-11-30: 502; the reply says the endpoint is for human-operated tools and automated use should run its own server | Better taken from the baked OSM extract |
| [ADSB One API](https://adsb.one/) | ADSB One | 2026-11-30: HTTP 403 in 0.12 s (4.5 kB HTML page) | Refuses automated clients; not evaded. |
| [adsbdb callsign and aircraft lookup](https://www.adsbdb.com/) | adsbdb | 2026-11-30: HTTP 200 in 0.38 s with JFK-FLL route | README states the route data may not be republished. CC0 alternative used instead. |
| [airplanes.live API](https://airplanes.live/api-guide/) | airplanes.live | 2026-11-30: HTTP 403 in 0.09 s: asks callers to contact them with a project description | Access needs prior contact; not pursued. |
| [FAA NOTAM API](https://api.faa.gov/) | FAA | 2026-11-30: HTTP 401 in 0.18 s without credentials | Not integrated: a credentialled adapter could be added later. |
| [hexdb.io routes and aircraft](https://hexdb.io/) | hexdb.io | 2026-11-30: HTTP 200 in 0.31 s | Terms exclude free use in a public-facing app. |
| [Massport flight status and wait times](https://www.massport.com/logan-airport/flights/flight-status) | Massport | 2026-11-30: HTTP 200 with a 1 kB bot-challenge page | Behind a bot wall, no public feed found; not evaded. |
| [Planespotters photo API](https://www.planespotters.net/photo/api) | Planespotters.net | 2026-11-30: HTTP 403: User-Agent must include a contact URL or email | Project rules forbid contact details in requests. |
| [FAA WeatherCams API](https://weathercams.faa.gov/) | FAA | 2026-11-30: HTTP 401 Unauthorized on /api/sites and /api/summary | The site uses its own token, which was not extracted. |
| [Traffic cameras](https://www.mass.gov/info-details/highway-data-for-developers) | MassDOT via TrafficLand | 2026-11-30: TrafficLand API root HTTP 404; access is arranged by email | No images may be used without it. |
| Massport news and projects | Massport | 2026-11-30: 1 kB bot-wall interstitial | Bot protection; not bypassed |
| ISO New England website widget feed | ISO New England | 2026-11-30: HTTP 200 for fuel mix, keyless | Undocumented internal endpoint. Terms read: content is copyrighted and non-personal use may infringe; they direct users to the registered web service… |
| Bandsintown | Bandsintown | 2026-11-30: 403 not authorized | Artist-scoped API by agreement, to our knowledge |
| Boston Book Festival | Boston Book Festival | 2026-11-30: 403 | Bot walls and login requirements are not bypassed |
| Boston Harbor Islands | Boston Harbor Islands | 2026-11-30: 403 | Bot walls and login requirements are not bypassed |
| Brandeis | Brandeis | 2026-11-30: 403 | Bot walls and login requirements are not bypassed |
| Eventbrite | Eventbrite | 2026-11-30: 404 | Public event search no longer offered, to our knowledge |
| Handel and Haydn Society | Handel and Haydn Society | 2026-11-30: 401 | Bot walls and login requirements are not bypassed |
| Harvard Book Store | Harvard Book Store | 2026-11-30: 403 bot wall | Bot walls and login requirements are not bypassed |
| harvard.edu Events Calendar | harvard.edu Events Calendar | 2026-11-30: 401 rest_login_required | Bot walls and login requirements are not bypassed |
| Isabella Stewart Gardner Museum | Isabella Stewart Gardner Museum | 2026-11-30: 403 bot wall | Bot walls and login requirements are not bypassed |
| JamBase | JamBase | 2026-11-30: 400 missing_api_key | Paid API, to our knowledge |
| JFK Library | JFK Library | 2026-11-30: 403 bot wall | Bot walls and login requirements are not bypassed |
| Meetup | Meetup | 2026-11-30: 404 | Paid GraphQL API only, to our knowledge |
| MIT Museum | MIT Museum | 2026-11-30: 429 | Bot walls and login requirements are not bypassed |
| New England Conservatory | New England Conservatory | 2026-11-30: 403 bot wall; tribe route 404 | Bot walls and login requirements are not bypassed |
| Porter Square Books | Porter Square Books | 2026-11-30: 403 bot wall | Bot walls and login requirements are not bypassed |
| Songkick | Songkick | 2026-11-30: 401 invalid or missing apikey | Key programme closed to new applicants, to our knowledge |
| USDA local food directory | USDA local food directory | 2026-11-30: 403 without key | Bot walls and login requirements are not bypassed |
| [Downdetector](https://downdetector.com/) | Ookla | 2026-11-30: HTTP 403 with a browser challenge; not attempted further | Paid enterprise API only. |
| [OCEARCH shark tracker](https://www.ocearch.org/tracker/) | OCEARCH | 2026-11-30: HTTP 200 web app | No published API or reuse terms, so the app backend was not used. |
| Bay State Banner | Bay State Banner | 2026-11-30: 403 bot wall | Not bypassed |
| boston.com RSS | boston.com RSS | 2026-11-30: HTTP 200 | Terms name RSS as covered and prohibit collecting content by automated means |
| Eater Boston RSS | Eater Boston RSS | 2026-11-30: HTTP 200, newest item 12 days old | Vox Media terms prohibit robots, scrapers and automated monitoring |
| [Logan parking availability](https://www.massport.com/logan-airport/parking) | Massport | 2026-11-30: HTTP 200, Incapsula bot challenge with NOINDEX, NOFOLLOW | Bot wall respected. |
| [Conley Container Terminal vessel schedule](https://www.massport.com/conley-terminal) | Massport | 2026-11-30: HTTP 200, Incapsula bot challenge | Same wall. No open berth schedule found elsewhere. |
| [CruiseMapper and CruiseDig port calendars](https://www.cruisemapper.com/ports/boston-port-101) | CruiseMapper / CruiseDig | 2026-11-30: robots.txt read on both (200): JSON, API and search paths disallowed | Third-party compilations; copying their calendars is not a licensed use. |
| [Flynn Cruiseport Boston ship schedule](https://www.massport.com/flynn-cruiseport) | Massport | 2026-11-30: HTTP 200 but the body is an Incapsula bot challenge with NOINDEX, NOFOLLOW | Protected by a bot wall, not bypassed. The season had ended by late November (123 calls in 2026, per Seatrade). |
| [OpenRadiation](https://www.openradiation.org/) | OpenRadiation | 2026-11-30: HTTP 400: apiKey required | Needs an account key. |
| [Amateur repeaters](https://www.repeaterbook.com/wiki/doku.php?id=api) | RepeaterBook | 2026-11-30: HTTP 401 auth_missing | Authorized applications only. |
| [KiwiSDR receivers](http://kiwisdr.com/) | KiwiSDR | 2026-11-30: HTTP 200 but the list is behind a captcha, which was left alone. A third-party mirror made for one map (rx.linkfanel.… | Receivers are in private homes. |
| ESPN site API | ESPN / Disney | 2026-11-30: HTTP 200 for team schedules and single-day scoreboards; 400 for date ranges | Undocumented and expressly prohibited; not integrated. Test requests were made before the terms were read. |
| MLB Stats API (Red Sox) | MLB Advanced Media | 2026-11-30: HTTP 200 in 0.2 s (research, before terms were read); adapter verified offline against the saved response | Terms restrict automated use, so it is off by default. Undecided start times are flagged startTimeTBD with a placeholder hour, handled. |
| NBA stats and CDN | NBA | 2026-11-30: 403 Access Denied from cdn.nba.com; stats.nba.com timed out | Bot wall; not bypassed |
| NHL web API (Bruins) | NHL | 2026-11-30: HTTP 200 in 0.3 s (research, before terms were read); adapter verified offline against the saved response | Off by default. Schedule covered by td-garden-events. |
| PWHL Boston Fleet | PWHL / HockeyTech | 2026-11-30: HTTP 200 body "Client access denied" | Needs a client key embedded in their site; keys are not extracted. Home ice in Lowell is out of bounds anyway. |
| [GoTime travel times (third-party API)](https://www.mass.gov/info-details/highway-data-for-developers) | MassDOT | 2026-11-30: Access requires a form on the mass.gov page; no endpoint is published | Apply by hand if measured travel times are wanted. |
| [Mass511](https://mass511.com/) | MassDOT | 2026-11-30: HTTP 200: every path, including /developers/doc and /api/v2/get/event, returns the single-page app shell (v3.21.3). N… | The app's private backend was not called. |
| [MassDOT highway data for developers (page)](https://www.mass.gov/info-details/highway-data-for-developers) | MassDOT | 2026-11-30: HTTP 403 "Not allowed" to automated clients, confirmed with four requests to different mass.gov pages under a generic… | A person should open it in a browser for access forms. |
| [Waze for Cities](https://www.waze.com/wazeforcities) | Waze / Google | 2026-11-30: Partner endpoint requires agency credentials (probe returned 404) | Not open to individuals. |
| [Amtrak Track Your Train data](https://www.amtrak.com/track-your-train.html) | Amtrak | not tested | Not requested. Third-party libraries describe the payload as encrypted; reading it would mean key extraction, which project rules forbid. |
| [MVRTA GTFS-realtime (Swiftly)](https://www.transit.land/) | Merrimack Valley RTA | 2026-11-30: HTTP 401 without credentials | Outside the city bounds; key needs agency approval. |
| [TransLoc / RideSystems live vehicles](https://transloc.com/terms-of-use/) | TransLoc | 2026-11-30: HTTP 200 with vehicle positions for Boston College | Back end of the public map, not a published API. The site terms (read after the one test request) restrict copying and reuse; the separate Architect … |
| Eversource outage map | Eversource | 2026-11-30: HTTP 200 (redirect page only) | No documented public API; internal feeds not used |
| Kubra Storm Center JSON | Kubra | 2026-11-30: HTTP 401 on a placeholder centre id, so it does not prove the service requires auth | Undocumented, per-utility identifiers would have to be extracted from web apps |
| National Grid MA outage map | National Grid | 2026-11-30: HTTP 403 (bot wall) | Bot protection; not bypassed |
| PowerOutage.us | Bluefire Studios | 2026-11-30: HTTP 403 | Paid API only |
| [AIS-catcher community map](https://www.aiscatcher.org/) | AIS-catcher | 2026-11-30: Home, documentation and (404) terms pages read before its robots.txt was understood: it disallows every data path and… | A shared API is mentioned for builders but access and terms are not public. Not pursued. |
| [aprs.fi API (Seaport Ferry and other boats)](https://aprs.fi/page/api) | aprs.fi | 2026-11-30: Terms read (HTTP 200, 0.28 s): data may be requested only when an end user actively needs it; no preloading, no archi… | A server that polls in the background and records history cannot comply. |
| [Datalastic AIS API](https://datalastic.com/api-reference/) | Datalastic | 2026-11-30: HTTP 400 "Missing or malformed API Key", 0.45 s | Paid only. |
| [MarineTraffic API](https://servicedocs.marinetraffic.com/) | Kpler | 2026-11-30: API HTTP 400 INVALID KEY; website robots.txt HTTP 403 to automated clients | No free tier; scraping not permitted. |
| [Nationwide AIS (NAIS) real-time feed](https://www.navcen.uscg.gov/automatic-identification-system-overview) | U.S. Coast Guard | 2026-11-30: Request form is a public PDF (AIS_data_request_example.pdf); no public live endpoint exists | Not obtainable for this project. |
| [VesselFinder API](https://api.vesselfinder.com/docs/) | VesselFinder | 2026-11-30: Documentation found; site endpoint HTTP 400 | Paid only. |
| [aprs.fi](https://aprs.fi/page/api) | aprs.fi | 2026-11-30: web page answered with an interstitial bot check; not followed | API needs a personal key, and licensed amateurs are identified by callsign. |
| [Blitzortung](https://www.blitzortung.org/) | Blitzortung.org | 2026-11-30: HTTP 200 site; data feed deliberately not tried | Raw data is for participants and its use is restricted. |
| [Netatmo weather map](https://dev.netatmo.com/) | Netatmo | 2026-11-30: HTTP 400: access token missing | OAuth user token; home stations. |
| [Tempest stations](https://weatherflow.github.io/Tempest/api/) | WeatherFlow | 2026-11-30: HTTP 401 | Station owners only. |

## Unavailable (68)

| Source | Provider | Tested | Why |
|---|---|---|---|
| Boston public art dataset | City of Boston | 2026-11-30: No public art package in the CKAN list of 247; ArcGIS search found none | OSM is the alternative |
| [AviationAPI](https://docs.aviationapi.com/) | aviationapi.com | 2026-11-30: DNS lookup failed | Host no longer resolves. |
| [MyTSA confirmed wait times](https://www.tsa.gov/data/apis) | TSA | 2026-11-30: HTTP 403 Access Denied | Endpoint blocked; superseded by checkpoint_waittime. |
| [OpenSky callsign routes](https://openskynetwork.github.io/opensky-api/) | OpenSky Network | 2026-11-30: HTTP 404 | Endpoint no longer exists. |
| [Chelsea Street Bridge lift status](https://www.mass.gov/doc/august-15-presentation-in-english/download) | MassDOT | 2026-11-30: Searched MassDOT, MBTA, GitHub, ArcGIS: lifts are announced by social posts, T-Alerts and road signs; no machine-read… | MBTA Silver Line alerts (transit domain) are the best public proxy. |
| City traffic cameras | City of Boston | 2026-11-30: HTTP 404 on the old cityofboston.gov page and on boston.gov | Retired. |
| [University and museum webcams](https://bluehill.org/climate-weather/webcams/) | MIT Sailing, BU, UMass Boston, WHOI, Bl… | 2026-11-30: MIT Sailing still page 200 but no stable public still found; BU, UMass Boston, WHOI and MIT webcam pages 404; Blue Hi… | Nothing with both a stable still and permission. |
| Suburban municipal feeds | Newton, Quincy, Chelsea, Medford, Revere | 2026-11-30: Newton 403 (blocked); Quincy, Chelsea, Medford and Revere 404 on usual feed paths | No feeds found. |
| [Broadway Eco-Totem bicycle counter](https://data.cambridgema.gov/d/q8v9-mcfg) | City of Cambridge | 2026-11-30: HTTP 200 but newest row is 2024-06-30 23:45 | No longer updated; cambridge-traffic-counts has bicycles for the previous day. |
| [Eco-Counter public pages](https://www.eco-counter.com/) | Eco-Counter | 2026-11-30: eco-public.com connection failed; eco-visio API path 404 | Private, undocumented backend. |
| AlertBoston / Office of Emergency Management | City of Boston | 2026-11-30: 404 on /rss/emergency-alerts and /api/alerts | AlertBoston is subscriber push only; emergencies surface in boston-gov-news |
| MEMA news | Commonwealth of Massachusetts | 2026-11-30: HTML 200; every RSS path tried (rss/..., news/rss, feeds/alerts.json) returned 404 | No machine-readable feed found |
| ArtsBoston calendar | ArtsBoston calendar | 2026-11-30: 200 but HTML, no feed | No machine-readable event data found |
| Berklee | Berklee | 2026-11-30: HTML only | No machine-readable event data found |
| Boston film permits | Boston film permits | 2026-11-30: 404; no dataset found on Analyze Boston or ArcGIS Online | No machine-readable event data found |
| Boston Harbor Now | Boston Harbor Now | 2026-11-30: 404 no route | No machine-readable event data found |
| Boston Symphony Orchestra | Boston Symphony Orchestra | 2026-11-30: HTML only, no event JSON-LD, RSS 404 | No machine-readable event data found |
| Boston University calendar | Boston University calendar | 2026-11-30: 200 but HTML; the iCal path is 404 | No machine-readable event data found |
| Brattle Theatre | Brattle Theatre | 2026-11-30: 200, podcast posts rather than showtimes | No machine-readable event data found |
| Cambridge city calendar | Cambridge city calendar | 2026-11-30: HTML only | No machine-readable event data found |
| Cambridge Public Library (LibCal) | Cambridge Public Library (LibCal) | 2026-11-30: needs per-calendar ids; generic RSS/iCal rejected | No machine-readable event data found |
| Coolidge Corner Theatre | Coolidge Corner Theatre | 2026-11-30: 500 | No machine-readable event data found |
| Emerson | Emerson | 2026-11-30: HTML; LiveWhale JSON path not exposed | No machine-readable event data found |
| Esplanade Association | Esplanade Association | 2026-11-30: 404 no route | No machine-readable event data found |
| GBH events | GBH events | 2026-11-30: 200, empty channel | No machine-readable event data found |
| Hynes and BCEC calendar | Hynes and BCEC calendar | 2026-11-30: HTML only | No machine-readable event data found |
| ICA Boston WP REST | ICA Boston WP REST | 2026-11-30: 200, but event dates are not exposed (acf empty) | No machine-readable event data found |
| Mass Farmers Markets | Mass Farmers Markets | 2026-11-30: HTML only; mass.gov list page 404 | No machine-readable event data found |
| Museum of Fine Arts | Museum of Fine Arts | 2026-11-30: HTML only, no feed or JSON-LD events | No machine-readable event data found |
| Museum of Science | Museum of Science | 2026-11-30: HTML only | No machine-readable event data found |
| Somerville city calendar | Somerville city calendar | 2026-11-30: HTML; .ics 404 | No machine-readable event data found |
| Somerville Theatre WP REST | Somerville Theatre WP REST | 2026-11-30: 200, but performance dates are not exposed | No machine-readable event data found |
| The Boston Calendar | The Boston Calendar | 2026-11-30: 406; HTML only | No machine-readable event data found |
| The Wilbur | The Wilbur | 2026-11-30: 200, no event type exposed | No machine-readable event data found |
| WBUR CitySpace | WBUR CitySpace | 2026-11-30: 200 but articles from 2025, not events | No machine-readable event data found |
| [Salem Ferry timetable](https://www.salemferry.com) | City of Salem / operator | 2026-11-30: Site redirects to a third-party host that answers HTTP 403; no GTFS entry in the Mobility Database | No usable feed. |
| [NOAA GPS CORS](https://geodesy.noaa.gov/CORS/data.shtml) | NOAA NGS | 2026-11-30: HTTP 410: public distribution from this path ended Nov 1, 2026 | Replacement mechanisms not pursued. |
| Cambridge meetings (Legistar, IQM2) | municipality | 2026-11-30: Legistar 500 (not a client); IQM2 RSS returned an empty stub; city calendar is HTML only | No usable feed found |
| Chelsea calendar | municipality | 2026-11-30: 404 | No usable feed found |
| Medford calendar | municipality | 2026-11-30: 404 | No usable feed found |
| Newton calendar and Legistar | municipality | 2026-11-30: Legistar 500; calendar RSS empty (25 bytes) | No usable feed found |
| Planning Department / BPDA calendar | City of Boston | 2026-11-30: HTML 200; /rss/calendar and /api 404 | Board meetings come through Legistar |
| Quincy calendar | municipality | 2026-11-30: 404 | No usable feed found |
| Revere calendar | municipality | 2026-11-30: HTML only | No usable feed found |
| Watertown calendar | municipality | 2026-11-30: 404 | No usable feed found |
| [Sharktivity](https://atlanticwhiteshark.org/) | Atlantic White Shark Conservancy | 2026-11-30: TLS handshake failure; conservancy site HTTP 200 | App only, no public feed. |
| [WhaleMap](https://whalemap.org/) | Dalhousie / WHOI | 2026-11-30: TLS certificate chain could not be verified; verification was not bypassed. The dal.ca host reset the connection | Retry when the certificate is fixed. |
| Dorchester Reporter | Dorchester Reporter | 2026-11-30: 404 | No feed |
| GBH News RSS | GBH News RSS | 2026-11-30: 404 | No feed |
| Logan noise monitors | Massport | 2026-11-30: guessed host does not resolve | No open noise sensor feed was found for Boston. |
| Boston Harbor Pilots ship movements | Boston Pilots | 2026-11-30: Connection timed out after 25 s; bostonharborpilots.com does not resolve | No public movement feed found. |
| [uRADMonitor](https://www.uradmonitor.com/) | uRADMonitor | 2026-11-30: api host does not resolve from here; home page HTTP 200 | Account keys required. |
| [USNO Astronomical Applications API](https://aa.usno.navy.mil/data/api) | US Naval Observatory | 2026-11-30: connection reset on every attempt (5 URLs) | Replaced by local computation. |
| NCAA scoreboard JSON | NCAA | 2026-11-30: 404 NoSuchKey | Retired path |
| New England Revolution | MLS | 2026-11-30: 404 | Gillette Stadium (Foxborough) is outside our bounds |
| Road weather stations | MassDOT | 2026-11-30: HTTP 200 but last_edited_date 2022-12-10 on the record sampled and measurements null | Live publishing stopped. |
| RTTM travel-time feed | MassDOT | 2026-11-30: HTTP 500 {"Message":"An error has occurred."} after 21 s; sibling feeds fail the same way, RoadwayEvents path 404 | Host alive, backends dead. Replaced by GoTime. |
| [MBTA live facility status (parking)](https://api-v3.mbta.com/) | MBTA | 2026-11-30: Queried all 169 parking-area ids: HTTP 200 with zero rows | No garage occupancy is published through this endpoint. |
| [MBTA speed restrictions dashboard](https://www.mbta.com/speedrestrictions) | MBTA | 2026-11-30: No machine-readable feed found (search and services listing checked) | TransitMatters slow zones used as the machine-readable proxy. |
| [Other Passio agencies probed](https://www.transit.land/) | Passio Technologies | 2026-11-30: HTTP 404 for mwrta, mvrta, masco, longwood, northeastern, bu, brandeis, 128bc, ezride, massport, lrta, lowell, cata, … | These slugs were guessed and do not exist. Agencies may use other slugs or other vendors. |
| MEMA outage map | MEMA | 2026-11-30: connect timeout after 25 s; memamaps.mass.gov does not resolve | No API found |
| MWRA notices | MWRA | 2026-11-30: 404; news page is HTML only | No feed |
| [ArcGIS Online live AIS layers](https://www.arcgis.com/home/search.html?q=AIS%20vessel) | various | 2026-11-30: Search of recent public services: live AIS layers exist for Italian and Greek ports; none covers Massachusetts | No Boston coverage found. |
| [MarineCadastre AIS archive](https://hub.marinecadastre.gov/pages/vesseltraffic) | NOAA / BOEM | 2026-11-30: Former directory listings and a 2024 daily file: HTTP 404; marinecadastre.gov/accessais 200 (interactive app) | Archive only, a year or more behind, gigabytes per month. No live role. |
| [Beach water quality](https://www.mass.gov/info-details/interactive-beach-water-quality-dashboard) | Massachusetts DPH | 2026-11-30: page HTTP 200; ma-beaches.org does not resolve | Off season, embedded dashboard, no data feed found. |
| [MassDEP CSO data portal API](https://eeaonline.eea.state.ma.us/portal/dep/cso-data-portal/) | MassDEP | 2026-11-30: HTTP 500 Internal Server Error on three parameter combinations; not probed further | Unauthenticated backend of the public portal. Would add the municipal outfalls if it worked. |
| [Mystic River water quality flags](https://mysticriver.org/) | Mystic River Watershed Association | 2026-11-30: home page HTTP 200; /flag and /boston-harbor 404 | Seasonal; no endpoint found. |
| IEM MRMS tiles | Iowa Environmental Mesonet | 2026-11-30: connection reset after 29 s; layer name was a guess | Not pursued. |

## Rejected (37)

| Source | Provider | Tested | Why |
|---|---|---|---|
| [EPA AQS](https://aqs.epa.gov/aqsweb/documents/data_api.html) | EPA | 2026-11-30: HTTP 400 without a registered email and key | Months behind, and needs a personal email in every request. |
| [openSenseMap](https://docs.opensensemap.org/) | openSenseMap | 2026-11-30: HTTP 200; 1 box in bounds, last reading Nov 12 | Slow and empty here. |
| [Smart Citizen](https://developer.smartcitizen.me/) | Fab Lab Barcelona | 2026-11-30: HTTP 200; 16 kits in bounds, none reporting in the last 3 months | Stale here. |
| [adsb.lol routeset API](https://api.adsb.lol/docs) | adsb.lol | 2026-11-30: HTTP 201 with an empty body in 0.44 s | Counts against the small daily quota; same underlying data as vrs-standing-data. |
| CCTV camera inventory | MassDOT | 2026-11-30: HTTP 200: asset records with location, model and maintenance fields; no images | Equipment inventory adds nothing without pictures and is needlessly detailed about infrastructure. |
| [USGS HIVIS cameras](https://apps.usgs.gov/hivis/api/) | U.S. Geological Survey | 2026-11-30: HTTP 200, 1.4 MB. In bounds: two Needham highway cameras, last image 2025-05-10; Truro CoastCam last image 2024-11-23 | No current camera in Greater Boston. |
| [City alerts and news](https://www.somervillema.gov/alerts) | City of Somerville | 2026-11-30: rss.xml HTTP 200 but leads with weeks-old general news; alerts go out by Everbridge only; JSON:API disabled (404) | No machine-readable closures or snow status. |
| [Annual entertainment licences](https://data.boston.gov/dataset/entertainment-licenses-legacy) | City of Boston, Analyze Boston | 2026-11-30: Dataset metadata read from the CKAN API | Standing licences, no events |
| [Cannabis registry](https://data.boston.gov/dataset/cannabis-registry) | City of Boston, Analyze Boston | 2026-11-30: Dataset metadata read from the CKAN API | Static |
| [Capital plan](https://data.boston.gov/dataset/capital-budget) | City of Boston, Analyze Boston | 2026-11-30: Dataset metadata read from the CKAN API | No coordinates |
| [Food establishment inspections](https://data.boston.gov/dataset/food-establishment-inspections) | City of Boston, Analyze Boston | 2026-11-30: Dataset metadata read from the CKAN API | Not live enough to be interesting, reputational risk |
| mass.gov Drupal JSON:API | Commonwealth of Massachusetts | 2026-11-30: HTTP 200 (index) | Undocumented CMS default, no statement that it is a public service |
| [Moving truck permits](https://data.boston.gov/dataset/moving-truck-permits) | City of Boston, Analyze Boston | 2026-11-30: Dataset metadata read from the CKAN API | Private households |
| [Special one-day alcohol licences](https://data.boston.gov/dataset/special-one-day-alcohol-licenses) | City of Boston, Analyze Boston | 2026-11-30: Dataset metadata read from the CKAN API | Duplicates events; names and phones in rows |
| [Numina street sensors](https://data.boston.gov/dataset/numina-sensor-measurement-of-multimodal-activity-and-shared-streets) | City of Boston | 2026-11-30: Catalog lists files last updated 2021-05-21 | Ended pilot. |
| [Vision Zero fatality records](https://data.boston.gov/dataset/vision-zero-fatality-records) | City of Boston | 2026-11-30: Resource 92f18923 present, updated 2026-11-30; contents not fetched | Not appropriate for an ambient city display. |
| Missing children feed (Massachusetts) | NCMEC | 2026-11-30: HTTP 200, 5 kB | Names minors. Official AMBER alerts come through NWS instead. |
| Meet Boston events RSS | Meet Boston | 2026-11-30: HTTP 200, 30 items | Start date text only, no time or place; mostly open-ended attractions |
| [OpenFreeMap vector tiles](https://openfreemap.org/) | OpenFreeMap | 2026-11-30: TileJSON 200 in 85 ms | Not needed: the city is baked from source data |
| [GNSS station metadata](https://www.earthscope.org/) | EarthScope | 2026-11-30: HTTP 200; header only, no stations in bounds | Nothing here. |
| [NTP pool](https://www.ntppool.org/zone/us) | ntppool.org | 2026-11-30: HTTP 200 | No city-level data. |
| [Submarine cable map](https://www.submarinecablemap.com/) | TeleGeography | 2026-11-30: HTTP 200 | Share-alike, non-commercial data license; PeeringDB already gives the Lynn landing. |
| [GBIF occurrences](https://techdocs.gbif.org/) | GBIF | 2026-11-30: HTTP 200; 2775 records for November but none from the last 10 days | Aggregates iNaturalist with a lag. |
| [BPD field interrogation and observation](https://data.boston.gov/dataset/boston-police-department-fio) | City of Boston, Analyze Boston | 2026-11-30: Dataset listed on data.boston.gov | Records about individuals stopped by police |
| [BPD shootings](https://data.boston.gov/dataset/shootings) | City of Boston, Analyze Boston | 2026-11-30: Dataset listed on data.boston.gov | Victim-level records of violence |
| [BPD shots fired](https://data.boston.gov/dataset/shots-fired) | City of Boston, Analyze Boston | 2026-11-30: Dataset listed on data.boston.gov | Sensitive, district level only, adds nothing but alarm |
| Cambridge computer aided dispatch entries and medical events | City of Cambridge | 2026-11-30: Listed in catalog, updated 2026-11-15 | Includes medical calls; not appropriate |
| Somerville police CAD | City of Somerville | 2026-11-30: HTTP 200 | Includes needle recoveries, wellness checks and other sensitive calls |
| [Safecast radiation](https://api.safecast.org/) | Safecast | 2026-11-30: HTTP 200; newest Boston reading is from February 2025 | Stale here. |
| [WebSDR](http://websdr.org/) | websdr.org | 2026-11-30: HTTP 200 frameset | No feed. |
| [Rolling Deck to Repository cruises](https://www.rvdata.us/) | R2R / UNOLS | 2026-11-30: HTTP 200, but limit is ignored and it returns 24 MB | Archive after the cruise; current ship positions come from AIS. |
| [Open Notify ISS position](http://open-notify.org/) | open-notify.org | 2026-11-30: HTTP 200 but WRONG: placed the ISS near 24 N 27 W while CelesTrak elements, wheretheiss.at and NASA state vectors all… | Do not use. |
| [sunrise-sunset.org](https://sunrise-sunset.org/api) | sunrise-sunset.org | 2026-11-30: HTTP 200; agrees with NWS | Computed locally instead. |
| [TransitMatters dashboard API](https://github.com/transitmatters/t-performance-dash) | TransitMatters | 2026-11-30: HTTP 409 on a probe endpoint | Internal backend; static file used instead. |
| [Global Fishing Watch API](https://globalfishingwatch.org/our-apis/documentation) | Global Fishing Watch | 2026-11-30: HTTP 401 {"error":"invalid token"} without a token | Delayed by about three days and non-commercial; poor fit for a live harbor. |
| [USGS waterservices (legacy)](https://waterservices.usgs.gov/) | USGS | not tested | Not tested: being retired, replaced by api.waterdata.usgs.gov. |
| [Mastodon #boston](https://docs.joinmastodon.org/api/) | mastodon.social | 2026-11-30: HTTP 200 | People's posts: not published, for privacy. |
