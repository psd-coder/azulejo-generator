import { context2d, createCanvas, type Picture } from "./canvas";
import { clamp, mix, rgb, smoothstep, type Rgb } from "./math";
import { fbm, noise } from "./noise";
import type { ColorMode, PaintingSettings, PaletteSettings } from "./settings";
import type { Steps } from "./steps";

export type PaintedMode = Exclude<ColorMode, "original">;

export const LAYER_NAMES = ["blue", "light", "dark", "yellow", "ochre", "navy"] as const;

export type LayerName = (typeof LAYER_NAMES)[number];

// The colour layers of an ornament or a tile image, each one as large as the painted result.
export type Layers = {
  layers: Partial<Record<LayerName, Picture>>;
  w: number;
  h: number;
};

export type Rect = { x: number; y: number; w: number; h: number };

// The painting settings that shape the paint fields: the blurs, the seed and the brush streaks.
// The other painting settings and the palette only colour the fields, so a change of them keeps
// the fields.
const BRUSH_SETTINGS = [
  "seed",
  "edgeBlur",
  "innerBlur",
  "lightBlur",
  "darkBlur",
  "yellowEdgeBlur",
  "yellowInnerBlur",
  "navyBlur",
  "streakStep",
  "streakGrain",
  "streakLength",
  "streakContrast",
] as const satisfies readonly (keyof PaintingSettings)[];

export type Brush = Pick<PaintingSettings, (typeof BRUSH_SETTINGS)[number]>;

export const brushKey = (brush: Brush) => JSON.stringify(BRUSH_SETTINGS.map((name) => brush[name]));

// The alpha of a blurred paint layer, one byte for each pixel. ALPHA turns a byte into the share
// it stands for. The bytes take a quarter of the memory of the shares, and the table gives the
// same 32-bit values that an array of shares would hold.
type Alpha = Uint8Array;

const ALPHA = Float32Array.from({ length: 256 }, (_, k) => k / 255);

// The alpha of a paint layer at its edge blur and at its inner blur, and the brush streaks
// along it, one value for each pixel.
type Stroke = { edge: Alpha; inner: Alpha; streaks: Float32Array };

// The paint of some layers before it has colours: the alpha of each layer at its blur, with the
// strokes of the blue and the yellow paint. A layer that the picture lacks is null.
export type PaintFields = {
  w: number;
  h: number;
  blue: Stroke | null;
  yellow: Stroke | null;
  light: Alpha | null;
  dark: Alpha | null;
  ochre: Alpha | null;
  navy: Alpha | null;
};

