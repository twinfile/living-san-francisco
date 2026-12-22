"""Fill DTM gaps with Terrarium tiles, then build the 31.25 m height grid."""
import sys, io, math, numpy as np, requests, concurrent.futures as cf
from PIL import Image
from scipy import ndimage
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import *
R = sys.argv[1]; d = np.load(R + '/dtm10.npy'); h, w = d.shape; Z = 13
N_END = (TY1 + 1) * TILE
xs = GX0 + (np.arange(w) + .5) * 10; ns = N_END - (np.arange(h) + .5) * 10
lon, lat = inv(xs, ns); px = (lon + 180) / 360 * 2**Z * 256; la = np.radians(lat)
py = (1 - np.log(np.tan(la) + 1 / np.cos(la)) / math.pi) / 2 * 2**Z * 256
tx0, tx1, ty0, ty1 = int(px.min() // 256), int(px.max() // 256), int(py.min() // 256), int(py.max() // 256)
M = np.zeros(((ty1 - ty0 + 1) * 256, (tx1 - tx0 + 1) * 256), 'f4')
def get(t):
    x, y = t
    r = requests.get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png', timeout=60); r.raise_for_status()
    a = np.asarray(Image.open(io.BytesIO(r.content)).convert('RGB'), 'f4')
    M[(y - ty0) * 256:(y - ty0 + 1) * 256, (x - tx0) * 256:(x - tx0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
with cf.ThreadPoolExecutor(12) as ex: list(ex.map(get, [(x, y) for x in range(tx0, tx1 + 1) for y in range(ty0, ty1 + 1)]))
g = ndimage.map_coordinates(M, np.meshgrid(py - ty0 * 256 - .5, px - tx0 * 256 - .5, indexing='ij'), order=1, mode='nearest')
bad = ~np.isfinite(d)
# feather the seam
dist = ndimage.distance_transform_edt(bad); d2 = np.where(bad, g, d)
np.save(R + '/dtm10f.npy', d2.astype('f4')); np.save(R + '/dtm_mask.npy', bad)
print('filled', bad.mean(), np.abs((g - d)[~bad]).mean())
