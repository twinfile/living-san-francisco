#!/bin/sh
# San Francisco's worldwide bake, split into tile chunks so a long run can resume.
# Run through `npm run bake` (tools/bake.sh), which sets CITY, ROOT, G and OUT.
# BAKE_CHUNKS (default 16) is the number of tile slices. Re-running skips finished tiles.
# USGS 3DEP LiDAR is laid over Terrarium where those rasters cover the city.
set -e
: "${ROOT:?run this with: npm run bake}"; cd "$ROOT"; B=tools/bake; C=cities/$CITY
mkdir -p "$G/osm" "$G/overture" "$G/ras" "$G/ras3dep" "$G/misc" "$OUT" "$ROOT/data"
V=$ROOT/.geo/venv-world
[ -x "$V/bin/python" ] || { uv venv -q --python 3.12 "$V"; uv pip install -q --python "$V/bin/python" -r $B/requirements.txt; }
PY=$V/bin/python
[ -f "$C/bake.json" ] || { echo "$C/bake.json is missing: it names the OpenStreetMap extract to build from (see docs/NEW_CITY.md)"; exit 1; }
cfg() { "$PY" -c "import json,sys; v=json.load(open('$C/bake.json')).get(sys.argv[1]); print('\n'.join(v) if isinstance(v,list) else (v or ''))" "$1"; }
get() { [ -s "$2" ] || { echo "downloading $1"; curl -fSL --retry 3 -o "$2.part" "$1" && mv "$2.part" "$2"; }; }
OSM=$(cfg osm); [ -n "$OSM" ] || { echo "$C/bake.json needs \"osm\": the address of an .osm.pbf extract that covers the place (download.geofabrik.de lists them)"; exit 1; }
case "$OSM" in *REGION-latest*) echo "$C/bake.json still has the placeholder in \"osm\": put the address of an .osm.pbf extract that covers the place there (download.geofabrik.de lists them)"; exit 1;; esac
get "$OSM" "$G/osm/region.osm.pbf"
i=0; cfg gtfs | while read -r u; do [ -n "$u" ] || continue; get "$u" "$G/misc/gtfs_$i.zip" || echo "could not fetch $u; its lines will be missing"; i=$((i + 1)); done
[ -s "$G/overture/water.parquet" ] || "$PY" $B/fetch_overture.py "$G/overture"
need_extract=0
[ -s "$G/osm/layers.pkl" ] || need_extract=1
if [ "$need_extract" = 0 ]; then
  "$PY" -c "import pickle,sys; sys.path.insert(0,'tools/bake'); import features; d=pickle.load(open(sys.argv[1],'rb')); sys.exit(0 if d.get('bridge') and set(features.layer_names())<=set(d) else 1)" "$G/osm/layers.pkl" || need_extract=1
fi
[ "$need_extract" = 0 ] || "$PY" $B/osm_extract.py "$G/osm/region.osm.pbf" "$G/osm/layers.pkl"
[ -s "$G/ras/dtm10f.npy" ] || "$PY" $B/fill_dtm.py "$G/ras"
[ -n "$(ls "$G/ras3dep"/*.tif 2>/dev/null)" ] || "$PY" "$C/bake/fetch_3dep.py" "$G/ras3dep"
[ -f "$C/bake/overlay_dtm.py" ] && [ -n "$(ls "$G/ras3dep"/*.tif 2>/dev/null)" ] && "$PY" "$C/bake/overlay_dtm.py" "$G/ras3dep" "$G/ras"
CHUNKS=${BAKE_CHUNKS:-16}
export BAKE_NCPU=${BAKE_NCPU:-1}
i=0
while [ "$i" -lt "$CHUNKS" ]; do
  echo "bake chunk $i/$CHUNKS"
  "$PY" $B/bake.py "$G" "$OUT" "$i/$CHUNKS"
  i=$((i + 1))
done
"$PY" $B/bake.py "$G" "$OUT" finish
"$PY" $B/shore.py "$G" "$OUT"
"$PY" $B/shapes.py "$G" "$OUT"
"$PY" $B/codec.py "$OUT"
echo "$CITY baked into $OUT"