// Splits a tile image into paint layers. Every coloured part is blue paint, and white parts stand
// for the bare glaze. In tonal and accent modes the light layer holds the brightness of each
// part, so dark parts stay deep blue and bright parts turn light blue. Accent mode also turns
// warm hues into yellow paint, and the ochre layer moves red, orange and dark parts towards the
// dark accent, so an image in several warm colours keeps them apart.
export function imageLayers(image: Picture, mode: PaintedMode): Layers {
  const { width: w, height: h } = image;
  const ctx = context2d(createCanvas(w, h), { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const src = ctx.getImageData(0, 0, w, h).data;
  const make = () => {
    const layer = createCanvas(w, h);
    const lctx = context2d(layer);
    return { layer, lctx, image: lctx.createImageData(w, h) };
  };
  const blue = make();
  const light = make();
  const yellow = make();
  const ochre = make();
  for (let i = 0; i < src.length; i += 4) {
    const a = (src[i + 3] ?? 0) / 255;
    if (!a) continue;
    const r = (src[i] ?? 0) / 255;
    const g = (src[i + 1] ?? 0) / 255;
    const b = (src[i + 2] ?? 0) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const chroma = max - min;
    const paint = a * (1 - smoothstep(0.86, 0.97, lum) * (1 - smoothstep(0.08, 0.2, chroma)));
    if (mode === "accent" && chroma > 0.22) {
      let hue = 0;
      if (max === r) hue = (((g - b) / chroma) * 60 + 360) % 360;
      else if (max === g) hue = ((b - r) / chroma) * 60 + 120;
      else hue = ((r - g) / chroma) * 60 + 240;
      if (hue < 78 || hue > 345) {
        yellow.image.data[i + 3] = paint * 255;
        const warmHue = hue > 180 ? hue - 360 : hue;
        const deep = Math.max(smoothstep(40, 5, warmHue), smoothstep(0.7, 0.35, lum));
        ochre.image.data[i + 3] = paint * deep * 255;
        continue;
      }
    }
    blue.image.data[i + 3] = paint * 255;
    if (mode !== "mono") light.image.data[i + 3] = paint * clamp(max ** 0.9 * 1.05) * 255;
  }
  for (const item of [blue, light, yellow, ochre]) item.lctx.putImageData(item.image, 0, 0);
  if (mode === "mono") return { layers: { blue: blue.layer }, w, h };
  const layers = { blue: blue.layer, light: light.layer, yellow: yellow.layer, ochre: ochre.layer };
  return { layers, w, h };
}

// Brush streaks: noise smeared along each stroke. The direction runs along the edge of the
// softened shape, so the streaks follow the curve of a scroll or a petal. `unit` is the number
// of output pixels for one source pixel.
function* streaks(
  shape: Alpha,
  mask: Alpha,
  w: number,
  h: number,
  unit: number,
  seed: number,
  look: Brush,
): Steps<Float32Array> {
  const tx = new Float32Array(w * h).fill(1);
  const ty = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = ALPHA[shape[i + 1]!]! - ALPHA[shape[i - 1]!]!;
      const gy = ALPHA[shape[i + w]!]! - ALPHA[shape[i - w]!]!;
      if (gx === 0 && gy === 0) continue;
      const len = Math.hypot(gx, gy);
      if (len > 1e-4) {
        tx[i] = -gy / len;
        ty[i] = gx / len;
      }
    }
  }
  const out = new Float32Array(w * h).fill(0.5);
  const step = look.streakStep * unit;
  const grain = look.streakGrain * unit;
  for (let y = 0; y < h; y++) {
    yield;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (ALPHA[mask[i]!]! < 0.02) continue;
      let sum = 0;
      let count = 0;
      for (let dir = 1; dir >= -1; dir -= 2) {
        let qx = x;
        let qy = y;
        let dx = tx[i]!;
        let dy = ty[i]!;
        for (let n = 0; n < look.streakLength; n++) {
          if (qx < 0 || qy < 0 || qx >= w || qy >= h) break;
          const j = (qy | 0) * w + (qx | 0);
          let nx = tx[j]!;
          let ny = ty[j]!;
          if (nx * dx + ny * dy < 0) {
            nx = -nx;
            ny = -ny;
          }
          sum += noise(qx / grain, qy / grain, seed);
          count++;
          dx = nx;
          dy = ny;
          qx += dx * step * dir;
          qy += dy * step * dir;
        }
      }
      out[i] = clamp((sum / count - 0.5) * look.streakContrast + 0.5);
    }
  }
  return out;
}

export type PaintLook = { painting: PaintingSettings; palette: PaletteSettings };

// Blurs the layers and draws the brush streaks of the blue and the yellow paint. `unit` is the
// number of output pixels for one source pixel, so the brush keeps its size at any output size.
export function* paintFields(
  { layers, w, h }: Layers,
  unit: number,
  brush: Brush,
): Steps<PaintFields> {
  const read = (name: LayerName, blur: number) => {
    const layer = layers[name];
    if (!layer) return null;
    const c = createCanvas(w, h);
    const ctx = context2d(c, { willReadFrequently: true });
    if (blur > 0) ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(layer, 0, 0);
    const d = ctx.getImageData(0, 0, w, h).data;
    const a = new Uint8Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]!;
    return a;
  };
  const seed = brush.seed * 1013;
  function* stroke(name: LayerName, edgeBlur: number, innerBlur: number, streakSeed: number) {
    const edge = read(name, edgeBlur * unit);
    const inner = read(name, innerBlur * unit);
    if (!edge || !inner) return null;
    const lines = yield* streaks(inner, edge, w, h, unit, seed + streakSeed, brush);
    return { edge, inner, streaks: lines };
  }
  const blue = yield* stroke("blue", brush.edgeBlur, brush.innerBlur, 405);
  const light = read("light", brush.lightBlur * unit);
  const dark = read("dark", brush.darkBlur * unit);
  const yellow = yield* stroke("yellow", brush.yellowEdgeBlur, brush.yellowInnerBlur, 407);
  const ochre = read("ochre", brush.yellowEdgeBlur * unit);
  const navy = read("navy", brush.navyBlur * unit);
  return { w, h, blue, yellow, light, dark, ochre, navy };
}

