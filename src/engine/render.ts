import { context2d, createCanvas, RenderCache, workerFonts, type Picture } from "./canvas";
import { BAND_SIZE, frameBand } from "./frame";
import { layout, type Layout, type Tile } from "./geometry";
import {
  finishInk,
  fontSpec,
  hyphenLines,
  labelFit,
  labelLines,
  logoCanvasSize,
  sprigInk,
  type TileInk,
} from "./ink";
import { mix, rgb, smoothstep } from "./math";
import { seedOf } from "./noise";
import { logoLayers, paintLayers, type LayerName, type Layers, type PaintLook } from "./paint";
import {
  blankTile,
  globalTileStyle,
  type HeroSettings,
  type LabelStyle,
  type Settings,
  type TileSettings,
  type TileStyle,
} from "./settings";
import { checkpoint, run, type Steps } from "./steps";
import { hashBytes, inSlotOrder, keepKeys, slotTiles } from "./tile-cache";
import { renderCell, sceneColors } from "./tile";

// An image source that the page holds and draws for the engine, such as an SVG that a worker
// cannot decode. `source` is the id the page gave it.
export type Ornament = { source: number; w: number; h: number; layers: LayerName[] };
export type Logo = { source: number; ratio: number };

// The pixels the engine asks the page for. A layer part is the top left `w` by `h` part of an
// ornament layer at source size. A layer is the whole ornament layer drawn `w` by `h`. A logo
// is its trimmed image drawn `w` by `h`.
export type RasterRequest =
  | { kind: "layerPart" | "layer"; source: number; layer: LayerName; w: number; h: number }
  | { kind: "logo"; source: number; w: number; h: number };

export type RenderAssets = {
  frame: Ornament;
  sprigs: Ornament[];
  // Logo by logo id. The aspect ratio is the one of the trimmed logo.
  logos: Record<string, Logo>;
  rasterize: (request: RasterRequest) => Promise<ImageBitmap>;
};

// `slot` names the kind of render, such as the fast preview, so that renders of one kind do
// not push the cached paint of another kind out. `fontFaces` settles when the label faces are
// in the font set.
export type RenderOptions = { signal: AbortSignal; slot: string; fontFaces: Promise<void> };

const FONT_WAIT_MS = 1500;
const LABEL_FLOOR = 0.5;
// Rasters are kept apart from the cache of painted layers, so a change of the paint settings
// does not ask the page for the frame layers again.
const RASTER_LIMIT = 96;

const cache = new RenderCache();
const rasters = new Map<string, Promise<ImageBitmap>>();

function rasterOf(assets: RenderAssets, request: RasterRequest): Promise<ImageBitmap> {
  const key = JSON.stringify(request);
  let raster = rasters.get(key);
  if (raster) rasters.delete(key);
  else {
    raster = assets.rasterize(request);
    raster.catch(() => {
      if (rasters.get(key) === raster) rasters.delete(key);
    });
  }
  rasters.set(key, raster);
  for (const old of rasters.keys()) {
    if (rasters.size <= RASTER_LIMIT) break;
    rasters.delete(old);
  }
  return raster;
}

async function ornamentLayers(
  assets: RenderAssets,
  art: Ornament,
  kind: "layerPart" | "layer",
  w: number,
  h: number,
): Promise<Layers> {
  const entries = await Promise.all(
    art.layers.map(async (layer) => {
      const request = { kind, source: art.source, layer, w, h };
      return [layer, await rasterOf(assets, request)] as const;
    }),
  );
  return { layers: Object.fromEntries(entries), w, h };
}

// The tiles of the grid in row-major order, one for each grid cell.
function gridTiles(settings: Settings): TileSettings[] {
  const { cols, rows } = settings.grid;
  return Array.from({ length: cols * rows }, (_, i) => settings.tiles[i] ?? blankTile(settings));
}

const styleOf = (settings: Settings, tile: TileSettings) =>
  tile.override ? tile.style : globalTileStyle(settings.logo, settings.label, tile.colorMode);

// Waits for the faces that the labels use. `labels` holds the label text by font. A font comes
// in faces for ranges of characters, and the text picks the faces to load.
async function waitForFonts(faces: Promise<void>, labels: Map<string, string>): Promise<void> {
  const fonts = workerFonts();
  const loads = faces
    .then(() =>
      Promise.all(
        [...labels].map(([spec, text]) => fonts.load(spec, text.replace(/\s/g, "") || " ")),
      ),
    )
    .catch(() => []);
  await Promise.race([loads, new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS))]);
}

