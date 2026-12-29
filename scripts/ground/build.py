"""Traces where the map models may walk and how tall the scenery stands, from the map picture.
Input: /tmp/map/world.png (kingdom picture at 2960x2084 with the battle road pasted in).
Output: src/game/sim/ground-mask.json (clearance per 4 px cell) and /tmp/map/scenery-height.png."""
from PIL import Image, ImageDraw
import numpy as np, json
from scipy import ndimage as ndi

# Region in art-layer px (picture px = art + (400, 600)).
X0, Y0, W, H, CELL = 0, 40, 1700, 960, 4
full = np.asarray(Image.open('/tmp/map/world.png').convert('RGB')).astype(np.float32) / 255
im = full[Y0 + 600:Y0 + 600 + H, X0 + 400:X0 + 400 + W]
r, g, b = im[..., 0], im[..., 1], im[..., 2]
mx, mn = im.max(-1), im.min(-1); v = mx; d = np.maximum(mx - mn, 1e-6); s = d / np.maximum(mx, 1e-6)
h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
mean = ndi.uniform_filter(v, 11); std = np.sqrt(np.maximum(ndi.uniform_filter(v * v, 11) - mean * mean, 0))
lawn = (h > 62) & (h < 112) & (s > .5) & (v > .42) & (g - b > .28)
shade = (g > r + .12) & (g > b + .12) & (std < .05) & (v > .25)
road = (s < .36) & (v > .5) & (r - b > .05) & (r >= g - .02)
dirt = (h > 12) & (h < 42) & (s > .3) & (s < .8) & (v > .3) & (v < .85) & ~road
ground = lawn | shade | road | dirt

# Stone things the colours cannot tell from the road, in art px: castle side, lion statue, cannon plinths, low walls.
block = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(block)
def poly(pts): dr.polygon([(x - X0, y - Y0) for x, y in pts], fill=255)
def ell(cx, cy, rx, ry): dr.ellipse([cx - rx - X0, cy - ry - Y0, cx + rx - X0, cy + ry - Y0], fill=255)
poly([(0, 0), (640, 0), (600, 30), (520, 60), (430, 100), (340, 145), (250, 185), (140, 210), (120, 290), (0, 300)])
poly([(250, 370), (262, 270), (340, 230), (350, 140), (450, 135), (470, 230), (550, 255), (580, 370), (570, 440), (500, 470), (420, 480), (300, 460), (250, 420)])  # lion statue, its ring wall and steps
def wall(pts): dr.line([(x - X0, y - Y0) for x, y in pts], fill=255, width=34, joint='curve')
wall([(-20, 560), (150, 720), (165, 780), (430, 805), (680, 800), (940, 775), (1000, 690), (1015, 600), (1015, 560)])   # south wall
wall([(1040, 390), (1035, 240), (1010, 80), (985, 30)])                                                                # east wall above the gate
for cx, cy in [(70, 405), (268, 425), (620, 420)]: ell(cx, cy, 30, 34)   # cannons
ell(1169, 468, 16, 9)                          # the standing figurine
dr.rectangle([1000 - X0, 225 - Y0, 1066 - X0, 398 - Y0], fill=255); dr.rectangle([985 - X0, 548 - Y0, 1034 - X0, 690 - Y0], fill=255)  # gate towers
dr.line([(1073 - X0, 425 - Y0), (1309 - X0, 425 - Y0)], fill=255, width=14)  # fight board
ground &= ~(np.asarray(block) > 0)
# The road in the gate tower's shadow is too dark for the road colours.
extra = Image.new('L', (W, H), 0)
ImageDraw.Draw(extra).polygon([(x - X0, y - Y0) for x, y in [(895, 380), (953, 377), (993, 407), (1013, 433), (987, 423), (953, 400), (925, 392), (895, 392)]], fill=255)
ground |= np.asarray(extra) > 0

disk = lambda n: np.hypot(*np.mgrid[-n:n + 1, -n:n + 1]) <= n
ground = ndi.binary_closing(ground, disk(2))
ground = ndi.binary_opening(ground, disk(6))
# Specks of flowers, stones and cracks lying in open ground are ground.
lab, n = ndi.label(~ground)
size = ndi.sum(np.ones_like(lab), lab, np.arange(1, n + 1))
small = np.isin(lab, np.nonzero(size < 90)[0] + 1)
ground |= small
# Keep the ground joined to where the models stand.
lab, n = ndi.label(ground)
keep = lab[510 - Y0, 1060 - X0]
assert keep, 'seed is not ground'
open_ground = ground.copy()
ground = lab == keep

