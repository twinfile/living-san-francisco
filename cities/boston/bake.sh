#!/bin/sh
# Boston's own recipe: the City's official 3D model and USGS LiDAR, with OpenStreetMap and Overture around them.
# Run through `npm run bake` (tools/bake.sh), which sets ROOT, G (downloads) and OUT (tiles) and puts tools/bake on PYTHONPATH.
# Needs: uv (or python3.12 + pip), curl, ~3 GB disk, ~10 GB RAM, ~15 min.
set -e
: "${ROOT:?run this with: npm run bake}"; cd "$ROOT"; B=cities/boston/bake
mkdir -p "$G/osm" "$G/overture" "$G/i3s" "$G/hag" "$G/ras" "$G/misc" "$OUT" "$ROOT/data"
[ -x "$G/venv/bin/python" ] || { uv venv -q --python 3.12 "$G/venv"; uv pip install -q --python "$G/venv/bin/python" -r $B/requirements.txt; }
PY=$G/venv/bin/python
get() { [ -s "$2" ] || curl -fsSL --retry 3 -o "$2" "$1"; }
get https://download.geofabrik.de/north-america/us/massachusetts-latest.osm.pbf "$G/osm/ma.osm.pbf"
get https://raw.githubusercontent.com/cambridgegis/cambridgegis_data/main/Basemap/Buildings/BASEMAP_Buildings.geojson "$G/misc/cambridge_buildings.geojson"
get https://data.boston.gov/dataset/52b0fdad-4037-460c-9c92-290f5774ab2b/resource/c2fcc1e3-c38f-44ad-a0cf-e5ea2a6585b5/download/streetlight-locations.csv "$G/misc/streetlights.csv"
get https://data.boston.gov/dataset/bf1a7b50-4c72-4637-b0fa-11d632e3aff1/resource/e5849875-a6f6-4c9c-9d8a-5048b0fbd03e/download/boston_neighborhood_boundaries.geojson "$G/misc/hoods.geojson"
get https://cdn.mbta.com/MBTA_GTFS.zip "$G/misc/gtfs.zip"
[ -s "$G/overture/water.parquet" ] || "$PY" $B/fetch_overture.py "$G/overture"
[ -s "$G/i3s/nodes.json" ] || "$PY" $B/fetch_i3s.py "$G/i3s"
[ -n "$(ls "$G/hag" 2>/dev/null)" ] || "$PY" $B/fetch_hag.py "$G/hag"
[ -s "$G/osm/layers.pkl" ] || "$PY" $B/osm_extract.py "$G/osm/ma.osm.pbf" "$G/osm/layers.pkl"
[ -s "$G/i3s_tiles.pkl" ] || "$PY" $B/i3s_split.py "$G/i3s" "$G/i3s_tiles.pkl"
[ -s "$G/ras/dtm10f.npy" ] || { "$PY" $B/rasters.py "$G/hag" "$G/ras"; "$PY" $B/fill_dtm.py "$G/ras"; }
"$PY" $B/bake.py "$G" "$OUT"
"$PY" tools/bake/shore.py "$G" "$OUT"
[ -s data/transit-shapes.json ] || npx tsx cities/boston/adapters/transit/_shapes.ts
"$PY" $B/shapes.py "$G" data/transit-shapes.json "$OUT"
"$PY" tools/bake/codec.py "$OUT"
# what the public record says about each building: a layer of its own beside the tiles, which it does not change
"$PY" $B/fetch_records.py "$G/records"
"$PY" $B/fetch_wiki.py "$G/records"
"$PY" $B/records.py "$G/records" "$OUT"
# lines under and around the city (old shoreline, flood lines, grid, tunnels, pilings), also a layer of their own
"$PY" $B/overlays.py "$G" "$OUT"
# which maps and air photographs of earlier years exist, for laying on the ground
"$PY" $B/pastmaps.py "$G" "$OUT"
# buildings that are approved or rising, from the sibling of the layer the city is baked from
"$PY" $B/future.py "$G" "$OUT"
# the year of the building each vertex belongs to, so the city can be shown as it stood in a year
npx tsx $B/years.ts "$OUT"
# guided tours, if a National Park Service key is at hand (free; see tours.py). Without one the step is skipped.
[ -z "$NPS_API_KEY" ] && [ ! -s "$G/tours/tours.json" ] && echo "tours: skipped, no NPS_API_KEY" || "$PY" $B/tours.py "$G" "$OUT"
echo "City baked into $OUT"
