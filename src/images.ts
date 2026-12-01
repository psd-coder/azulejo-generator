import type { Assets } from "./assets";
import { rgb, type Rgb } from "./engine/math";
import { LAYER_NAMES, type LayerName, type Rect } from "./engine/paint";
import type { Ornament, RasterRequest, RenderAssets, TileImage } from "./engine/render";

// The image sources of the assets, decoded on the page. A worker cannot decode an SVG, so the
// page draws the ornament layers and tile images for the engine.

export type AssetManifest = Omit<RenderAssets, "rasterize">;

type Decoded = { w: number; h: number; layers: Partial<Record<LayerName, CanvasImageSource>> };

export async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

export const svgUrl = (svg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

export const imageUrl = (source: string) => (source.startsWith("data:") ? source : svgUrl(source));

function createCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function context2d(
  c: HTMLCanvasElement,
  options?: CanvasRenderingContext2DSettings,
): CanvasRenderingContext2D {
  const ctx = c.getContext("2d", options);
  if (!ctx) throw new Error("the browser gave no 2D canvas context");
  return ctx;
}

const isLayerName = (name: string): name is LayerName => LAYER_NAMES.some((n) => n === name);

// Turns every fill and stroke of a layer group black. A style rule wins over the fill and stroke
// attributes, so the shapes can keep their preview colours in the file.
const BLACK_LAYER =
  "<style>[fill]:not([fill=none]){fill:#000}[stroke]:not([stroke=none]){stroke:#000}</style>";

// Splits an ornament SVG into one black image for each colour layer. A layer is a traced
// `<path class="name" d="...">`, filled even-odd, or a drawn `<g class="name">` group whose
// shapes keep their own fills, strokes and transforms.
async function svgLayers(text: string): Promise<Decoded> {
  const head = text.match(/<svg[^>]*>/)?.[0];
  const size = head?.match(/width="([\d.]+)" height="([\d.]+)"/);
  if (!head || !size) throw new Error("an ornament SVG has no <svg> tag with width and height");
  const layers: Decoded["layers"] = {};
  const loads: Promise<void>[] = [];
  const load = (name: string, svg: string) => {
    if (!isLayerName(name)) return;
    loads.push(
      loadImage(svgUrl(svg)).then((img) => {
        layers[name] = img;
      }),
    );
  };
  for (const [, name = "", d = ""] of text.matchAll(/<path class="(\w+)"[^>]*? d="([^"]*)"/g)) {
    if (d.trim()) load(name, `${head}<path fill="#000" fill-rule="evenodd" d="${d}"/></svg>`);
  }
  for (const [, name = "", shapes = ""] of text.matchAll(
    /<g class="(\w+)"[^>]*>([\s\S]*?)<\/g>/g,
  )) {
    if (shapes.trim()) load(name, `${head}${BLACK_LAYER}<g fill="#000">${shapes}</g></svg>`);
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
async function rasterLayers(url: string): Promise<Decoded> {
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
  const layers: Decoded["layers"] = {};
  for (const [name, image] of images) {
    const layer = createCanvas(w, h);
    context2d(layer).putImageData(image, 0, 0);
    layers[name] = layer;
  }
  return { layers, w, h };
}

const TRIM_SIZE = 256;

// The part of a tile image that holds paint, as shares of the image size. Image files often
// have empty margins, and a trimmed image fills its box the same way whatever the margins are.
function trimBox(img: HTMLImageElement): Rect {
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
  return x1 < 0
    ? { x: 0, y: 0, w: 1, h: 1 }
    : { x: x0 / w, y: y0 / h, w: (x1 + 1 - x0) / w, h: (y1 + 1 - y0) / h };
}

type DecodedImage = { img: HTMLImageElement; crop: Rect };

// Short ids for source texts, so requests and cache keys do not copy a whole SVG.
const sourceIds = new Map<string, number>();
const sources: string[] = [];
const ornaments = new Map<number, Promise<Decoded>>();
const tileImages = new Map<number, Promise<DecodedImage>>();

function sourceId(text: string): number {
  let id = sourceIds.get(text);
  if (id === undefined) {
    id = sources.length;
    sources.push(text);
    sourceIds.set(text, id);
  }
  return id;
}

function sourceOf(id: number): string {
  const source = sources[id];
  if (source === undefined) throw new Error(`no image source has the id ${id}`);
  return source;
}

// A decode that failed is tried again next time.
function decodeOnce<TValue>(
  map: Map<number, Promise<TValue>>,
  id: number,
  decode: (source: string) => Promise<TValue>,
): Promise<TValue> {
  let value = map.get(id);
  if (!value) {
    value = decode(sourceOf(id));
    value.catch(() => map.delete(id));
    map.set(id, value);
  }
  return value;
}

// An ornament is a traced SVG text or a raster data URL.
const ornamentOf = (id: number) =>
  decodeOnce(ornaments, id, (source) =>
    source.startsWith("data:") ? rasterLayers(source) : svgLayers(source),
  );

const tileImageOf = (id: number) =>
  decodeOnce(tileImages, id, async (source) => {
    const img = await loadImage(imageUrl(source));
    return { img, crop: trimBox(img) };
  });

async function ornamentEntry(source: string): Promise<Ornament> {
  const id = sourceId(source);
  const { w, h, layers } = await ornamentOf(id);
  return { source: id, w, h, layers: LAYER_NAMES.filter((name) => layers[name]) };
}

async function tileImageEntry(source: string): Promise<TileImage> {
  const id = sourceId(source);
  const { img, crop } = await tileImageOf(id);
  return { source: id, ratio: (img.naturalWidth * crop.w) / (img.naturalHeight * crop.h) || 1 };
}

const manifests = new WeakMap<Assets, Promise<AssetManifest>>();

// What the engine needs to know about the assets before it asks for their pixels.
export function manifestOf(assets: Assets): Promise<AssetManifest> {
  let manifest = manifests.get(assets);
  if (!manifest) {
    manifest = (async () => {
      const [frame, borders, motifs, centres, imageEntries] = await Promise.all([
        ornamentEntry(assets.frame),
        Promise.all(
          Object.entries(assets.borders).map(async ([id, { edge, corner }]) => {
            const [edgeEntry, cornerEntry] = await Promise.all([edge, corner].map(ornamentEntry));
            return [id, { edge: edgeEntry, corner: cornerEntry }] as const;
          }),
        ),
        Promise.all(
          Object.entries(assets.motifs).map(async ([id, sources]) => {
            return [id, await Promise.all(sources.map(ornamentEntry))] as const;
          }),
        ),
        Promise.all(
          Object.entries(assets.centres).map(async ([id, source]) => {
            return [id, await ornamentEntry(source)] as const;
          }),
        ),
        Promise.all(
          Object.entries(assets.images).map(async ([id, source]) => {
            return [id, await tileImageEntry(source)] as const;
          }),
        ),
      ]);
      return {
        frame,
        borders: Object.fromEntries(borders),
        motifs: Object.fromEntries(motifs),
        centres: Object.fromEntries(centres),
        images: Object.fromEntries(imageEntries),
      };
    })();
    manifest.catch(() => manifests.delete(assets));
    manifests.set(assets, manifest);
  }
  return manifest;
}

// A tile image drawn from its trimmed part. The whole image is drawn and shifted, since a source
// rectangle on an SVG without a width and height falls in other units.
function trimmedImage({ img, crop }: DecodedImage, w: number, h: number): HTMLCanvasElement {
  const c = createCanvas(w, h);
  const fullW = w / crop.w;
  const fullH = h / crop.h;
  const ctx = context2d(c);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, -crop.x * fullW, -crop.y * fullH, fullW, fullH);
  return c;
}

// Draws the pixels that the engine asked for.
export async function rasterize(request: RasterRequest): Promise<ImageBitmap> {
  const { w, h } = request;
  if (request.kind === "image") {
    return createImageBitmap(trimmedImage(await tileImageOf(request.source), w, h));
  }
  const layer = (await ornamentOf(request.source)).layers[request.layer];
  if (!layer) throw new Error(`the ornament has no ${request.layer} layer`);
  const c = createCanvas(w, h);
  const ctx = context2d(c, { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  if (request.kind === "layer") ctx.drawImage(layer, 0, 0, w, h);
  else ctx.drawImage(layer, 0, 0, w, h, 0, 0, w, h);
  return createImageBitmap(c);
}
