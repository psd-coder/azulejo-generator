import { context2d, createCanvas, loadImage, RenderCache, svgUrl } from "./canvas";
import { frameBand } from "./frame";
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
import {
  logoImage,
  logoLayers,
  paintLayers,
  rasterLayers,
  svgLayers,
  trimBox,
  type PaintLook,
} from "./paint";
import {
  globalTileStyle,
  type HeroSettings,
  type LabelStyle,
  type Settings,
  type TileSettings,
  type TileStyle,
} from "./settings";
import { renderCell, sceneColors } from "./tile";

export type Assets = {
  frame: string;
  sprigs: string[];
  logos: Record<string, string>;
};

const FONT_WAIT_MS = 1500;
const LABEL_FLOOR = 0.5;

const cache = new RenderCache();

// Short ids for source texts, so cache keys do not copy a whole SVG on every render.
const sourceIds = new Map<string, number>();
function sourceId(text: string): number {
  let id = sourceIds.get(text);
  if (id === undefined) {
    id = sourceIds.size;
    sourceIds.set(text, id);
  }
  return id;
}

const imageOf = (source: string) =>
  cache.get(`image:${sourceId(source)}`, () =>
    loadImage(source.startsWith("data:") ? source : svgUrl(source)),
  );

// An ornament is a traced SVG text or a raster data URL.
const layersOf = (source: string) =>
  cache.get(`layers:${sourceId(source)}`, () =>
    source.startsWith("data:") ? rasterLayers(source) : svgLayers(source),
  );

// The tiles of the grid in row-major order, one for each grid cell.
function gridTiles(settings: Settings): TileSettings[] {
  const { cols, rows } = settings.grid;
  return Array.from(
    { length: cols * rows },
    (_, i) =>
      settings.tiles[i] ?? {
        logo: "",
        label: "",
        colorMode: "mono",
        override: false,
        style: globalTileStyle(settings.logo, settings.label, "mono"),
      },
  );
}

const styleOf = (settings: Settings, tile: TileSettings) =>
  tile.override ? tile.style : globalTileStyle(settings.logo, settings.label, tile.colorMode);

async function waitForFonts(specs: string[]): Promise<void> {
  const loads = Promise.all(specs.map((spec) => document.fonts.load(spec))).catch(() => []);
  await Promise.race([loads, new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS))]);
}

async function paintedSprigs(
  assets: Assets,
  lay: Layout,
  settings: Settings,
  look: PaintLook,
  lookKey: string,
): Promise<HTMLCanvasElement[]> {
  const drawn = lay.inkUnit * settings.sprigs.size;
  return Promise.all(
    assets.sprigs.map(async (svg) => {
      const art = await layersOf(svg);
      const unit = Math.max(1, art.w / drawn) * lay.px;
      return cache.get(`sprig:${sourceId(svg)}:${unit}:${lookKey}`, async () =>
        paintLayers(
          art,
          { x: 0, y: 0, w: art.w, h: art.h },
          art.w,
          art.h,
          unit,
          look.painting.ornamentTone,
          look,
        ),
      );
    }),
  );
}

async function paintedLogo(
  source: string,
  lay: Layout,
  tile: TileSettings,
  settings: Settings,
  look: PaintLook,
  lookKey: string,
): Promise<HTMLCanvasElement> {
  const img = await imageOf(source);
  const style = styleOf(settings, tile);
  const crop = trimBox(img);
  const ratio = (img.naturalWidth * crop.w) / (img.naturalHeight * crop.h) || 1;
  const tileSize = { w: lay.cell, h: lay.cellH };
  const { w, h } = logoCanvasSize(tileSize, style, ratio, settings.logo.maxSize);
  const unit = 2 * lay.px;
  const mode = style.colorMode;
  const key = `logo:${sourceId(source)}:${w}x${h}:${mode}:${unit}:${lookKey}`;
  return cache.get(key, async () => {
    if (mode === "original") return logoImage(img, w, h);
    const art = logoLayers(img, w, h, mode);
    // The light layer of a logo holds its brightness, so it takes the paint from the logo tone
    // all the way to light blue, with edges as sharp as the blue paint.
    const { logoTone, edgeBlur } = look.painting;
    const painting = { ...look.painting, lightWeight: logoTone, lightBlur: edgeBlur };
    const logoLook = { ...look, painting };
    return paintLayers(art, { x: 0, y: 0, w, h }, w, h, unit, logoTone, logoLook);
  });
}

