import { context2d, createCanvas, RenderCache, workerFonts, type Picture } from "./canvas";
import { BAND_SIZE, frameBand } from "./frame";
import { layout, type Layout, type Tile } from "./geometry";
import {
  centreBox,
  centreInk,
  finishInk,
  fontSpec,
  hyphenLines,
  labelFit,
  labelLines,
  imageCanvasSize,
  sprigInk,
  type TileInk,
} from "./ink";
import { mix, rgb, smoothstep } from "./math";
import { seedOf } from "./noise";
import {
  CENTRES,
  isTiledBorder,
  MOTIFS,
  type BorderId,
  type CentreId,
  type MotifId,
} from "./ornaments";
import {
  brushKey,
  colourFields,
  imageLayers,
  paintFields,
  type Brush,
  type LayerName,
  type Layers,
  type PaintFields,
  type PaintLook,
} from "./paint";
import {
  blankTile,
  globalTileStyle,
  type LabelStyle,
  type Settings,
  type TileSettings,
  type TileStyle,
} from "./settings";
import { checkpoint, run, type Steps } from "./steps";
import { shadeGrout } from "./grout";
import { hashBytes, inSlotOrder, keepKeys, slotTiles } from "./tile-cache";
import { CELL_FOLDERS, CELL_LAYOUT, renderCell, sceneColors } from "./tile";

// An image source that the page holds and draws for the engine, such as an SVG that a worker
// cannot decode. `source` is the id the page gave it.
export type Ornament = { source: number; w: number; h: number; layers: LayerName[] };
export type TileImage = { source: number; ratio: number };

// The pixels the engine asks the page for. A layer part is the top left `w` by `h` part of an
// ornament layer at source size. A layer is the whole ornament layer drawn `w` by `h`. An
// image is the trimmed part of a tile image drawn `w` by `h`.
export type RasterRequest =
  | { kind: "layerPart" | "layer"; source: number; layer: LayerName; w: number; h: number }
  | { kind: "image"; source: number; w: number; h: number };

export type RenderAssets = {
  frame: Ornament;
  // The edge tile and the corner tile of each tiled border.
  borders: Partial<Record<BorderId, { edge: Ornament; corner: Ornament }>>;
  // The pictures of each corner motif: one for a joined motif, the pool of mixed sprigs.
  motifs: Partial<Record<MotifId, Ornament[]>>;
  // The picture of each centre motif.
  centres: Partial<Record<CentreId, Ornament>>;
  // Tile image by image id. The aspect ratio is the one of the trimmed image.
  images: Record<string, TileImage>;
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

// The settings folders that the inks of the tiles read: the sprigs, centre motifs, tile images
// and labels. The ink cache keys by them, so a function that draws ink gets only these.
const INK_FOLDERS = [
  "grid",
  "sprigs",
  "centre",
  "label",
  "logo",
  "wall",
] as const satisfies readonly (keyof Settings)[];

type InkSettings = Pick<Settings, (typeof INK_FOLDERS)[number]>;

const styleOf = (settings: InkSettings, tile: TileSettings) =>
  tile.override ? tile.style : globalTileStyle(settings.logo, settings.label, tile.colorMode);

// The characters of a label text that pick the font faces to load.
const fontText = (text: string) => text.replace(/\s/g, "") || " ";

// Waits for the faces that the labels use. `labels` holds the label text by font. A font comes
// in faces for ranges of characters, and the text picks the faces to load.
async function waitForFonts(faces: Promise<void>, labels: Map<string, string>): Promise<void> {
  const fonts = workerFonts();
  const loads = faces
    .then(() => Promise.all([...labels].map(([spec, text]) => fonts.load(spec, fontText(text)))))
    .catch(() => []);
  await Promise.race([loads, new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS))]);
}

// A paint built in two cached steps. The fields change only with the layers and the brush
// settings, and the colours with the rest of the look, so a change of the palette or of a tone
// keeps the blurs and the streaks. `id` names the layers, such as an ornament at one size, and
// `key` names the coloured result. Both entries are asked for on every render, so the fields
// stay while their colours do.
type PaintJob<TResult> = {
  id: string;
  key: string;
  unit: number;
  brush: Brush;
  layers: () => Promise<Layers>;
  colour: (fields: PaintFields) => Steps<TResult>;
};

