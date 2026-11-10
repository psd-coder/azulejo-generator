#!/usr/bin/env python3
"""Lifts the painted ornament off the frame of the source azulejo image.

Every pixel of the result is the share of the glaze colour that the paint lets through:
white on bare glaze, dark where the paint is dense. The generator multiplies this layer
over blank tiles of its own, so the tile seams of the frame can follow any grid.
"""
import numpy as np
from PIL import Image

from imaging import XS, YS, blot_mask, blur, dilate, load_source, paint_mask, pushpull, save_atlas, seam_band

# A seam of the source lies at most this far from its measured position.
SEAM_REACH = 12
# The shadow of a source seam on the bare glaze reaches this far from the crack.
SHADOW = 7
# Paint lets less than this share of the glaze colour through.
PAINTED = 0.8
# A seam shadow on the glaze is grey and lets more than this share through. Dark grey is paint.
PALE = 0.6

im = load_source()
H, W, _ = im.shape


def erode(mask, r):
    # The outside of the image counts as bare glaze.
    padded = np.pad(mask, r)
    return ~dilate(~padded, r)[r:-r, r:-r]


seam_zone = seam_band((H, W), 14)
paint = paint_mask(im)
painted = paint | blot_mask(im, paint, seam_zone)

# Stains, shadows at tile corners and the dirt at the image edge pass the colour test as pale
# or thin marks. Real paint hangs together with a saturated stroke at least 7 px thick.
chroma = im.max(2) - im.min(2)
kept = erode(painted & (chroma > 70), 3)
for _ in range(400):
    grown = dilate(kept, 2) & painted
    if (grown == kept).all():
        break
    kept = grown
debris = int(painted.sum() - kept.sum())
painted = kept

# The glaze colour below the paint, without the paint and without the seam shadows.
clean = (~dilate(painted, 9) & ~seam_zone).astype(np.float32)
glaze = blur(pushpull(im, clean), 2, 2)
through = np.clip(im / np.maximum(glaze, 1), 0, 1)
cover = blur(dilate(painted, 2).astype(np.float32), 1, 2)
layer = 1 - cover[..., None] * (1 - through)


def crack_path(score, drift=0.02):
    """Finds the column of the crack on every row.

    The crack is the line with the highest total score that moves at most one pixel
    between two rows. Every sideways step costs `drift`, so the line stays straight
    where the score is flat.
    """
    n, _ = score.shape
    best = score.astype(np.float32).copy()
    step = np.zeros(score.shape, np.int8)
    edge = np.array([-np.inf], np.float32)
    for y in range(1, n):
        prev = best[y - 1]
        options = np.stack(
            (
                np.concatenate((edge, prev[:-1])) - drift,
                prev,
                np.concatenate((prev[1:], edge)) - drift,
            )
        )
        step[y] = options.argmax(0) - 1
        best[y] += options.max(0)
    path = np.empty(n, int)
    path[-1] = best[-1].argmax()
    for y in range(n - 1, 0, -1):
        path[y - 1] = path[y] + step[y, path[y]]
    return path


def close_cracks(layer, vertical, at, lo, hi):
    """Removes the marks that a seam of the source left in the paint layer.

    The crack crosses the paint as a pale line 1-2 px wide. Where the pixels 3 px away on
    both sides are paint, a ramp between them covers the line. The seam also casts a pale
    grey shadow on the bare glaze. Paint is never pale grey, so these pixels next to the
    crack become bare glaze.
    """
    rows = layer if vertical else layer.transpose(1, 0, 2)
    first = at - SEAM_REACH
    band = rows[lo:hi, first - 3 : at + SEAM_REACH + 4]
    lum = band.mean(2)
    ridge = lum[:, 2:-2] - np.maximum(lum[:, :-4], lum[:, 4:])
    path = crack_path(np.clip(ridge[:, 1:-1], 0, None)) + 3
    line = np.arange(hi - lo)
    near, far = band[line, path - 3], band[line, path + 3]
    inside = ((near.mean(1) < PAINTED) & (far.mean(1) < PAINTED))[:, None]
    for d in range(-2, 3):
        t = (d + 3) / 6
        old = band[line, path + d]
        ramp = near * (1 - t) + far * t
        band[line, path + d] = np.where(inside, np.minimum(old, ramp), old)

    chroma = band.max(2) - band.min(2)
    shadow = np.clip((0.1 - chroma) / 0.05, 0, 1) * (band.min(2) > PALE)
    shadow[np.abs(np.arange(band.shape[1]) - path[:, None]) > SHADOW] = 0
    band += (1 - band) * shadow[..., None]
    return path - 3 + first


drift = []
for i, sx in enumerate(XS[1:-1]):
    # The first and the last seam are the sides of the tile area, so they run the whole height.
    spans = [(0, H)] if i in (0, 5) else [(0, YS[1] + SEAM_REACH), (YS[3] - SEAM_REACH, H)]
    drift += [np.abs(close_cracks(layer, True, sx, lo, hi) - sx).max() for lo, hi in spans]
for i, sy in enumerate(YS[1:-1]):
    spans = [(0, W)] if i in (0, 2) else [(0, XS[1] + SEAM_REACH), (XS[6] - SEAM_REACH, W)]
    drift += [np.abs(close_cracks(layer, False, sy, lo, hi) - sy).max() for lo, hi in spans]
layer[YS[1] : YS[3], XS[1] : XS[6]] = 1

save_atlas(Image.fromarray(np.clip(layer * 255 + 0.5, 0, 255).astype(np.uint8)), "frame")
print(
    f"work/frame.webp: cracks lie up to {max(drift)} px off the seams, "
    f"dropped {debris} px of debris"
)
