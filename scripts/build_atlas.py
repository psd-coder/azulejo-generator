#!/usr/bin/env python3
"""Cuts the source azulejo image into two texture atlases for the generator.

clean: logos and labels erased from the inner tiles, corner ornaments and the border kept.
bare:  every painted ornament erased, only the glazed tiles left.

It also saves the source image as WebP for the comparison button of the generator.
"""
import random

import numpy as np
from PIL import Image

from imaging import (
    SOURCE,
    WORK,
    XS,
    YS,
    blot_mask,
    blur,
    dilate,
    load_source,
    paint_mask,
    pushpull,
    save_atlas,
    seam_band,
)

INNER = (XS[1], YS[1], XS[6], YS[3])

random.seed(7)
np.random.seed(7)

im = load_source()
H, W, _ = im.shape


def components(mask):
    h, w = mask.shape
    grid = [bytearray(row) for row in mask.astype(np.uint8)]
    comps = []
    for y0 in range(h):
        row = grid[y0]
        for x0 in range(w):
            if row[x0] != 1:
                continue
            row[x0] = 2
            stack = [(y0, x0)]
            pts = []
            while stack:
                y, x = stack.pop()
                pts.append((y, x))
                for yy in (y - 1, y, y + 1):
                    if yy < 0 or yy >= h:
                        continue
                    r2 = grid[yy]
                    for xx in (x - 1, x, x + 1):
                        if 0 <= xx < w and r2[xx] == 1:
                            r2[xx] = 2
                            stack.append((yy, xx))
            comps.append(np.array(pts))
    return comps


def seam_fill(base, hole):
    """Redraws tile seams that an erased ornament crossed.

    Each line of pixels that runs along a seam is interpolated between the clean pixels on
    both sides of the hole, so the seam's cross-section continues through it. The result
    fades into the plain fill over the outer part of the strip.
    """
    half, core = 9, 4
    vert = np.full_like(base, np.inf)
    horz = np.full_like(base, np.inf)
    weight = np.zeros((H, W), np.float32)
    for sx in XS[1:-1]:
        for x in range(sx - half, sx + half + 1):
            weight[:, x] = np.maximum(weight[:, x], min((half - abs(x - sx)) / (half - core), 1))
            valid = ~hole[:, x]
            if valid.all() or valid.sum() < 2:
                continue
            ys = np.nonzero(valid)[0]
            for c in range(3):
                vert[:, x, c] = np.interp(np.arange(H), ys, im[ys, x, c])
    for sy in YS[1:-1]:
        for y in range(sy - half, sy + half + 1):
            weight[y, :] = np.maximum(weight[y, :], min((half - abs(y - sy)) / (half - core), 1))
            valid = ~hole[y, :]
            if valid.all() or valid.sum() < 2:
                continue
            xs = np.nonzero(valid)[0]
            for c in range(3):
                horz[y, :, c] = np.interp(np.arange(W), xs, im[y, xs, c])
    both = np.minimum(vert, horz)
    use = hole & np.isfinite(both[..., 0])
    weight = np.where(use, weight, 0)[..., None]
    out = base * (1 - weight) + np.where(np.isfinite(both), both, 0) * weight
    return out, weight[..., 0]


def quilt(filled, hole, texture_ok):
    """Adds ceramic grain to the smooth fill by blending random clean patches."""
    size, step = 32, 16
    residual = filled - blur(filled, 4, 2)
    bad = (~texture_ok).astype(np.float64)
    integral = np.pad(bad.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    sources = []
    for y in range(0, H - size, 8):
        for x in range(0, W - size, 8):
            s = integral[y + size, x + size] - integral[y, x + size] - integral[y + size, x] + integral[y, x]
            if s == 0:
                sources.append((y, x))
    sources_arr = np.array(sources)
    win1 = np.hanning(size + 2)[1:-1].astype(np.float32)
    win = np.outer(win1, win1)
    acc = np.zeros_like(filled)
    wsq = np.zeros((H, W), np.float32)
    for y in range(-step, H, step):
        for x in range(-step, W, step):
            y0, x0 = max(y, 0), max(x, 0)
            y1, x1 = min(y + size, H), min(x + size, W)
            if y1 <= y0 or x1 <= x0 or not hole[y0:y1, x0:x1].any():
                continue
            d = np.abs(sources_arr[:, 0] - y) + np.abs(sources_arr[:, 1] - x)
            near = np.argsort(d)[:60]
            sy, sx = sources_arr[random.choice(near.tolist())]
            py0, px0 = y0 - y, x0 - x
            patch = residual[sy + py0 : sy + py0 + (y1 - y0), sx + px0 : sx + px0 + (x1 - x0)]
            w = win[py0 : py0 + (y1 - y0), px0 : px0 + (x1 - x0)]
            acc[y0:y1, x0:x1] += patch * w[..., None]
            wsq[y0:y1, x0:x1] += w * w
    return acc / np.sqrt(np.maximum(wsq, 1e-4))[..., None]


def erase(hole, with_seams):
    # Seam shadows must stay out of the fill, or they bleed into the erased area.
    weight = (~hole & ~seam_zone).astype(np.float32)
    filled = np.where(hole[..., None], blur(pushpull(im, weight), 2, 2), im)
    seam_weight = np.zeros((H, W), np.float32)
    if with_seams:
        filled, seam_weight = seam_fill(filled, hole)
    tex = quilt(filled, hole, texture_ok)
    soft = blur(hole.astype(np.float32), 2, 2) * (1 - seam_weight)
    return filled + tex * soft[..., None]


def save(arr, name):
    save_atlas(Image.fromarray(np.clip(arr + 0.5, 0, 255).astype(np.uint8)), name)


inner = np.zeros((H, W), bool)
inner[INNER[1] : INNER[3], INNER[0] : INNER[2]] = True
paint = paint_mask(im) & ~(seam_band((H, W), 5) & inner)

content = np.zeros((H, W), bool)
fleuron = np.zeros((H, W), bool)
for pts in components(paint & inner):
    ys, xs = pts[:, 0], pts[:, 1]
    my, mx = ys.mean(), xs.mean()
    ci = max(i for i in range(1, 6) if XS[i] <= mx)
    ri = max(i for i in range(1, 3) if YS[i] <= my)
    is_fleuron = False
    for cx in (XS[ci], XS[ci + 1]):
        for cy in (YS[ri], YS[ri + 1]):
            near_corner = np.abs(xs - cx).max() < 98 and np.abs(ys - cy).max() < 98
            if near_corner and abs(mx - cx) + abs(my - cy) < 102:
                is_fleuron = True
    (fleuron if is_fleuron else content)[ys, xs] = True

seam_zone = seam_band((H, W), 14)
texture_ok = ~dilate(paint, 10) & ~seam_zone

hole_clean = dilate(content, 6) & ~dilate(fleuron, 2) & inner
hole_bare = dilate(paint | blot_mask(im, paint, seam_zone), 9)

save(erase(hole_clean, False), "clean")
save(erase(hole_bare, True), "bare")
Image.open(SOURCE).convert("RGB").save(WORK / "source.webp", quality=90, method=6)
print(f"work/clean.webp, work/bare.webp, work/source.webp: erased {int(content.sum())} px of logos")