// The lines of a tile label and the largest size at which they fit. A one-line label that
// would have to shrink below the size of its style wraps after a hyphen, when the label
// settings allow it and the two lines fit at a larger size.
function labelLayout(
  ctx: CanvasRenderingContext2D,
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
function gridInks(
  lay: Layout,
  settings: Settings,
  tiles: TileSettings[],
  sprigs: HTMLCanvasElement[],
  logos: (HTMLCanvasElement | null)[],
): Map<number, Uint8ClampedArray> {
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
  return new Map(
    drafts.map(({ index, entry, ctx, style, lines, fit }) => {
      const size = entry.override ? Math.min(lay.inkUnit * style.labelSize, fit) : shared;
      const ink: TileInk = { logo: logos[index] ?? null, lines, style };
      return [index, finishInk(ctx, ink, size, settings.logo, settings.label)];
    }),
  );
}

// The corner sprigs of a wall tile, picked by its own seed as on a logo tile.
function wallInk(
  tile: Tile,
  lay: Layout,
  settings: Settings,
  sprigs: HTMLCanvasElement[],
): Uint8ClampedArray {
  const seed = seedOf(tile.i0, tile.j0, settings.grid.seed + 1);
  const ctx = sprigInk(tile.w, tile.h, lay.inkUnit, seed, sprigs, settings.sprigs);
  return ctx.getImageData(0, 0, tile.w, tile.h).data;
}

// Fades the wall out around the panel, into transparency or into the page colour. The fade
// runs from `fadeStart` to `fadeEnd` of the way from the panel to the image edge. The wall
// also shows at `outerOpacity`, while the panel stays opaque.
function fadeWall(image: ImageData, lay: Layout, hero: HeroSettings): void {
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
function dropShadow(out: HTMLCanvasElement, lay: Layout, strength: number): void {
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

// Draws the author hero: a wall of tiles with the framed panel of logo tiles in it. `scale`
// is 1 for the export, about 2880 px wide.
export async function render(
  settings: Settings,
  scale: number,
  assets: Assets,
): Promise<HTMLCanvasElement> {
  const lay = layout(settings, scale);
  const look = { painting: settings.painting, palette: settings.palette };
  const lookKey = JSON.stringify(look);
  const tiles = gridTiles(settings);
  const fonts = new Set(
    tiles.map((tile) => fontSpec(settings.label, 40, styleOf(settings, tile).font)),
  );

  const unit = lay.px / lay.frameScale;
  const bandKey = `band:${sourceId(assets.frame)}:${unit}:${lookKey}`;
  const [band, sprigs, logos] = await Promise.all([
    layersOf(assets.frame).then((frame) =>
      cache.get(bandKey, async () => frameBand(frame, unit, settings.painting.ornamentTone, look)),
    ),
    paintedSprigs(assets, lay, settings, look, lookKey),
    Promise.all(
      tiles.map((tile) => {
        const source = assets.logos[tile.logo];
        return source ? paintedLogo(source, lay, tile, settings, look, lookKey) : null;
      }),
    ),
    waitForFonts([...fonts]),
  ]);
  cache.sweep();

  const out = createCanvas(lay.width, lay.height);
  const ctx = context2d(out);
  const image = ctx.createImageData(lay.width, lay.height);
  const scene = { settings, layout: lay, band, colors: sceneColors(settings) };
  const inks = gridInks(lay, settings, tiles, sprigs, logos);
  for (const tile of lay.tiles) {
    let ink: Uint8ClampedArray | null = null;
    if (tile.kind === "grid") ink = inks.get(tile.index) ?? null;
    else if (tile.kind === "wall" && settings.hero.outerCorners) {
      ink = wallInk(tile, lay, settings, sprigs);
    }
    renderCell(image, tile, scene, ink);
  }
  fadeWall(image, lay, settings.hero);
  ctx.putImageData(image, 0, 0);
  if (settings.hero.shadow > 0) dropShadow(out, lay, settings.hero.shadow);
  return out;
}