// Colours the paint fields by hand: pigment pools at the rim of a stroke, the light and dark
// layers turn into soft tone, the wash is uneven and the edges are soft. `unit` is the one the
// fields were painted with. `base` is the tone of the blue paint between light blue (0) and
// deep blue (1).
export function* colourFields(
  { w, h, blue, yellow, light, dark, ochre, navy }: PaintFields,
  unit: number,
  base: number,
  { painting: p, palette }: PaintLook,
): Steps<OffscreenCanvas> {
  const seed = p.seed * 1013;
  const paintLight = rgb(palette.paintLight);
  const paintDark = rgb(palette.paintDark);
  const accentLight = rgb(palette.accentLight);
  const accentDark = rgb(palette.accentDark);
  const outline = rgb(palette.outline);
  const out = createCanvas(w, h);
  const octx = context2d(out);
  const image = octx.createImageData(w, h);
  const o = image.data;
  const c: Rgb = [255, 255, 255];
  const over = (from: Rgb, to: Rgb, tone: number, a: number) => {
    for (let j = 0; j < 3; j++) c[j] = c[j]! * (1 - a) + mix(from[j]!, to[j]!, tone) * a;
  };
  for (let y = 0; y < h; y++) {
    yield;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const blueEdge = blue ? ALPHA[blue.edge[i]!]! : 0;
      const yellowEdge = yellow ? ALPHA[yellow.edge[i]!]! : 0;
      const navyShare = navy ? ALPHA[navy[i]!]! : 0;
      // A pixel without paint stays white, whatever the noise there is.
      if (blueEdge <= 0.002 && yellowEdge <= 0.002 && navyShare <= 0.002) {
        o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = o[i * 4 + 3] = 255;
        continue;
      }
      const nx = x / unit;
      const ny = y / unit;
      const mottle = fbm(nx / p.mottleScale, ny / p.mottleScale, seed + 401) - 0.5;
      const fine = noise(nx / 3, ny / 3, seed + 403) - 0.5;
      c[0] = c[1] = c[2] = 255;
      if (blue && blueEdge > 0.002) {
        const rim = clamp((blueEdge - ALPHA[blue.inner[i]!]!) * 2.2);
        const streak = blue.streaks[i]!;
        const highlight = smoothstep(0.62, 0.95, streak) * (1 - rim * 0.7);
        const shadow = smoothstep(0.38, 0.1, streak);
        const tone = clamp(
          base +
            p.darkWeight * (dark ? ALPHA[dark[i]!]! : 0) -
            p.lightWeight * (light ? ALPHA[light[i]!]! : 0) +
            p.rimWeight * rim +
            mottle * p.mottle +
            fine * 0.04 -
            highlight * p.highlight +
            shadow * p.shadow,
        );
        over(paintLight, paintDark, tone, blueEdge * clamp(0.82 + 0.22 * tone + fine * 0.06));
      }
      if (yellow && yellowEdge > 0.002) {
        const rim = clamp((yellowEdge - ALPHA[yellow.inner[i]!]!) * 1.8);
        const streak = yellow.streaks[i]!;
        const tone = clamp(
          0.1 +
            (ochre ? ALPHA[ochre[i]!]! : 0) +
            p.yellowRim * rim +
            mottle * p.mottle * 1.2 -
            smoothstep(0.6, 0.9, streak) * 0.25 +
            smoothstep(0.4, 0.12, streak) * 0.2,
        );
        over(accentLight, accentDark, tone, yellowEdge * clamp(0.9 + fine * 0.06));
      }
      if (navyShare > 0.002) over(outline, outline, 0, navyShare * p.navyOpacity);
      o[i * 4] = c[0];
      o[i * 4 + 1] = c[1];
      o[i * 4 + 2] = c[2];
      o[i * 4 + 3] = 255;
    }
  }
  octx.putImageData(image, 0, 0);
  return out;
}
