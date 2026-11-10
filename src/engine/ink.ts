import { context2d, createCanvas } from "./canvas";
import { hash } from "./noise";
import type { LabelStyle, LogoStyle, SprigSettings, TileStyle } from "./settings";

export type TileInk = {
  sprigs: HTMLCanvasElement[];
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

// The drawn size of a logo: the same area for any aspect ratio, kept inside the middle square
// of the tile whose side is `maxSize` of the tile.
export function logoBox(cell: number, style: TileStyle, ratio: number, maxSize: number) {
  const box = cell * style.logoSize;
  const w = box * Math.sqrt(ratio);
  const h = box / Math.sqrt(ratio);
  const roomX = cell * (maxSize / 2 - Math.abs(style.logoX));
  const roomY = cell * (maxSize / 2 - Math.abs(style.logoY - 0.5));
  const fit = Math.max(0, Math.min(1, (2 * roomX) / w, (2 * roomY) / h));
  return { w: w * fit, h: h * fit };
}

// The paint of a logo tile on white: four corner sprigs, the logo and the label. The tile
// seed picks the sprigs and their small offsets.
export function gridInk(
  w: number,
  h: number,
  seed: number,
  ink: TileInk,
  sprig: SprigSettings,
  logo: LogoStyle,
  label: LabelStyle,
): Uint8ClampedArray {
  const cell = w;
  const c = createCanvas(w, h);
  const ctx = context2d(c, { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "multiply";
  const r = (n: number, k: number) => hash(k, n, seed);
  if (ink.sprigs.length) {
    for (let k = 0; k < 4; k++) {
      const art = ink.sprigs[Math.floor(r(41, k) * ink.sprigs.length)];
      if (!art) continue;
      const size = cell * (sprig.size + (r(43, k) - 0.5) * sprig.sizeJitter);
      const ratio = art.width / art.height;
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate((k * Math.PI) / 2 + (r(47, k) - 0.5) * sprig.rotate);
      ctx.translate(-w / 2, -h / 2);
      const inset = cell * (sprig.inset + r(53, k) * sprig.insetJitter);
      ctx.drawImage(art, inset, inset, size * Math.sqrt(ratio), size / Math.sqrt(ratio));
      ctx.restore();
    }
  }
  const { style } = ink;
  let size = cell * style.labelSize;
  const setFont = () => {
    ctx.font = fontSpec(label.weight, size, style.font);
    ctx.letterSpacing = `${style.tracking * size}px`;
  };
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const labelY = cell * style.labelY;
  // The label shrinks to fit between the bottom sprigs, so the room is read before the logo
  // adds paint of its own.
  let room = 0;
  if (ink.label) {
    setFont();
    const text = ctx.measureText(ink.label);
    const top = labelY - text.actualBoundingBoxAscent;
    const bottom = labelY + text.actualBoundingBoxDescent;
    room = Math.min(
      cell * label.maxWidth,
      clearWidth(ctx, w, top, bottom) - 2 * cell * LABEL_MARGIN,
    );
    if (text.width > room) {
      size *= Math.max(0, room) / text.width;
      setFont();
    }
  }
  if (ink.logo) {
    const box = logoBox(cell, style, ink.logo.width / ink.logo.height, logo.maxSize);
    const x = Math.round(cell * (0.5 + style.logoX) - box.w / 2);
    ctx.drawImage(ink.logo, x, Math.round(cell * style.logoY - box.h / 2), box.w, box.h);
  }
  if (ink.label && room > 0) {
    ctx.fillStyle = label.color;
    ctx.fillText(ink.label, cell / 2, labelY);
  }
  return ctx.getImageData(0, 0, w, h).data;
}

// A painted logo canvas sized for a tile, twice the drawn size so the paint stays crisp.
export const logoCanvasSize = (cell: number, style: TileStyle, ratio: number, maxSize: number) => {
  const box = logoBox(cell, style, ratio, maxSize);
  return { w: Math.max(1, Math.round(box.w * 2)), h: Math.max(1, Math.round(box.h * 2)) };
};
