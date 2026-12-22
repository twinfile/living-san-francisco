"""Clip the newest Overture release (buildings, water) to Greater Boston."""
import sys, re, urllib.request, duckdb
out = sys.argv[1]; x = urllib.request.urlopen('https://overturemaps-us-west-2.s3.amazonaws.com/?list-type=2&prefix=release/&delimiter=/', timeout=60).read().decode()
rel = sorted(re.findall(r'<Prefix>release/([0-9][^/]+)/</Prefix>', x))[-1]; print('release', rel)
c = duckdb.connect(); c.execute("install spatial;load spatial;install httpfs;load httpfs;set s3_region='us-west-2'")
bb = 'bbox.xmin<-70.72 and bbox.xmax>-71.36 and bbox.ymin<42.60 and bbox.ymax>42.12'
p = f's3://overturemaps-us-west-2/release/{rel}'
c.execute(f"copy (select id,height,num_floors,min_height,roof_shape,roof_height,ST_AsWKB(geometry) wkb,names.primary as name,subtype,class,has_parts,sources[1].dataset as ds from read_parquet('{p}/theme=buildings/type=building/*') where {bb}) to '{out}/building.parquet' (format parquet)")
c.execute(f"copy (select id,subtype,class,names.primary as name,is_salt,ST_AsWKB(geometry) wkb from read_parquet('{p}/theme=base/type=water/*') where {bb} and ST_GeometryType(geometry) in ('POLYGON','MULTIPOLYGON')) to '{out}/water.parquet' (format parquet)")
