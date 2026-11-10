import { context2d, createCanvas } from "./canvas";
import { layout } from "./geometry";
import type { Settings } from "./settings";
import { renderCell, sceneColors } from "./tile";

// The width of the text column on wide screens, in CSS pixels. The site draws the texture at
// a fixed CSS size and the hero image as wide as the column, so the tiles of both have the
// same size only at this column width.
export const PAGE_COLUMN = 1216;

// Texture tiles get seeds of their own, so they do not repeat the tiles of the hero.
const TEXTURE_SEED = 7919;

// The texture square holds a whole number of wall tiles, as close to `texture.size` CSS
// pixels as it can. `cssSize` is the side of the square on the page.
export function textureTiles(settings: Settings): { count: number; cssSize: number } {
  const lay = layout(settings, 1);
  const cellCss = (lay.cell * PAGE_COLUMN) / lay.column;
  const count = Math.max(1, Math.round(settings.texture.size / cellCss));
  return { count, cssSize: count * cellCss };
}

// A square of wall tiles that repeats without a seam. The site repeats it below the hero
// image. Its tiles have the size of the hero tiles, so `scale` 1 gives the export.
export async function renderTexture(settings: Settings, scale: number): Promise<HTMLCanvasElement> {
  const lay = layout(settings, scale);
  const { count } = textureTiles(settings);
  const side = count * lay.cell;
  const out = createCanvas(side, side);
  const ctx = context2d(out);
  const image = ctx.createImageData(side, side);
  const seeded = {
    ...settings,
    grid: { ...settings.grid, seed: settings.grid.seed + TEXTURE_SEED },
  };
  const scene = {
    settings: seeded,
    layout: lay,
    band: null,
    period: side,
    colors: sceneColors(seeded),
  };
  for (let j = 0; j < count; j++) {
    for (let i = 0; i < count; i++) {
      const tile = {
        kind: "wall" as const,
        x0: i * lay.cell,
        y0: j * lay.cell,
        w: lay.cell,
        h: lay.cell,
        i0: i,
        i1: (i + 1) % count,
        j0: j,
        j1: (j + 1) % count,
      };
      renderCell(image, tile, scene, null);
    }
  }
  ctx.putImageData(image, 0, 0);
  return out;
}