async function paintedInSteps<TResult>(
  job: PaintJob<TResult>,
  { signal, slot }: RenderOptions,
): Promise<TResult> {
  const fieldsKey = `fields:${job.id}:${job.unit}:${brushKey(job.brush)}`;
  const fields = await cache.get(fieldsKey, slot, signal, async (s) =>
    run(paintFields(await job.layers(), job.unit, job.brush), s),
  );
  return cache.get(job.key, slot, signal, (s) => run(job.colour(fields), s));
}

// The paint of an ornament drawn `w` by `h`, in the tone of the ornaments.
function paintedOrnament(
  assets: RenderAssets,
  art: Ornament,
  w: number,
  h: number,
  lay: Layout,
  look: PaintLook,
  lookKey: string,
  options: RenderOptions,
): Promise<OffscreenCanvas> {
  const id = `ornament:${art.source}:${w}x${h}`;
  return paintedInSteps(
    {
      id,
      key: `${id}:${lay.px}:${lookKey}`,
      unit: lay.px,
      brush: look.painting,
      layers: () => ornamentLayers(assets, art, "layer", w, h),
      colour: (fields) => colourFields(fields, lay.px, look.painting.ornamentTone, look),
    },
    options,
  );
}

async function paintedSprigs(
  assets: RenderAssets,
  lay: Layout,
  settings: Settings,
  look: PaintLook,
  lookKey: string,
  options: RenderOptions,
): Promise<Picture[]> {
  const { motif, size, sizeJitter } = settings.sprigs;
  const pictures = assets.motifs[motif];
  if (!pictures) throw new Error(`the corner motif ${motif} has no pictures`);
  // A joined motif is drawn whole, `size` from its middle to each side.
  const largest = MOTIFS[motif].joined
    ? 2 * lay.inkUnit * size
    : lay.inkUnit * (size + sizeJitter / 2);
  return Promise.all(
    pictures.map((art) => {
      // The largest size at which sprigInk draws the sprig, so the paint is never scaled up.
      const fit = largest / Math.sqrt(art.w * art.h);
      const w = Math.max(1, Math.ceil(art.w * fit));
      const h = Math.max(1, Math.ceil(art.h * fit));
      return paintedOrnament(assets, art, w, h, lay, look, lookKey, options);
    }),
  );
}

// The centre motif at the size that centreInk draws it, or null for none.
async function paintedCentre(
  assets: RenderAssets,
  lay: Layout,
  settings: Settings,
  look: PaintLook,
  lookKey: string,
  options: RenderOptions,
): Promise<Picture | null> {
  const { motif, size } = settings.centre;
  if (!CENTRES[motif].file) return null;
  const art = assets.centres[motif];
  if (!art) throw new Error(`the centre motif ${motif} has no picture`);
  const fit = (lay.inkUnit * size) / Math.sqrt(art.w * art.h);
  const w = Math.max(1, Math.ceil(art.w * fit));
  const h = Math.max(1, Math.ceil(art.h * fit));
  return paintedOrnament(assets, art, w, h, lay, look, lookKey, options);
}

async function paintedImage(
  assets: RenderAssets,
  image: TileImage,
  lay: Layout,
  box: Pick<Tile, "w" | "h">,
  tile: TileSettings,
  settings: Settings,
  look: PaintLook,
  lookKey: string,
  options: RenderOptions,
): Promise<Picture> {
  const style = styleOf(settings, tile);
  const { w, h } = imageCanvasSize(box, style, image.ratio, settings.logo.maxSize);
  const raster = () => rasterOf(assets, { kind: "image", source: image.source, w, h });
  const mode = style.colorMode;
  if (mode === "original") return raster();
  const unit = 2 * lay.px;
  // The light layer of a tile image holds its brightness, so it takes the paint from the image
  // tone all the way to light blue, with edges as sharp as the blue paint.
  const { logoTone, edgeBlur } = look.painting;
  const painting = { ...look.painting, lightWeight: logoTone, lightBlur: edgeBlur };
  const imageLook = { ...look, painting };
  const id = `image:${image.source}:${w}x${h}:${mode}`;
  return paintedInSteps(
    {
      id,
      key: `${id}:${unit}:${lookKey}`,
      unit,
      brush: painting,
      layers: async () => imageLayers(await raster(), mode),
      colour: (fields) => colourFields(fields, unit, logoTone, imageLook),
    },
    options,
  );
}

