"""Replace Terrarium elevations with USGS 3DEP DTM where the LiDAR tiles cover the city."""
import sys, glob, numpy as np, rasterio
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.transform import Affine

from geo import *

src, ras = sys.argv[1], sys.argv[2]
filled = np.load(ras + '/dtm10f.npy')
N_END = (TY1 + 1) * TILE
w = int(round(((TX1 - TX0 + 1) * TILE) / 10))
h = int(round(((TY1 - TY0 + 1) * TILE) / 10))
if filled.shape != (h, w):
    raise SystemExit(f'dtm10f shape {filled.shape} does not match {h}x{w}')
lon0, lat1 = inv(GX0, N_END)
T = Affine(10 / M_LON, 0, float(lon0), 0, -10 / M_LAT, float(lat1))
dtm = np.full((h, w), np.nan, 'f4')
n = 0
for f in sorted(set(glob.glob(src + '/*.tif'))):
    with rasterio.open(f) as r:
        b = transform_bounds(r.crs, 'EPSG:4326', *r.bounds)
        x0, n0 = fwd(b[0], b[1]); x1, n1 = fwd(b[2], b[3])
        c0, c1 = max(0, int((x0 - GX0) / 10)), min(w, int((x1 - GX0) / 10) + 1)
        r0, r1 = max(0, int((N_END - n1) / 10)), min(h, int((N_END - n0) / 10) + 1)
        if c1 <= c0 or r1 <= r0: continue
        buf = np.full((r1 - r0, c1 - c0), np.nan, 'f4')
        reproject(rasterio.band(r, 1), buf, src_nodata=r.nodata, dst_transform=T * Affine.translation(c0, r0), dst_crs='EPSG:4326', dst_nodata=np.nan, resampling=Resampling.average, num_threads=4)
        v = np.isfinite(buf) & (buf > -15) & (buf < 900)
        sl = (slice(r0, r1), slice(c0, c1))
        dtm[sl] = np.where(v, buf, dtm[sl]); n += 1
cover = np.isfinite(dtm)
if not cover.any():
    raise SystemExit('3DEP DTM did not cover the city grid')
out = np.where(cover, dtm, filled).astype('f4')
np.save(ras + '/dtm10f.npy', out)
print('3DEP overlay', n, 'tiles', 'cover', round(float(cover.mean()), 3), 'min/max m', round(float(out.min()), 1), round(float(out.max()), 1), flush=True)
