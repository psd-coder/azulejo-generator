"""Shared by the build steps: the source image, its tile seams, its paint and the filters."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "source" / "azulejo.png"
WORK = ROOT / "work"
# The generator draws from images 1.875 times the size of the source.
ATLAS_SIZE = (2880, 1920)

# Tile seams measured in the 1536x1024 source.
XS = [0, 86, 367, 634, 904, 1171, 1445, 1536]
YS = [0, 189, 528, 836, 1024]


def load_source():
    return np.asarray(Image.open(SOURCE).convert("RGB")).astype(np.float32)


def to_img(mask):
    return Image.fromarray((mask * 255).astype(np.uint8))


def dilate(mask, r):
    return np.asarray(to_img(mask).filter(ImageFilter.MaxFilter(2 * r + 1))) > 127


def box1d(a, r, axis):
    pad = [(0, 0)] * a.ndim
    pad[axis] = (r + 1, r)
    c = np.cumsum(np.pad(a, pad, mode="edge"), axis=axis, dtype=np.float64)
    n = a.shape[axis]
    hi = [slice(None)] * a.ndim
    lo = [slice(None)] * a.ndim
    hi[axis] = slice(2 * r + 1, 2 * r + 1 + n)
    lo[axis] = slice(0, n)
    return ((c[tuple(hi)] - c[tuple(lo)]) / (2 * r + 1)).astype(np.float32)


def blur(a, r, passes=3):
    for _ in range(passes):
        a = box1d(box1d(a, r, 0), r, 1)
    return a


def pushpull(img, w):
    """Fills the pixels of weight 0 from the pixels around them, coarse to fine."""
    h, wd = w.shape
    if h <= 2 or wd <= 2 or w.min() > 0.999:
        mean = (img * w[..., None]).sum((0, 1)) / max(w.sum(), 1e-6)
        return img * w[..., None] + mean * (1 - w[..., None])
    hp, wp = h + h % 2, wd + wd % 2
    ip = np.pad(img * w[..., None], ((0, hp - h), (0, wp - wd), (0, 0)))
    wpad = np.pad(w, ((0, hp - h), (0, wp - wd)))
    ws = wpad.reshape(hp // 2, 2, wp // 2, 2).sum((1, 3))
    cs = ip.reshape(hp // 2, 2, wp // 2, 2, 3).sum((1, 3))
    coarse = pushpull(cs / np.maximum(ws, 1e-6)[..., None], np.minimum(ws, 1.0))
    up = np.repeat(np.repeat(coarse, 2, 0), 2, 1)[:h, :wd]
    up = box1d(box1d(up, 1, 0), 1, 1)
    return img * w[..., None] + up * (1 - w[..., None])


def paint_mask(im):
    """Marks the blue and the yellow paint."""
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    # Glaze highlights are near-white with a cold tint, so a blue pixel must also be darker
    # than a highlight or clearly bluer than neutral.
    paint = (((r - b) < 22) & ((r < 243) | ((r - b) < -8))) | ((g - b) > 48)
    return np.asarray(to_img(paint).filter(ImageFilter.MedianFilter(3))) > 127


def blot_mask(im, paint, seams):
    """Marks the dark low-chroma blots that sit next to some ornaments.

    They fall outside the colour test of `paint_mask`.
    """
    lum = 0.299 * im[..., 0] + 0.587 * im[..., 1] + 0.114 * im[..., 2]
    return (lum < 175) & dilate(paint, 14) & ~seams


def seam_band(shape, reach):
    """Marks the pixels within `reach` of a tile seam."""
    band = np.zeros(shape, bool)
    for sx in XS:
        band[:, max(sx - reach, 0) : sx + reach + 1] = True
    for sy in YS:
        band[max(sy - reach, 0) : sy + reach + 1, :] = True
    return band


def save_atlas(img, name):
    """Saves `img` at the atlas size as work/<name>.webp."""
    WORK.mkdir(exist_ok=True)
    big = img.resize(ATLAS_SIZE, Image.LANCZOS)
    big = big.filter(ImageFilter.UnsharpMask(radius=1.4, percent=55, threshold=0))
    big.save(WORK / f"{name}.webp", quality=90, method=6)
