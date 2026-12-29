# Repaints the old gate gap in the kingdom picture (owner's marked area): the path ends in a rounded
# cobble end before the wall, and the wall-side bushes run on between the two torch pillars.
# Inputs in /tmp/k: k.webp (current castle-kingdom-wide), fix2.png (image-model edit of the
# 1024 px crop at (430, 740); it comes back slightly rescaled, so it is registered before blending).
import cv2, numpy as np
from PIL import Image
X0, Y0 = 430, 740
full = Image.open('/tmp/k/k.webp').convert('RGB')
a = cv2.cvtColor(np.asarray(full.crop((X0, Y0, X0 + 1024, Y0 + 1024))), cv2.COLOR_RGB2BGR)
b = cv2.imread('/tmp/k/fix2.png')
sift = cv2.SIFT_create(6000)
ka, da = sift.detectAndCompute(cv2.cvtColor(a, cv2.COLOR_BGR2GRAY), None)
kb, db = sift.detectAndCompute(cv2.cvtColor(b, cv2.COLOR_BGR2GRAY), None)
good = [m for m, n in cv2.BFMatcher().knnMatch(db, da, k=2) if m.distance < 0.7 * n.distance]
src = np.float32([kb[m.queryIdx].pt for m in good]); dst = np.float32([ka[m.trainIdx].pt for m in good])
near = (dst[:, 1] > 380) & (dst[:, 1] < 860) & (dst[:, 0] > 150) & (dst[:, 0] < 900)
H, _ = cv2.findHomography(src[near], dst[near], cv2.RANSAC, 3.0)
w = cv2.warpPerspective(b, H, (1024, 1024), flags=cv2.INTER_LANCZOS4)
mask = np.zeros((1024, 1024), np.float32)
cv2.fillPoly(mask, [np.array([[385, 400], [480, 400], [650, 470], [700, 560], [705, 790], [330, 790], [335, 560], [380, 480]], np.int32)], 1.0)
mask = cv2.GaussianBlur(mask, (0, 0), 10)[..., None]
out = cv2.cvtColor((a * (1 - mask) + w * mask).astype(np.uint8), cv2.COLOR_BGR2RGB)
full.paste(Image.fromarray(out), (X0, Y0))
full.save('/tmp/k/castle-kingdom-wide.webp', quality=88, method=6)

# Second pass (owner: that section stood forward of its neighbours): the same steps on the crop at
# (438, 860) with a new model edit (g1.png), matches kept for 230 < y < 740, blend polygon
# [[300,430],[720,430],[740,540],[740,690],[290,690],[290,540]]; wall, pillars and bush row now
# continue the neighbouring walls' line.

# Third pass (owner: decorate the empty lawn under the river tree line): crop at (1440, 300),
# model edit adds three garden clusters (fountain, bench under a blossom tree, lily pond),
# SIFT-registered and blended through the feathered box (70,205)-(1010,430) of the edit.

# Fourth pass (owner: one more cluster right of the pond, not a pond): crop at (1936, 300),
# model edit adds a gazebo garden, blended through the feathered box (520,190)-(870,400).

# Fifth pass (owner: swap the pond for something else, bring the gazebo inside the reachable map):
# redone from the third-pass picture, crop at (1716, 300) whose right edge is the furthest
# column the bounded drag can show; model edit puts a wishing-well garden where the pond was
# and the gazebo garden left of that edge, blended through the feathered box (300,190)-(1000,470).

# Sixth pass (owner: the well and gazebo look crooked): map-world's lean skews the picture, so
# upright art leans on screen. The two clusters are sheared in the picture by the measured
# screen-vertical slope (dx/dy = -0.164 around a base line at crop y 425) so they stand upright in game.
