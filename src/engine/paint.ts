import { context2d, createCanvas, loadImage, svgUrl } from "./canvas";
import { clamp, mix, rgb, smoothstep, type Rgb } from "./math";
import { fbm, noise } from "./noise";
import type { ColorMode, PaintingSettings, PaletteSettings } from "./settings";

export type PaintedMode = Exclude<ColorMode, "original">;

export type LayerName = "blue" | "light" | "dark" | "yellow" | "navy";

export type Layers = {
  layers: Partial<Record<LayerName, CanvasImageSource>>;
  w: number;
  h: number;
};

export type Rect = { x: number; y: number; w: number; h: number };

const isLayerName = (name: string): name is LayerName =>
  ["blue", "light", "dark", "yellow", "navy"].includes(name);

// Splits a traced SVG into one black image for each colour layer.
export async function svgLayers(text: string): Promise<Layers> {
  const head = text.match(/<svg[^>]*>/)?.[0];
  const size = head?.match(/width="([\d.]+)" height="([\d.]+)"/);
  if (!head || !size) throw new Error("an ornament SVG has no <svg> tag with width and height");
  const layers: Layers["layers"] = {};
  const loads: Promise<void>[] = [];
  for (const [, name = "", d = ""] of text.matchAll(/<path class="(\w+)"[^>]*? d="([^"]*)"/g)) {
    if (!d.trim() || !isLayerName(name)) continue;
    const svg = `${head}<path fill="#000" fill-rule="evenodd" d="${d}"/></svg>`;
    loads.push(
      loadImage(svgUrl(svg)).then((img) => {
        layers[name] = img;
      }),
    );
  }
  await Promise.all(loads);
  return { layers, w: Number(size[1]), h: Number(size[2]) };
}

// The fill colours of the traced layers. A light or dark patch lies on blue paint.
const TRACED_COLORS: [Rgb, LayerName[]][] = [
  [rgb("#3a66be"), ["blue"]],
  [rgb("#86aaed"), ["blue", "light"]],
  [rgb("#0c3589"), ["blue", "dark"]],
  [rgb("#f4b50b"), ["yellow"]],
  [rgb("#232f39"), ["navy"]],
  [[255, 255, 255], []],
];

// Splits a raster ornament into the same layers as a traced SVG. Each pixel joins the layers
// of the traced colour closest to it, and white stands for bare glaze.
export async function rasterLayers(url: string): Promise<Layers> {
  const img = await loadImage(url);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const ctx = context2d(createCanvas(w, h), { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0);
  const src = ctx.getImageData(0, 0, w, h).data;
  const images = new Map<LayerName, ImageData>();
  for (let i = 0; i < src.length; i += 4) {
    let best = TRACED_COLORS[0]!;
    let bestDistance = Infinity;
    for (const entry of TRACED_COLORS) {
      const [color] = entry;
      const distance =
        (src[i]! - color[0]) ** 2 + (src[i + 1]! - color[1]) ** 2 + (src[i + 2]! - color[2]) ** 2;
      if (distance < bestDistance) {
        best = entry;
        bestDistance = distance;
      }
    }
    for (const name of best[1]) {
      let image = images.get(name);
      if (!image) {
        image = ctx.createImageData(w, h);
        images.set(name, image);
      }
      image.data[i + 3] = 255;
    }
  }
  const layers: Layers["layers"] = {};
  for (const [name, image] of images) {
    const layer = createCanvas(w, h);
    context2d(layer).putImageData(image, 0, 0);
    layers[name] = layer;
  }
  return { layers, w, h };
}

const TRIM_SIZE = 256;
const trims = new WeakMap<HTMLImageElement, Rect>();

// The part of a logo image that holds paint, as shares of the image size. Logo files often
// have empty margins, and a trimmed logo fills its box the same way whatever the margins are.
export function trimBox(img: HTMLImageElement): Rect {
  const known = trims.get(img);
  if (known) return known;
  const iw = img.naturalWidth || TRIM_SIZE;
  const ih = img.naturalHeight || TRIM_SIZE;
  const fit = TRIM_SIZE / Math.max(iw, ih);
  const w = Math.max(1, Math.round(iw * fit));
  const h = Math.max(1, Math.round(ih * fit));
  const ctx = context2d(createCanvas(w, h), { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3]! < 8) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  const box =
    x1 < 0
      ? { x: 0, y: 0, w: 1, h: 1 }
      : { x: x0 / w, y: y0 / h, w: (x1 + 1 - x0) / w, h: (y1 + 1 - y0) / h };
  trims.set(img, box);
  return box;
}

// A logo drawn as it is, from its trimmed part. The whole image is drawn and shifted, since
// a source rectangle on an SVG without a width and height falls in other units.
export function logoImage(img: HTMLImageElement, w: number, h: number): HTMLCanvasElement {
  const c = createCanvas(w, h);
  const crop = trimBox(img);
  const fullW = w / crop.w;
  const fullH = h / crop.h;
  const ctx = context2d(c);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, -crop.x * fullW, -crop.y * fullH, fullW, fullH);
  return c;
}

