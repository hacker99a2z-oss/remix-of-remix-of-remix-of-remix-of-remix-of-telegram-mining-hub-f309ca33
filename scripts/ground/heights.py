"""Traces how high a flying model must be over each spot of the map to clear the scenery standing there.
Input: /tmp/map/scenery-height.png (written by build.py; also the uploaded scenery-height asset).
Output: src/game/sim/scenery-tops.json: per 8 px cell, the height that clears the scenery under and in front of it, in units of 8 map px (base 36)."""
from PIL import Image
import numpy as np, json
from scipy import ndimage as ndi

X0, Y0, CELL, UNIT = 0, 40, 8, 8
# How far round the model's ground spot scenery counts: half a wingspan across, less up and down the tilted map.
RX, RY = 44, 26
h = np.asarray(Image.open('/tmp/map/scenery-height.png').convert('L')).astype(np.int32)
H, W = h.shape
# Each scenery pixel is `h` px above its base: move that height to the ground spot the thing stands on.
top = np.zeros((H, W), np.int32)
ys, xs = np.nonzero(h)
by = np.minimum(H - 1, ys + h[ys, xs] - 1)
np.maximum.at(top, (by, xs), h[ys, xs])
yy, xx = np.mgrid[-RY:RY + 1, -RX:RX + 1]
need = ndi.grey_dilation(top, footprint=(xx / RX) ** 2 + (yy / RY) ** 2 <= 1)
# Scenery standing in front of the spot (its base lower on the map) hides whatever is behind it, so the model
# must also be drawn above the highest such pixel: nothing in the air is ever cut by the scenery.
rows_ = np.arange(H)[:, None]
base = np.where(h > 0, rows_ + h - 1, -1)
front = np.zeros((H, W), np.int32)
for y in range(1, H):
    ahead = base[:y] > y
    front[y] = np.where(ahead.any(0), y - ahead.argmax(0), 0)
need = np.maximum(need, ndi.maximum_filter1d(front, 2 * RX + 1, axis=1))
need = np.pad(need, ((0, -H % CELL), (0, -W % CELL)))
cells = need.reshape(need.shape[0] // CELL, CELL, need.shape[1] // CELL, CELL).max((1, 3))
digits = '0123456789abcdefghijklmnopqrstuvwxyz'
rows = [''.join(digits[min(35, -(-int(c) // UNIT))] for c in row) for row in cells]
json.dump({'x': X0, 'y': Y0, 'cell': CELL, 'unit': UNIT, 'cols': len(rows[0]), 'rows': rows}, open('src/game/sim/scenery-tops.json', 'w'))
Image.fromarray(np.clip(need, 0, 255).astype(np.uint8)).save('/tmp/map/tops.png')
print(len(rows), len(rows[0]), need.max())
