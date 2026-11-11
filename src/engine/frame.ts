import { context2d } from "./canvas";
import { FRAME, type Layout } from "./geometry";
import type { Rgb } from "./math";
import { paintLayers, type Layers, type PaintLook } from "./paint";
import type { Steps } from "./steps";

export type Band = { w: number; h: number; data: Uint8ClampedArray };

const SIDE_SPAN = FRAME.sideMid - FRAME.top;
// A side that does not join its corner shifts the strip, so the flower is in the middle of
// the side tiles.
const SIDE_SHIFT = FRAME.side / 2 - FRAME.flower;

// The top left quarter of the frame at source size: the corner, half of the top strip and
// half of a side strip.
export const BAND_SIZE = { w: FRAME.topMid + 40, h: FRAME.sideMid + 40 } as const;

// Paints the quarter of the frame. `quarter` holds the frame layers cut to BAND_SIZE.
export function* frameBand(
  quarter: Layers,
  unit: number,
  base: number,
  look: PaintLook,
): Steps<Band> {
  const { w, h } = quarter;
  const c = yield* paintLayers(quarter, unit, base, look);
  const data = context2d(c, { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  return { w, h, data };
}

export function sampleBand(band: Band, sx: number, sy: number, out: Rgb): void {
  if (sx < 0 || sy < 0 || sx >= band.w - 1 || sy >= band.h - 1) {
    out[0] = out[1] = out[2] = 255;
    return;
  }
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const tx = sx - x0;
  const ty = sy - y0;
  const i = (y0 * band.w + x0) * 4;
  const j = i + band.w * 4;
  const d = band.data;
  for (let c = 0; c < 3; c++) {
    const top = d[i + c]! * (1 - tx) + d[i + 4 + c]! * tx;
    const bottom = d[j + c]! * (1 - tx) + d[j + 4 + c]! * tx;
    out[c] = top * (1 - ty) + bottom * ty;
  }
}

// A side shows the side strip of the source with its flower in the middle. A side close to
// the source length stretches and joins its corner. A shorter or longer side runs out from
// the flower at the source scale and folds back where the strip ends, and it meets the corner
// at the seam below the corner tile.
function sideMap(lay: Layout, qy: number): number {
  const fromMiddle = (lay.panel.h / 2 - qy) / lay.frameScale;
  if (lay.sideStretch) return FRAME.sideMid - fromMiddle * lay.sideStretch;
  const t = fromMiddle % (2 * SIDE_SPAN);
  return FRAME.sideMid - (t <= SIDE_SPAN ? t : 2 * SIDE_SPAN - t);
}

// The paint of the frame at a point of the panel. The panel is mirrored around both of its
// middle lines.
export function bandPaint(band: Band, lay: Layout, x: number, y: number, out: Rgb): void {
  const s = lay.frameScale;
  const qx = Math.min(x, lay.panel.w - x);
  const qy = Math.min(y, lay.panel.h - y);
  if (qy < lay.frameTop) return sampleBand(band, qx / s, qy / s, out);
  if (qx < lay.frameSide) {
    return sampleBand(band, qx / s - (lay.sideStretch ? 0 : SIDE_SHIFT), sideMap(lay, qy), out);
  }
  out[0] = out[1] = out[2] = 255;
}
