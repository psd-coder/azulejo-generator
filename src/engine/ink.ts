import { context2d, createCanvas } from "./canvas";
import { hash } from "./noise";
import type { LabelStyle, SprigSettings, TileStyle } from "./settings";

export type TileInk = {
  sprigs: HTMLCanvasElement[];
  logo: HTMLCanvasElement | null;
  label: string;
  style: TileStyle;
};

export const fontSpec = (weight: number, size: number, font: string) =>
  `${weight} ${size}px "${font}"`;

// The paint of a logo tile on white: four corner sprigs, the logo and the label. The tile
// seed picks the sprigs and their small offsets.
export function gridInk(
  w: number,
  h: number,
  seed: number,
  ink: TileInk,
  sprig: SprigSettings,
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
  if (ink.logo) {
    const ratio = ink.logo.width / ink.logo.height;
    const box = cell * style.logoSize;
    const lw = box * Math.sqrt(ratio);
    const lh = box / Math.sqrt(ratio);
    const x = Math.round(cell * (0.5 + style.logoX) - lw / 2);
    ctx.drawImage(ink.logo, x, Math.round(cell * style.logoY - lh / 2), lw, lh);
  }
  if (ink.label) {
    let size = cell * style.labelSize;
    const setFont = () => {
      ctx.font = fontSpec(label.weight, size, style.font);
      ctx.letterSpacing = `${style.tracking * size}px`;
    };
    setFont();
    const width = ctx.measureText(ink.label).width;
    const room = cell * label.maxWidth;
    if (width > room) {
      size *= room / width;
      setFont();
    }
    ctx.fillStyle = label.color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(ink.label, cell / 2, cell * style.labelY);
  }
  return ctx.getImageData(0, 0, w, h).data;
}

// A painted logo canvas sized for a tile, twice the drawn size so the paint stays crisp.
export const logoCanvasSize = (cell: number, style: TileStyle, ratio: number) => {
  const box = cell * style.logoSize;
  return {
    w: Math.max(1, Math.round(box * Math.sqrt(ratio) * 2)),
    h: Math.max(1, Math.round((box / Math.sqrt(ratio)) * 2)),
  };
};