// The paint of a tiled border: the edge tile of the top and bottom strips, the same tile at the
// length of a side tile, and the corner tile. Each is painted at the size of its tile.
type BorderPaint = { edge: Picture; side: Picture; corner: Picture };

async function paintedBorder(
  assets: RenderAssets,
  lay: Layout,
  look: PaintLook,
  lookKey: string,
  options: RenderOptions,
): Promise<BorderPaint> {
  const art = assets.borders[lay.border];
  if (!art) throw new Error(`the border ${lay.border} has no tiles`);
  const piece = (ornament: Ornament, w: number, h: number) =>
    paintedOrnament(assets, ornament, w, h, lay, look, lookKey, options);
  const bw = lay.frameSide;
  const [edge, side, corner] = await Promise.all([
    piece(art.edge, lay.cell, bw),
    piece(art.edge, lay.cellH, bw),
    piece(art.corner, bw, bw),
  ]);
  return { edge, side, corner };
}

// The paint of one tile of a tiled border. The pieces are drawn for the top left corner and the
// top strip, so each side turns them a quarter more, clockwise around the panel.
function borderInk(tile: Tile, lay: Layout, paint: BorderPaint): Uint8ClampedArray {
  const { panel } = lay;
  const left = tile.x0 === panel.x;
  const right = tile.x0 + tile.w === panel.x + panel.w;
  const top = tile.y0 === panel.y;
  const bottom = tile.y0 + tile.h === panel.y + panel.h;
  const [turn, piece] =
    top && left
      ? [0, paint.corner]
      : top && right
        ? [1, paint.corner]
        : bottom && right
          ? [2, paint.corner]
          : bottom && left
            ? [3, paint.corner]
            : top
              ? [0, paint.edge]
              : right
                ? [1, paint.side]
                : bottom
                  ? [2, paint.edge]
                  : [3, paint.side];
  const ctx = context2d(createCanvas(tile.w, tile.h), { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, tile.w, tile.h);
  ctx.translate(tile.w / 2, tile.h / 2);
  ctx.rotate((turn * Math.PI) / 2);
  ctx.drawImage(piece, -piece.width / 2, -piece.height / 2);
  return ctx.getImageData(0, 0, tile.w, tile.h).data;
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

// The paint of every panel tile, by grid index. Labels without their own style share one
// size: the largest size at which each of them fits between its sprigs, up to the label size
// of the settings. A tile without room for its label, or a very long label, would shrink
// every label to nothing, so the shared size stays at least LABEL_FLOOR of the label size.
// A label with its own style keeps its size unless it does not fit.
// `labelSize` is the size of the labels on the tiles without their own style, as a share of
// `inkUnit`. All of them share the size that fits the longest one.
function gridInks(
  lay: Layout,
  settings: InkSettings,
  tiles: TileSettings[],
  sprigs: Picture[],
  centre: Picture | null,
  images: (Picture | null)[],
): { inks: Map<number, Uint8ClampedArray>; labelSize: number } {
  const drafts = lay.tiles.flatMap((tile) => {
    if (tile.kind !== "grid") return [];
    const entry = tiles[tile.index];
    if (!entry) return [];
    const seed = seedOf(tile.i0, tile.j0, settings.grid.seed + 1);
    const ctx = sprigInk(tile.w, tile.h, lay.inkUnit, seed, sprigs, settings.sprigs);
    if (centre && !images[tile.index] && !labelLines(entry.label).length) {
      centreInk(ctx, centre, centreBox(tile, centre, settings.centre, lay.inkUnit));
    }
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
      const ink: TileInk = { image: images[index] ?? null, lines, style };
      return [index, finishInk(ctx, ink, size, settings.logo, settings.label)];
    }),
  );
  return { inks, labelSize: shared / lay.inkUnit };
}

// The corner sprigs of a wall tile, picked by its own seed as on a panel tile, and its centre
// motif, each when the wall settings show them. A tile without room for the centre motif, such
// as a narrow tile beside the frame, goes without it, since it would be cut at the tile edge.
function wallInk(
  tile: Tile,
  lay: Layout,
  settings: InkSettings,
  sprigs: Picture[],
  centre: Picture | null,
): Uint8ClampedArray {
  const seed = seedOf(tile.i0, tile.j0, settings.grid.seed + 1);
  const corners = settings.wall.sprigs ? sprigs : [];
  const ctx = sprigInk(tile.w, tile.h, lay.inkUnit, seed, corners, settings.sprigs);
  if (centre && settings.wall.centres) {
    const box = centreBox(tile, centre, settings.centre, lay.inkUnit);
    const fits = box.x >= 0 && box.y >= 0 && box.x + box.w <= tile.w && box.y + box.h <= tile.h;
    if (fits) centreInk(ctx, centre, box);
  }
  return ctx.getImageData(0, 0, tile.w, tile.h).data;
}

// Fades the wall out around the panel, into transparency or into the background colour. On
// each side the fade runs from `fadeStart` to `fadeEnd` of the wall on that side. The wall also
// shows at its opacity, while the panel stays opaque.
function* fadeWall(image: ImageData, lay: Layout, settings: Settings): Steps<void> {
  const { width, height, panel } = lay;
  const { wall } = settings;
  const { transparent } = settings.image;
  const background = rgb(settings.image.background);
  const data = image.data;
  const fade = (distance: number, room: number) => {
    const share = room > 0 ? distance / room : 1;
    if (wall.fadeEnd <= wall.fadeStart) return share < wall.fadeStart ? 1 : 0;
    return 1 - smoothstep(wall.fadeStart, wall.fadeEnd, share);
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
      const a = fadeXs[x]! * fy * (inPanel ? 1 : wall.opacity);
      if (a >= 1) continue;
      const o = (y * width + x) * 4;
      if (transparent) {
        data[o + 3] = 255 * a;
        continue;
      }
      for (let c = 0; c < 3; c++) data[o + c] = mix(background[c]!, data[o + c]!, a);
    }
  }
}