async function paintedSprigs(
  assets: RenderAssets,
  lay: Layout,
  settings: Settings,
  look: PaintLook,
  lookKey: string,
  { signal, slot }: RenderOptions,
): Promise<Picture[]> {
  const { size, sizeJitter } = settings.sprigs;
  const largest = lay.inkUnit * (size + sizeJitter / 2);
  return Promise.all(
    assets.sprigs.map((art) => {
      // The largest size at which sprigInk draws the sprig, so the paint is never scaled up.
      const fit = largest / Math.sqrt(art.w * art.h);
      const w = Math.max(1, Math.ceil(art.w * fit));
      const h = Math.max(1, Math.ceil(art.h * fit));
      const key = `sprig:${art.source}:${w}x${h}:${lay.px}:${lookKey}`;
      return cache.get(key, slot, signal, async (signal) => {
        const layers = await ornamentLayers(assets, art, "layer", w, h);
        return run(paintLayers(layers, lay.px, look.painting.ornamentTone, look), signal);
      });
    }),
  );
}

async function paintedLogo(
  assets: RenderAssets,
  logo: Logo,
  lay: Layout,
  tile: TileSettings,
  settings: Settings,
  look: PaintLook,
  lookKey: string,
  { signal, slot }: RenderOptions,
): Promise<Picture> {
  const style = styleOf(settings, tile);
  const tileSize = { w: lay.cell, h: lay.cellH };
  const { w, h } = logoCanvasSize(tileSize, style, logo.ratio, settings.logo.maxSize);
  const unit = 2 * lay.px;
  const mode = style.colorMode;
  const key = `logo:${logo.source}:${w}x${h}:${mode}:${unit}:${lookKey}`;
  return cache.get(key, slot, signal, async (signal): Promise<Picture> => {
    const image = await rasterOf(assets, { kind: "logo", source: logo.source, w, h });
    if (mode === "original") return image;
    const art = logoLayers(image, mode);
    // The light layer of a logo holds its brightness, so it takes the paint from the logo tone
    // all the way to light blue, with edges as sharp as the blue paint.
    const { logoTone, edgeBlur } = look.painting;
    const painting = { ...look.painting, lightWeight: logoTone, lightBlur: edgeBlur };
    const logoLook = { ...look, painting };
    return run(paintLayers(art, unit, logoTone, logoLook), signal);
  });
}

// The lines of a tile label and the largest size at which they fit. A one-line label that
// would have to shrink below the size of its style wraps after a hyphen, when the label
// settings allow it and the two lines fit at a larger size.
function labelLayout(
  ctx: OffscreenCanvasRenderingContext2D,
  text: string,
  style: TileStyle,
  inkUnit: number,
  label: LabelStyle,
): { lines: string[]; fit: number } {
  const lines = labelLines(text);
  const [line, ...rest] = lines;
  if (line === undefined) return { lines, fit: Infinity };
  const fit = labelFit(ctx, lines, style, label);
  if (rest.length || !label.wrapHyphen || fit >= inkUnit * style.labelSize) return { lines, fit };
  const wrapped = hyphenLines(ctx, line, style, label);
  const wrappedFit = wrapped.length > 1 ? labelFit(ctx, wrapped, style, label) : 0;
  return wrappedFit > fit ? { lines: wrapped, fit: wrappedFit } : { lines, fit };
}