// Splits a logo into paint layers. Every coloured part is blue paint, and white parts stand
// for the bare glaze. In tonal and accent modes the light layer holds the brightness of each
// part, so dark parts stay deep blue and bright parts turn light blue. Accent mode also turns
// warm hues into yellow paint.
export function logoLayers(img: HTMLImageElement, w: number, h: number, mode: PaintedMode): Layers {
  const c = logoImage(img, w, h);
  const src = context2d(c, { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const make = () => {
    const layer = createCanvas(w, h);
    const lctx = context2d(layer);
    return { layer, lctx, image: lctx.createImageData(w, h) };
  };
  const blue = make();
  const light = make();
  const yellow = make();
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
        continue;
      }
    }
    blue.image.data[i + 3] = paint * 255;
    if (mode !== "mono") light.image.data[i + 3] = paint * clamp(max ** 0.9 * 1.05) * 255;
  }
  for (const item of [blue, light, yellow]) item.lctx.putImageData(item.image, 0, 0);
  if (mode === "mono") return { layers: { blue: blue.layer }, w, h };
  return { layers: { blue: blue.layer, light: light.layer, yellow: yellow.layer }, w, h };
}

// Brush streaks: noise smeared along each stroke. The direction runs along the edge of the
// softened shape, so the streaks follow the curve of a scroll or a petal. `unit` is the number
// of output pixels for one source pixel.
function streaks(
  shape: Float32Array,
  mask: Float32Array,
  w: number,
  h: number,
  unit: number,
  seed: number,
  look: PaintingSettings,
): Float32Array {
  const tx = new Float32Array(w * h).fill(1);
  const ty = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = shape[i + 1]! - shape[i - 1]!;
      const gy = shape[i + w]! - shape[i - w]!;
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
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mask[i]! < 0.02) continue;
      let sum = 0;
      let count = 0;
      for (const dir of [1, -1]) {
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

// Paints flat layers by hand: pigment pools at the rim of a stroke, the light and dark layers
// turn into soft tone, the wash is uneven and the edges are soft. `unit` is the number of
// output pixels for one source pixel, so the brush keeps its size at any output size. `base`
// is the tone of the blue paint between light blue (0) and deep blue (1).
export function paintLayers(
  { layers }: Layers,
  src: Rect,
  width: number,
  height: number,
  unit: number,
  base: number,
  { painting: p, palette }: PaintLook,
): HTMLCanvasElement {
  const w = Math.round(width);
  const h = Math.round(height);
  const read = (name: LayerName, blur: number) => {
    const layer = layers[name];
    if (!layer) return null;
    const c = createCanvas(w, h);
    const ctx = context2d(c, { willReadFrequently: true });
    if (blur > 0) ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(layer, src.x, src.y, src.w, src.h, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    const a = new Float32Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]! / 255;
    return a;
  };
  const seed = p.seed * 1013;
  const blue = read("blue", p.edgeBlur * unit);
  const blueIn = read("blue", p.innerBlur * unit);
  const light = read("light", p.lightBlur * unit);
  const dark = read("dark", p.darkBlur * unit);
  const yellow = read("yellow", p.yellowEdgeBlur * unit);
  const yellowIn = read("yellow", p.yellowInnerBlur * unit);
  const navy = read("navy", p.navyBlur * unit);
  const blueStreaks = blue && blueIn && streaks(blueIn, blue, w, h, unit, seed + 405, p);
  const yellowStreaks = yellow && yellowIn && streaks(yellowIn, yellow, w, h, unit, seed + 407, p);
  const lightBlue = rgb(palette.lightBlue);
  const deepBlue = rgb(palette.deepBlue);
  const yellowColor = rgb(palette.yellow);
  const orange = rgb(palette.orange);
  const navyColor = rgb(palette.navy);
  const out = createCanvas(w, h);
  const octx = context2d(out);
  const image = octx.createImageData(w, h);
  const o = image.data;
  const c: Rgb = [255, 255, 255];
  const over = (from: Rgb, to: Rgb, tone: number, a: number) => {
    for (let j = 0; j < 3; j++) c[j] = c[j]! * (1 - a) + mix(from[j]!, to[j]!, tone) * a;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const nx = x / unit;
      const ny = y / unit;
      const mottle = fbm(nx / p.mottleScale, ny / p.mottleScale, seed + 401) - 0.5;
      const fine = noise(nx / 3, ny / 3, seed + 403) - 0.5;
      c[0] = c[1] = c[2] = 255;
      if (blue && blueIn && blueStreaks && blue[i]! > 0.002) {
        const rim = clamp((blue[i]! - blueIn[i]!) * 2.2);
        const streak = blueStreaks[i]!;
        const highlight = smoothstep(0.62, 0.95, streak) * (1 - rim * 0.7);
        const shadow = smoothstep(0.38, 0.1, streak);
        const tone = clamp(
          base +
            p.darkWeight * (dark ? dark[i]! : 0) -
            p.lightWeight * (light ? light[i]! : 0) +
            p.rimWeight * rim +
            mottle * p.mottle +
            fine * 0.04 -
            highlight * p.highlight +
            shadow * p.shadow,
        );
        over(lightBlue, deepBlue, tone, blue[i]! * clamp(0.82 + 0.22 * tone + fine * 0.06));
      }
      if (yellow && yellowIn && yellowStreaks && yellow[i]! > 0.002) {
        const rim = clamp((yellow[i]! - yellowIn[i]!) * 1.8);
        const streak = yellowStreaks[i]!;
        const tone = clamp(
          0.1 +
            p.yellowRim * rim +
            mottle * p.mottle * 1.2 -
            smoothstep(0.6, 0.9, streak) * 0.25 +
            smoothstep(0.4, 0.12, streak) * 0.2,
        );
        over(yellowColor, orange, tone, yellow[i]! * clamp(0.9 + fine * 0.06));
      }
      if (navy && navy[i]! > 0.002) over(navyColor, navyColor, 0, navy[i]! * p.navyOpacity);
      o[i * 4] = c[0];
      o[i * 4 + 1] = c[1];
      o[i * 4 + 2] = c[2];
      o[i * 4 + 3] = 255;
    }
  }
  octx.putImageData(image, 0, 0);
  return out;
}