// How far the outline of the panel tiles can lie inside the panel box: half the grout, the
// edge wobble, tilt, shift and rotation, and the rounded corner.
function outlineReach(settings: Settings, cell: number): number {
  const { shape, grout } = settings;
  const turn = Math.sin((shape.rotate * Math.PI) / 180) / 2;
  const wobble = shape.wobble + shape.edgeFine + shape.tilt + shape.shift + turn;
  return Math.ceil(cell * (grout.width / 2 + wobble + shape.corner * 0.3)) + 1;
}

// The panel as a mask. Near the panel edge it is the alpha that the tile shader wrote, the
// share of each pixel that a tile covers, so the mask has the outline of the tiles. Further in
// it is solid, so the grout between the panel tiles stays in the panel. Then the pixels are
// made opaque, since the image shows the grout too.
function* panelMask(
  pixels: Uint8ClampedArray,
  lay: Layout,
  reach: number | null,
): Steps<ImageData | null> {
  const { x, y, w, h } = lay.panel;
  const mask = reach === null ? null : new ImageData(w, h);
  for (let row = 0; row < lay.height; row++) {
    if (row % 16 === 0) yield;
    const start = row * lay.width * 4;
    const py = row - y;
    const inPanel = mask && py >= 0 && py < h;
    for (let col = 0; col < lay.width; col++) {
      const o = start + col * 4 + 3;
      const px = col - x;
      if (inPanel && reach !== null && px >= 0 && px < w) {
        const fromEdge = Math.min(px, py, w - 1 - px, h - 1 - py);
        mask.data[(py * w + px) * 4 + 3] = fromEdge < reach ? pixels[o]! : 255;
      }
      pixels[o] = 255;
    }
  }
  return mask;
}