// The paint of every logo tile, by grid index. Labels without their own style share one
// size: the largest size at which each of them fits between its sprigs, up to the label size
// of the settings. A tile without room for its label, or a very long label, would shrink
// every label to nothing, so the shared size stays at least LABEL_FLOOR of the label size.
// A label with its own style keeps its size unless it does not fit.
// `labelSize` is the size of the labels on the tiles without their own style, as a share of
// `inkUnit`. All of them share the size that fits the longest one.
function gridInks(
  lay: Layout,
  settings: Settings,
  tiles: TileSettings[],
  sprigs: Picture[],
  logos: (Picture | null)[],
): { inks: Map<number, Uint8ClampedArray>; labelSize: number } {
  const drafts = lay.tiles.flatMap((tile) => {
    if (tile.kind !== "grid") return [];
    const entry = tiles[tile.index];
    if (!entry) return [];
    const seed = seedOf(tile.i0, tile.j0, settings.grid.seed + 1);
    const ctx = sprigInk(tile.w, tile.h, lay.inkUnit, seed, sprigs, settings.sprigs);
    const style = styleOf(settings, entry);
    const { lines, fit } = labelLayout(ctx, entry.label, style, lay.inkUnit, settings.label);
    return [{ index: tile.index, entry, ctx, style, lines, fit }];
  });
  const cap = lay.inkUnit * settings.label.size;
  const fits = drafts
    .filter((draft) => !draft.entry.override && draft.lines.length && draft.fit > 0)
    .map((draft) => draft.fit);
  const shared = Math.max(cap * LABEL_FLOOR, Math.min(cap, ...fits));
  const inks = new Map(
    drafts.map(({ index, entry, ctx, style, lines, fit }) => {
      const size = entry.override ? Math.min(lay.inkUnit * style.labelSize, fit) : shared;
      const ink: TileInk = { logo: logos[index] ?? null, lines, style };
      return [index, finishInk(ctx, ink, size, settings.logo, settings.label)];
    }),
  );
  return { inks, labelSize: shared / lay.inkUnit };
}

// The corner sprigs of a wall tile, picked by its own seed as on a logo tile.
function wallInk(
  tile: Tile,
  lay: Layout,
  settings: Settings,
  sprigs: Picture[],
): Uint8ClampedArray {
  const seed = seedOf(tile.i0, tile.j0, settings.grid.seed + 1);
  const ctx = sprigInk(tile.w, tile.h, lay.inkUnit, seed, sprigs, settings.sprigs);
  return ctx.getImageData(0, 0, tile.w, tile.h).data;
}

// Fades the wall out around the panel, into transparency or into the page colour. The fade
// runs from `fadeStart` to `fadeEnd` of the way from the panel to the image edge. The wall
// also shows at `outerOpacity`, while the panel stays opaque.
function* fadeWall(image: ImageData, lay: Layout, hero: HeroSettings): Steps<void> {
  const { width, height, panel } = lay;
  const page = rgb(hero.pageColor);
  const data = image.data;
  const fade = (distance: number, room: number) => {
    const share = room > 0 ? distance / room : 1;
    if (hero.fadeEnd <= hero.fadeStart) return share < hero.fadeStart ? 1 : 0;
    return 1 - smoothstep(hero.fadeStart, hero.fadeEnd, share);
  };
  const panelR = panel.x + panel.w;
  const panelB = panel.y + panel.h;
  const fadeXs = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    if (x < panel.x) fadeXs[x] = fade(panel.x - x, panel.x);
    else if (x > panelR) fadeXs[x] = fade(x - panelR, width - panelR);
    else fadeXs[x] = 1;
  }
  for (let y = 0; y < height; y++) {
    if (y % 16 === 0) yield;
    let fy = 1;
    if (y < panel.y) fy = fade(panel.y - y, panel.y);
    else if (y > panelB) fy = fade(y - panelB, height - panelB);
    const panelRow = y >= panel.y && y < panelB;
    for (let x = 0; x < width; x++) {
      const inPanel = panelRow && x >= panel.x && x < panelR;
      const a = fadeXs[x]! * fy * (inPanel ? 1 : hero.outerOpacity);
      if (a >= 1) continue;
      const o = (y * width + x) * 4;
      if (hero.transparent) {
        data[o + 3] = 255 * a;
        continue;
      }
      for (let c = 0; c < 3; c++) data[o + c] = mix(page[c]!, data[o + c]!, a);
    }
  }
}

// A drop shadow under the panel: the panel is lifted off the image, the shadow goes below it,
// and the panel goes back on top.
function dropShadow(out: OffscreenCanvas, lay: Layout, strength: number): void {
  const { x, y, w, h } = lay.panel;
  const panel = createCanvas(w, h);
  context2d(panel).drawImage(out, -x, -y);
  const ctx = context2d(out);
  ctx.save();
  ctx.shadowColor = `rgba(70, 45, 10, ${strength})`;
  ctx.shadowBlur = lay.column * 0.03;
  ctx.shadowOffsetY = lay.column * 0.01;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.drawImage(panel, x, y);
}

