import { context2d, createCanvas, type Picture } from "./canvas";
import { hash } from "./noise";
import { MOTIFS } from "./ornaments";
import type { CentreSettings, LabelStyle, SprigSettings, TileStyle } from "./settings";

export type TileInk = {
  image: Picture | null;
  lines: string[];
  style: TileStyle;
};

export const fontSpec = (label: LabelStyle, size: number, font: string) =>
  `${label.italic ? "italic " : ""}${label.weight} ${size}px "${font}"`;

// The lines of a label, split at the line breaks the user typed.
export const labelLines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

// Space kept between a label and the corner sprigs, as a share of the tile.
const LABEL_MARGIN = 0.02;

// The width around the middle of the tile that the paint already on `ctx` leaves clear in
// the rows from `top` to `bottom`.
function clearWidth(
  ctx: OffscreenCanvasRenderingContext2D,
  w: number,
  top: number,
  bottom: number,
) {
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

// The share of the tile that a tile image keeps clear along each edge, so it stays off the bevel.
const IMAGE_MARGIN = 0.08;

// The drawn size of a tile image: the same area for any aspect ratio, shrunk to stay
// `IMAGE_MARGIN` inside the tile edges wherever it sits.
function imageBox(tile: Size, style: TileStyle, ratio: number) {
  const box = Math.min(tile.w, tile.h) * style.logoSize;
  const w = box * Math.sqrt(ratio);
  const h = box / Math.sqrt(ratio);
  const roomX = tile.w * (0.5 - IMAGE_MARGIN - Math.abs(style.logoX));
  const roomY = tile.h * (0.5 - IMAGE_MARGIN - Math.abs(style.logoY - 0.5));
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
  sprigs: Picture[],
  sprig: SprigSettings,
): OffscreenCanvasRenderingContext2D {
  const ctx = context2d(createCanvas(w, h), { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "multiply";
  const r = (n: number, k: number) => hash(k, n, seed);
  if (!sprigs.length) return ctx;
  // A joined motif is centred on each corner without jitter, so the tiles that meet there show
  // the four quarters of one motif.
  if (MOTIFS[sprig.motif].joined) {
    const art = sprigs[0]!;
    const size = 2 * unit * sprig.size;
    const ratio = art.width / art.height;
    const [dw, dh] = [size * Math.sqrt(ratio), size / Math.sqrt(ratio)];
    for (const [x, y] of [
      [0, 0],
      [w, 0],
      [0, h],
      [w, h],
    ] as const) {
      ctx.drawImage(art, x - dw / 2, y - dh / 2, dw, dh);
    }
    return ctx;
  }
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

type Box = { x: number; y: number; w: number; h: number };

// Where a centre motif lands on a tile: `centre.size` of `unit` wide, moved from the middle of
// the tile by its offsets.
export function centreBox(tile: Size, art: Picture, centre: CentreSettings, unit: number): Box {
  const size = unit * centre.size;
  const ratio = art.width / art.height;
  const [w, h] = [size * Math.sqrt(ratio), size / Math.sqrt(ratio)];
  const x = tile.w * (0.5 + centre.x) - w / 2;
  const y = tile.h * (0.5 + centre.y) - h / 2;
  return { x, y, w, h };
}

export const centreInk = (ctx: OffscreenCanvasRenderingContext2D, art: Picture, box: Box) =>
  ctx.drawImage(art, box.x, box.y, box.w, box.h);

function setLabelFont(
  ctx: OffscreenCanvasRenderingContext2D,
  style: TileStyle,
  label: LabelStyle,
  size: number,
) {
  ctx.font = fontSpec(label, size, style.font);
  ctx.letterSpacing = `${style.tracking * size}px`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
}

// The middle of each line of a label block that is centred on the label Y of the style.
const lineCentres = (count: number, labelY: number, lineHeight: number) =>
  Array.from({ length: count }, (_, i) => labelY + (i - (count - 1) / 2) * lineHeight);

// The largest label size in pixels at which every line fits between the sprigs on `ctx`. The
// room is the width that the sprigs leave clear over the whole block, measured at the size of
// the style. A smaller block stays inside those rows, since it is centred at the same height.
export function labelFit(
  ctx: OffscreenCanvasRenderingContext2D,
  lines: string[],
  style: TileStyle,
  label: LabelStyle,
): number {
  const { width: w, height: h } = ctx.canvas;
  const size = Math.min(w, h) * style.labelSize;
  setLabelFont(ctx, style, label, size);
  const metrics = lines.map((line) => ctx.measureText(line));
  const first = metrics[0];
  const last = metrics[metrics.length - 1];
  if (!first || !last) return Infinity;
  const centres = lineCentres(lines.length, h * style.labelY, size * label.lineHeight);
  const top = centres[0]! - first.actualBoundingBoxAscent;
  const bottom = centres[centres.length - 1]! + last.actualBoundingBoxDescent;
  const room = Math.min(w * label.maxWidth, clearWidth(ctx, w, top, bottom) - 2 * w * LABEL_MARGIN);
  if (room <= 0) return 0;
  const widest = Math.max(...metrics.map((m) => m.width));
  return widest > 0 ? (size * room) / widest : Infinity;
}

// The label split in two lines after one of its hyphens, the split with the narrowest wider
// line. A label without a hyphen stays one line.
export function hyphenLines(
  ctx: OffscreenCanvasRenderingContext2D,
  text: string,
  style: TileStyle,
  label: LabelStyle,
): string[] {
  setLabelFont(ctx, style, label, Math.min(ctx.canvas.width, ctx.canvas.height) * style.labelSize);
  let best = [text];
  let bestWidth = Infinity;
  for (let i = text.indexOf("-"); i !== -1; i = text.indexOf("-", i + 1)) {
    if (i === 0 || i === text.length - 1) continue;
    const lines = [text.slice(0, i + 1), text.slice(i + 1)];
    const width = Math.max(...lines.map((line) => ctx.measureText(line).width));
    if (width < bestWidth) {
      best = lines;
      bestWidth = width;
    }
  }
  return best;
}

// The paint of a panel tile: the sprigs already on `ctx`, then the image and the label drawn
// `labelSize` pixels high.
export function finishInk(
  ctx: OffscreenCanvasRenderingContext2D,
  ink: TileInk,
  labelSize: number,
  label: LabelStyle,
): Uint8ClampedArray {
  const { width: w, height: h } = ctx.canvas;
  const { style } = ink;
  if (ink.image) {
    const { width, height } = ink.image;
    const box = imageBox({ w, h }, style, width / height);
    const x = Math.round(w * (0.5 + style.logoX) - box.w / 2);
    ctx.drawImage(ink.image, x, Math.round(h * style.logoY - box.h / 2), box.w, box.h);
  }
  if (ink.lines.length && labelSize > 0) {
    setLabelFont(ctx, style, label, labelSize);
    ctx.fillStyle = label.color;
    const centres = lineCentres(ink.lines.length, h * style.labelY, labelSize * label.lineHeight);
    ink.lines.forEach((line, i) => ctx.fillText(line, w / 2, centres[i]!));
  }
  return ctx.getImageData(0, 0, w, h).data;
}

// A painted image canvas sized for a tile, twice the drawn size so the paint stays crisp.
export const imageCanvasSize = (tile: Size, style: TileStyle, ratio: number) => {
  const box = imageBox(tile, style, ratio);
  return { w: Math.max(1, Math.round(box.w * 2)), h: Math.max(1, Math.round(box.h * 2)) };
};