// Moves a shadow this far past the image, so only the shadow of a shape lands on it.
const SHADOW_OFFSET = 100000;

// A drop shadow around the panel. The shadow takes the outline of the panel tiles, so it
// follows their rounded corners. The panel goes back on top of it.
function dropShadow(out: OffscreenCanvas, lay: Layout, mask: ImageData, strength: number): void {
  const { x, y, w, h } = lay.panel;
  const shape = createCanvas(w, h);
  context2d(shape).putImageData(mask, 0, 0);
  const panel = createCanvas(w, h);
  const panelCtx = context2d(panel);
  panelCtx.drawImage(out, -x, -y);
  panelCtx.globalCompositeOperation = "destination-in";
  panelCtx.drawImage(shape, 0, 0);
  const ctx = context2d(out);
  ctx.save();
  ctx.shadowColor = `rgba(70, 45, 10, ${strength})`;
  ctx.shadowBlur = w * 0.03;
  ctx.shadowOffsetX = SHADOW_OFFSET;
  ctx.shadowOffsetY = w * 0.01;
  ctx.drawImage(shape, x - SHADOW_OFFSET, y);
  ctx.restore();
  ctx.drawImage(panel, x, y);
}

// The paint of each tile of the layout, null for a tile without paint, with a hash of each for
// the tile keys. `labelSize` is the one gridInks gives.
type Inks = { inks: (Uint8ClampedArray | null)[]; hashes: (string | null)[]; labelSize: number };

type InkPaint = {
  sprigs: Picture[];
  centre: Picture | null;
  images: (Picture | null)[];
  border: BorderPaint | null;
};

// A painted picture stays the same object while its cache entry lives, so the ink cache keys
// a picture by a number given to the object.
const pictureIds = new WeakMap<Picture, number>();
let nextPictureId = 0;

function pictureId(picture: Picture | null): number | null {
  if (!picture) return null;
  let id = pictureIds.get(picture);
  if (id === undefined) {
    id = nextPictureId++;
    pictureIds.set(picture, id);
  }
  return id;
}

// The inks of the last render of each slot, so a change that does not touch the paint of the
// tiles, such as the grout or the glaze, does not draw the sprigs and labels again. The key holds
// everything the inks read: the ink folders, the tiles, the layout, the painted pictures, and
// which label fonts have loaded, since a label drawn before its font loads uses another font.
const lastInks = new Map<string, { key: string; inks: Inks }>();

function tileInks(
  lay: Layout,
  settings: InkSettings,
  tiles: TileSettings[],
  paint: InkPaint,
  fontsLoaded: boolean[],
  slot: string,
): Inks {
  const { sprigs, centre, images, border } = paint;
  const pieces = border ? [border.edge, border.side, border.corner] : [];
  const key = JSON.stringify([
    INK_FOLDERS.map((name) => settings[name]),
    tiles,
    lay.inkUnit,
    lay.panel,
    lay.tiles,
    [sprigs, [centre], images, pieces].map((list) => list.map(pictureId)),
    fontsLoaded,
  ]);
  const known = lastInks.get(slot);
  if (known?.key === key) return known.inks;
  const gridInk = gridInks(lay, settings, tiles, sprigs, centre, images);
  const inks = lay.tiles.map((tile) => {
    if (tile.kind === "grid") return gridInk.inks.get(tile.index) ?? null;
    if (tile.kind === "frame" && border) return borderInk(tile, lay, border);
    if (tile.kind === "wall" && (settings.wall.sprigs || (centre && settings.wall.centres))) {
      return wallInk(tile, lay, settings, sprigs, centre);
    }
    return null;
  });
  const hashes = inks.map((ink) => ink && hashBytes(ink));
  const result = { inks, hashes, labelSize: gridInk.labelSize };
  lastInks.set(slot, { key, inks: result });
  return result;
}

