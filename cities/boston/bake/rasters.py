"""Mosaic USGS rasters into the local frame: hag2.npy (uint16 dm, 2 m), dtm10.npy (float32 m, 10 m), height.npy (grid nodes)."""
import sys, glob, numpy as np, rasterio, time
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.transform import Affine
from scipy import ndimage
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import *
src, out = sys.argv[1], sys.argv[2]
X_END, N_END = (TX1 + 1) * TILE, (TY1 + 1) * TILE
def grid(res):
    w, h = int((X_END - GX0) / res), int((N_END - GN0) / res)
    lon0, lat1 = inv(GX0, N_END)
    return w, h, Affine(res / M_LON, 0, float(lon0), 0, -res / M_LAT, float(lat1))
def mosaic(pat, res, dst, conv, resamp):
    w, h, T = grid(res)
    for f in sorted(glob.glob(pat)):
        with rasterio.open(f) as r:
            b = transform_bounds(r.crs, 'EPSG:4326', *r.bounds)
            x0, n0 = fwd(b[0], b[1]); x1, n1 = fwd(b[2], b[3])
            c0, c1 = max(0, int((x0 - GX0) / res)), min(w, int((x1 - GX0) / res) + 1)
            r0, r1 = max(0, int((N_END - n1) / res)), min(h, int((N_END - n0) / res) + 1)
            if c1 <= c0 or r1 <= r0: continue
            buf = np.full((r1 - r0, c1 - c0), np.nan, 'f4')
            reproject(rasterio.band(r, 1), buf, src_nodata=r.nodata, dst_transform=T * Affine.translation(c0, r0), dst_crs='EPSG:4326', dst_nodata=np.nan, resampling=resamp, num_threads=8)
            conv(dst, (slice(r0, r1), slice(c0, c1)), buf)
    return dst
t = time.time()
w, h, _ = grid(10)
dtm = np.full((h, w), np.nan, 'f4')
def put(d, s, b):
    v = np.isfinite(b) & (b > -15) & (b < 300); d[s] = np.where(v, b, d[s])
mosaic(src + '/*dtm*.tif', 10, dtm, put, Resampling.average)
print('dtm', dtm.shape, np.isfinite(dtm).mean(), np.nanpercentile(dtm, [0, 1, 50, 99, 100]), time.time() - t, flush=True)
np.save(out + '/dtm10.npy', dtm)
w, h, _ = grid(2)
hag = np.lib.format.open_memmap(out + '/hag2.npy', mode='w+', dtype='u2', shape=(h, w)); hag[:] = 65535
def puth(d, s, b):
    v = np.isfinite(b) & (b > -3) & (b < 260)
    cur = d[s]; new = (np.clip(np.where(v, b, 0), 0, 6000) * 10).astype('u2'); d[s] = np.where(v & (cur == 65535), new, cur)
mosaic(src + '/*hag*.tif', 2, hag, puth, Resampling.nearest)
hag.flush()
print('hag', hag.shape, (hag[::10, ::10] != 65535).mean(), time.time() - t)
