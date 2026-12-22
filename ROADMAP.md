# Roadmap

## Highest value next

The direction is depth: Boston as complete a twin as public data allows.

- **Building records for the other 40 towns**, from the state's parcel files, and Boston's permit history back to 2010.
- **The city to come, further**: hide the buildings a project will replace, and let its models cast shadows.
- **More under the city**: sewer overflow notices (Cambridge, Chelsea, MWRA), depth to bedrock, and lines you can click.
- **Tours, further**: tours of our own from the new layers (the made land, the city to come, 1890 and now), routes that follow the
  streets, and a seat inside the vehicle on a ride along.
- **Subway stations as diagrams**, from the MBTA's stairs, escalators and passages.

Also worth doing:

1. **MassDOT work-zone and TomTom keys** (free). Highway work zones, incidents and observed speeds. Traffic density and the
   closure rules already consume them.
2. **2021 LiDAR** (USGS MA_CentralEastern, on AWS). Replaces 2013-14 heights and trees outside Boston.
3. **Power outages for Boston.** Nothing lawful and public covers Eversource today. ODIN carries National Grid only and is frozen.
4. **Permissions worth asking for:** Amtraker, Massport (cruise and Conley schedules, Logan parking), MassDOT GoTime and cameras,
   NHL and MLB feeds, adsb.fi for public hosting.

## Look

- Verify the renderer on Safari, Firefox and integrated GPUs. So far it has been seen in Chrome on Linux and Windows (Direct3D)
  with discrete GPUs, and on one phone.
- Anti-aliased ribbons for flight and vessel trails; they are one-pixel lines today.
- Ground in the reflection pass, so quays and parks mirror too, not only buildings, bridges, lamps and vessels.
- More landmark materials (Custom House clock, Fenway's wall, Bunker Hill Monument) and a few hand-made roofs.
- Temporal anti-aliasing would let the scene render at a lower internal resolution on very large displays.

## Depth

- 3D cars near the camera, following lanes across intersections.
- Real street-tree species (Boston and Cambridge publish them) for species-true autumn colour.
- Bathymetry under the harbor and tidal flats that dry at low water.
- Bespoke models for landmarks that the city model simplifies; stadium floodlights and crowds.
- Bus predictions, vehicle history ribbons, per-route pages.
- The time slider, further: years for the other towns, better dates than the assessor's for old buildings, and the streets and
  shoreline of the year, not only its buildings.
- Sound: an optional ambient mix driven by weather, harbor and traffic.

## Breadth

- BU, Berklee, MFA, ICA, BSO and Museum of Science calendars have no usable feed today; re-check periodically.
- The "verified, not integrated" table in cities/boston/DATA_SOURCES.md is the queue.
- GTFS-realtime for more regional operators if they publish it.

## Engineering

- WebGPU back end once it earns its place.
- Real-device testing on integrated GPUs, iOS and Android. Measured so far: a laptop RTX 3060 and phone emulation, plus one
  phone tried by hand.
- Accessibility: the feed, search and panels are keyboard reachable; the scene itself needs a described-list alternative.

## Known weaknesses

- Vehicles run one reporting interval behind reality (5 to 20 seconds for the MBTA), by design.
- Flight origin and destination come from community schedules and are sometimes wrong.
- Some venue coordinates are address-level and capacities are unverified.
- Cameras shared by link reopen the view but not the selected object.
- Adapters for paid or keyed services have not run against their live authenticated endpoints.