// The cache key of each tile: everything `renderCell` reads for it. The shaders read the paint
// settings only for a tile with paint, so a paint slider keeps the plain wall tiles.
function tileKeys(
  lay: Layout,
  settings: Settings,
  inkHashes: (string | null)[],
  bandKey: string,
): string[] {
  const scene = JSON.stringify([
    CELL_FOLDERS.map((key) => settings[key]),
    CELL_LAYOUT.map((key) => lay[key]),
  ]);
  const paint = JSON.stringify(settings.painting);
  return lay.tiles.map((tile, i) => {
    const place = [tile.kind, tile.x0, tile.y0, tile.w, tile.h, tile.i0, tile.i1, tile.j0, tile.j1];
    const ink = inkHashes[i];
    let own = "";
    if (tile.kind === "frame" && !ink) own = `${paint}|${bandKey}`;
    else if (ink) own = `${paint}|${ink}`;
    return `${place.join(",")}|${own}|${scene}`;
  });
}

export type Rendered = { canvas: OffscreenCanvas; labelSize: number };

// Draws the image: a wall of tiles with the framed panel of grid tiles in it. `scale` is the
// number of pixels for each CSS pixel: the density for an export and the sharp preview, and 0.3
// for the fast preview. `labelSize` is the label size that the tiles without their own style
// show.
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

  // The size of each grid tile by its index. A tile that a span covers has none.
  const gridBoxes = new Map(
    lay.tiles.flatMap((tile) => (tile.kind === "grid" ? [[tile.index, tile] as const] : [])),
  );
  const tiled = isTiledBorder(lay.border);
  const { frame } = assets;
  const bandKey = `band:${frame.source}:${lay.frameUnit}:${lookKey}`;
  const [band, border, sprigs, centre, images] = await Promise.all([
    tiled
      ? null
      : paintedInSteps(
          {
            id: `band:${frame.source}`,
            key: bandKey,
            unit: lay.frameUnit,
            brush: settings.painting,
            layers: () => ornamentLayers(assets, frame, "layerPart", BAND_SIZE.w, BAND_SIZE.h),
            colour: (fields) =>
              frameBand(fields, lay.frameUnit, settings.painting.ornamentTone, look),
          },
          options,
        ),
    tiled ? paintedBorder(assets, lay, look, lookKey, options) : null,
    paintedSprigs(assets, lay, settings, look, lookKey, options),
    paintedCentre(assets, lay, settings, look, lookKey, options),
    Promise.all(
      tiles.map((tile, index) => {
        const image = assets.images[tile.logo];
        const box = gridBoxes.get(index);
        if (!image || !box) return null;
        return paintedImage(assets, image, lay, box, tile, settings, look, lookKey, options);
      }),
    ),
    waitForFonts(options.fontFaces, labels),
  ]);
  signal.throwIfAborted();
  cache.sweep(slot);

  const scene = { settings, layout: lay, band, colors: sceneColors(settings) };
  const fonts = workerFonts();
  const fontsLoaded = [...labels].map(([spec, text]) => fonts.check(spec, fontText(text)));
  const paint = { sprigs, centre, images, border };
  const { inks, hashes, labelSize } = tileInks(lay, settings, tiles, paint, fontsLoaded, slot);
  const keys = tileKeys(lay, settings, hashes, bandKey);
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

  await checkpoint(signal);
  shadeGrout(pixels, lay, settings);
  await checkpoint(signal);
  const { shadow } = settings.panel;
  const reach = shadow > 0 ? outlineReach(settings, lay.cell) : null;
  const mask = await run(panelMask(pixels, lay, reach), signal);
  const out = createCanvas(lay.width, lay.height);
  const ctx = context2d(out);
  const image = new ImageData(pixels, lay.width, lay.height);
  await run(fadeWall(image, lay, settings), signal);
  ctx.putImageData(image, 0, 0);
  if (mask) dropShadow(out, lay, mask, shadow);
  return { canvas: out, labelSize };
}
