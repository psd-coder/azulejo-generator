import { context2d } from "./canvas";
import { FRAME } from "./geometry";
import { paintLayers, type Layers, type PaintLook } from "./paint";
import type { Steps } from "./steps";

export type Band = { w: number; h: number; data: Uint8ClampedArray };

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
