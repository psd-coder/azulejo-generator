import { context2d, createCanvas } from "./canvas";
import { hash } from "./noise";
import type { LabelStyle, LogoStyle, SprigSettings, TileStyle } from "./settings";

export type TileInk = {
  logo: HTMLCanvasElement | null;
  label: string;
  style: TileStyle;
};

export const fontSpec = (weight: number, size: number, font: string) =>
  `${weight} ${size}px "${font}"`;

// Space kept between a label and the corner sprigs, as a share of the tile.
const LABEL_MARGIN = 0.02;

// The width around the middle of the tile that the paint already on `ctx` leaves clear in
// the rows from `top` to `bottom`.
function clearWidth(ctx: CanvasRenderingContext2D, w: number, top: number, bottom: number) {
  const y0 = Math.max(0, Math.floor(top));
  const y1 = Math.min(ctx.canvas.height, Math.ceil(bottom));
  if (y1 <= y0) return w;
  const rows = ctx.getImageData(0, y0, w, y1 - y0).data;
  let half = w / 2;
  for (let i = 0; i < rows.length; i += 4) {
    if (rows[i]! < 250 || rows[i + 1]! < 250 || rows[i + 2]! < 250) {
      half = Math.min(half, Math.abs(((i / 4) % w) + 0.5 - w / 2));
    }
  }
  return 2 * half;
}

type Size = { w: number; h: number };

// The drawn size of a logo: the same area for any aspect ratio, kept inside the middle box of
// the tile that is `maxSize` of the tile on each side.
export function logoBox(tile: Size, style: TileStyle, ratio: number, maxSize: number) {
  const box = Math.min(tile.w, tile.h) * style.logoSize;
  const w = box * Math.sqrt(ratio);
  const h = box / Math.sqrt(ratio);
  const roomX = tile.w * (maxSize / 2 - Math.abs(style.logoX));
  const roomY = tile.h * (maxSize / 2 - Math.abs(style.logoY - 0.5));
  const fit = Math.max(0, Math.min(1, (2 * roomX) / w, (2 * roomY) / h));
  return { w: w * fit, h: h * fit };
}

// A tile on white with its four corner sprigs. The tile seed picks the sprigs and their small
// offsets. Sprig sizes and insets are shares of `unit`.
export function sprigInk(
  w: number,
  h: number,
  unit: number,
  seed: number,
  sprigs: HTMLCanvasElement[],
  sprig: SprigSettings,
): CanvasRenderingContext2D {
  const ctx = context2d(createCanvas(w, h), { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "multiply";
  const r = (n: number, k: number) => hash(k, n, seed);
  if (!sprigs.length) return ctx;
  for (let k = 0; k < 4; k++) {
    const art = sprigs[Math.floor(r(41, k) * sprigs.length)];
    if (!art) continue;
    const size = unit * (sprig.size + (r(43, k) - 0.5) * sprig.sizeJitter);
    const ratio = art.width / art.height;
    // A quarter turn swaps the sides of the tile, so the turned top left corner lands on the
    // next corner of a tile that is not square too.
    const [across, down] = k % 2 ? [h, w] : [w, h];
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate((k * Math.PI) / 2 + (r(47, k) - 0.5) * sprig.rotate);
    ctx.translate(-across / 2, -down / 2);
    const inset = unit * (sprig.inset + r(53, k) * sprig.insetJitter);
    ctx.drawImage(art, inset, inset, size * Math.sqrt(ratio), size / Math.sqrt(ratio));
    ctx.restore();
  }
  return ctx;
}

function setLabelFont(
  ctx: CanvasRenderingContext2D,
  style: TileStyle,
  label: LabelStyle,
  size: number,
) {
  ctx.font = fontSpec(label.weight, size, style.font);
  ctx.letterSpacing = `${style.tracking * size}px`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
}

// The largest label size in pixels that fits between the bottom sprigs on `ctx`. The room is
// measured at the size of the style.
export function labelFit(
  ctx: CanvasRenderingContext2D,
  text: string,
  style: TileStyle,
  label: LabelStyle,
): number {
  const { width: w, height: h } = ctx.canvas;
  const size = Math.min(w, h) * style.labelSize;
  setLabelFont(ctx, style, label, size);
  const metrics = ctx.measureText(text);
  const labelY = h * style.labelY;
  const top = labelY - metrics.actualBoundingBoxAscent;
  const bottom = labelY + metrics.actualBoundingBoxDescent;
  const room = Math.min(w * label.maxWidth, clearWidth(ctx, w, top, bottom) - 2 * w * LABEL_MARGIN);
  if (room <= 0) return 0;
  return metrics.width > 0 ? (size * room) / metrics.width : Infinity;
}

// The paint of a logo tile: the sprigs already on `ctx`, then the logo and the label drawn
// `labelSize` pixels high.
export function finishInk(
  ctx: CanvasRenderingContext2D,
  ink: TileInk,
  labelSize: number,
  logo: LogoStyle,
  label: LabelStyle,
): Uint8ClampedArray {
  const { width: w, height: h } = ctx.canvas;
  const { style } = ink;
  if (ink.logo) {
    const box = logoBox({ w, h }, style, ink.logo.width / ink.logo.height, logo.maxSize);
    const x = Math.round(w * (0.5 + style.logoX) - box.w / 2);
    ctx.drawImage(ink.logo, x, Math.round(h * style.logoY - box.h / 2), box.w, box.h);
  }
  if (ink.label && labelSize > 0) {
    setLabelFont(ctx, style, label, labelSize);
    ctx.fillStyle = label.color;
    ctx.fillText(ink.label, w / 2, h * style.labelY);
  }
  return ctx.getImageData(0, 0, w, h).data;
}

// A painted logo canvas sized for a tile, twice the drawn size so the paint stays crisp.
export const logoCanvasSize = (tile: Size, style: TileStyle, ratio: number, maxSize: number) => {
  const box = logoBox(tile, style, ratio, maxSize);
  return { w: Math.max(1, Math.round(box.w * 2)), h: Math.max(1, Math.round(box.h * 2)) };
};