# Scenery height: how far below each scenery pixel its base lies (the bottom of its column run,
# spread sideways so a tree's crown takes its trunk's base).
# Ground the models cannot reach is still flat ground, never scenery standing in front of them.
obj = ~open_ground
# Flat ground the colours miss (road in shadow or under a flame's glow, a see-through tree) and the walk-only
# blocks (fight board, figurine): nothing there stands in front of anyone, so no model is cut there.
flat = Image.new('L', (W, H), 0); fd = ImageDraw.Draw(flat)
for pts in [
    [(928, 355), (955, 355), (958, 376), (1000, 384), (1003, 398), (996, 408), (998, 416), (1003, 424), (985, 428), (925, 392)],  # road beside the gate tower
    [(955, 458), (975, 455), (990, 470), (1020, 505), (1045, 525), (1060, 550), (1075, 576), (1062, 576), (1050, 558), (1040, 540), (1028, 524), (1008, 512), (992, 498), (975, 476)],  # road above the lower tower
    [(945, 488), (975, 482), (988, 498), (1000, 515), (996, 530), (988, 545), (965, 548), (948, 530)],  # faded tree there
    [(785, 408), (822, 408), (822, 432), (785, 436)],  # shadow on the road by the steps
]:
    fd.polygon([(x - X0, y - Y0) for x, y in pts], fill=255)
fd.line([(1165 - X0, 425 - Y0), (1309 - X0, 425 - Y0)], fill=255, width=18)  # short of the bush and stones at its left end
fd.ellipse([1169 - 18 - X0, 468 - 11 - Y0, 1169 + 18 - X0, 468 + 11 - Y0], fill=255)
obj &= ~(np.asarray(flat) > 0)
# Stray specks on open ground (cracks in the dirt, pebbles) are too low to hide anyone.
lab, n = ndi.label(obj)
size = ndi.sum(np.ones_like(lab), lab, np.arange(1, n + 1))
obj &= ~np.isin(lab, np.nonzero(size < 400)[0] + 1)
base = np.zeros((H, W), np.int32)
run = np.zeros(W, np.int32)
for y in range(H - 1, -1, -1):
    run = np.where(obj[y], np.where(run > 0, run, y), 0) if y < H - 1 else np.where(obj[y], y + 300, 0)
    base[y] = run
R = 14
spread = base.copy()
for dx in range(1, R + 1):
    for sgn in (-1, 1):
        sh = np.roll(base, sgn * dx, 1)
        if sgn > 0: sh[:, :dx] = 0
        else: sh[:, -dx:] = 0
        # only through unbroken scenery
        ok = np.ones((H, W), bool)
        for k in range(1, dx + 1):
            o = np.roll(obj, sgn * k, 1)
            ok &= o
        spread = np.maximum(spread, np.where(ok & obj, sh, 0))
ys = np.arange(H)[:, None]
height = np.where(obj, np.clip(spread - ys + 1, 1, 255), 0).astype(np.uint8)
Image.fromarray(height, 'L').save('/tmp/map/scenery-height.png', optimize=True)

# Clearance: distance in px from each cell's middle to the nearest scenery, capped.
dist = ndi.distance_transform_edt(ground)
dist[[0, -1], :] = 0; dist[:, [0, -1]] = 0
cells = dist[CELL // 2::CELL, CELL // 2::CELL]
digits = '0123456789abcdefghijklmnopqrstuvwxyz'
rows = [''.join(digits[min(35, int(c // 2))] for c in row) for row in cells]
json.dump({'x': X0, 'y': Y0, 'cell': CELL, 'cols': len(rows[0]), 'rows': rows}, open('src/game/sim/ground-mask.json', 'w'))
out = (im * 255 * .45).astype(np.uint8); out[ground] = (out[ground] * .5 + np.array([40, 200, 40]) * .5).astype(np.uint8)
out[dist >= 8] = (out[dist >= 8] * .6 + np.array([255, 255, 255]) * .4).astype(np.uint8)
Image.fromarray(out).save('/tmp/map/ground.png')
hv = np.stack([height, height, height], -1); Image.fromarray(hv).save('/tmp/map/height.png')
print(len(rows), len(rows[0]))