// The cache key of each tile: everything `renderCell` reads for it. A wall tile without paint
// does not depend on the paint settings, so a paint slider keeps the wall.
function tileKeys(
  lay: Layout,
  settings: Settings,
  inks: (Uint8ClampedArray | null)[],
  bandKey: string,
): string[] {
  const { glaze, shape, grout, wear, grime, depth, surface, palette, painting } = settings;
  const { cell, cellH, px, panel, frameScale, frameTop, frameSide, sideStretch } = lay;
  const scene = JSON.stringify([
    [glaze, shape, grout, wear, grime, depth, surface, palette, settings.grid.seed],
    [cell, cellH, px, panel, frameScale, frameTop, frameSide, sideStretch],
  ]);
  const paint = JSON.stringify(painting);
  return lay.tiles.map((tile, i) => {
    const place = [tile.kind, tile.x0, tile.y0, tile.w, tile.h, tile.i0, tile.i1, tile.j0, tile.j1];
    const ink = inks[i];
    let own = "";
    if (tile.kind === "frame") own = `${paint}|${bandKey}`;
    else if (ink) own = `${paint}|${hashBytes(ink)}`;
    return `${place.join(",")}|${own}|${scene}`;
  });
}

export type Rendered = { canvas: OffscreenCanvas; labelSize: number };

// Draws the author hero: a wall of tiles with the framed panel of logo tiles in it. `scale`
// is 1 for the export, 2880 px wide. `labelSize` is the label size that the tiles without their
// own style show.
export async function render(
  settings: Settings,
  scale: number,
  assets: RenderAssets,
  options: RenderOptions,
): Promise<Rendered> {
  const { signal, slot } = options;
  await checkpoint(signal);
  const lay = layout(settings, scale);
  const look = { painting: settings.painting, palette: settings.palette };
  const lookKey = JSON.stringify(look);
  const tiles = gridTiles(settings);
  const labels = new Map<string, string>();
  for (const tile of tiles) {
    const spec = fontSpec(settings.label, 40, styleOf(settings, tile).font);
    labels.set(spec, (labels.get(spec) ?? "") + tile.label);
  }

  const unit = lay.px / lay.frameScale;
  const { frame } = assets;
  const bandKey = `band:${frame.source}:${unit}:${lookKey}`;
  const [band, sprigs, logos] = await Promise.all([
    cache.get(bandKey, slot, signal, async (signal) => {
      const quarter = await ornamentLayers(assets, frame, "layerPart", BAND_SIZE.w, BAND_SIZE.h);
      return run(frameBand(quarter, unit, settings.painting.ornamentTone, look), signal);
    }),
    paintedSprigs(assets, lay, settings, look, lookKey, options),
    Promise.all(
      tiles.map((tile) => {
        const logo = assets.logos[tile.logo];
        return logo ? paintedLogo(assets, logo, lay, tile, settings, look, lookKey, options) : null;
      }),
    ),
    waitForFonts(options.fontFaces, labels),
  ]);
  signal.throwIfAborted();
  cache.sweep(slot);

  const scene = { settings, layout: lay, band, colors: sceneColors(settings) };
  const gridInk = gridInks(lay, settings, tiles, sprigs, logos);
  const inks = lay.tiles.map((tile) => {
    if (tile.kind === "grid") return gridInk.inks.get(tile.index) ?? null;
    if (tile.kind === "wall" && settings.hero.outerCorners) {
      return wallInk(tile, lay, settings, sprigs);
    }
    return null;
  });
  const keys = tileKeys(lay, settings, inks, bandKey);
  const pixels = await inSlotOrder(slot, async () => {
    signal.throwIfAborted();
    const cached = slotTiles(slot, lay.width, lay.height);
    keepKeys(cached, keys);
    const drawn = new ImageData(cached.pixels, lay.width, lay.height);
    for (const [i, tile] of lay.tiles.entries()) {
      const key = keys[i]!;
      if (cached.valid.has(key)) continue;
      renderCell(drawn, tile, scene, inks[i] ?? null);
      await checkpoint(signal);
      cached.valid.add(key);
    }
    return new Uint8ClampedArray(cached.pixels);
  });

  const out = createCanvas(lay.width, lay.height);
  const ctx = context2d(out);
  const image = new ImageData(pixels, lay.width, lay.height);
  await run(fadeWall(image, lay, settings.hero), signal);
  ctx.putImageData(image, 0, 0);
  if (settings.hero.shadow > 0) dropShadow(out, lay, settings.hero.shadow);
  return { canvas: out, labelSize: gridInk.labelSize };
}
