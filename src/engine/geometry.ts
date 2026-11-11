import type { Settings } from "./settings";

export const OUT_W = 2880;

// The traced frame in source pixels: the top strip is 354 high and mirror symmetric around
// x = 1440, a side strip is 161 wide and mirror symmetric around y = 960. The side flower sits
// 62 px from the outer edge of the side strip.
export const FRAME = { top: 354, side: 161, topMid: 1440, sideMid: 960, flower: 62 } as const;

// A logo tile of the source photo is 327 px wide. Lengths given in source pixels scale with
// the tile through `px`.
const SOURCE_CELL = 327;

// A side close to the source length stretches by up to this share and joins its corner.
const MAX_SIDE_STRETCH = 0.25;

export type Box = { x: number; y: number; w: number; h: number };

// A tile of the hero. `i0..i1` and `j0..j1` are its seams as indices of its lattice: the
// wall lattice for wall tiles, the panel seams for the others.
type TileBase = {
  x0: number;
  y0: number;
  w: number;
  h: number;
  i0: number;
  i1: number;
  j0: number;
  j1: number;
};
export type Tile =
  (TileBase & { kind: "wall" | "frame" }) | (TileBase & { kind: "grid"; index: number });

export type Layout = {
  width: number;
  height: number;
  // The width of the text column of the site page.
  column: number;
  cell: number;
  px: number;
  // Output pixels for one source pixel of the frame.
  frameScale: number;
  frameTop: number;
  frameSide: number;
  panel: Box;
  grid: Box;
  // 0 when the side borders fold at the source scale, else the stretch of the side strip.
  sideStretch: number;
  tiles: Tile[];
};

// The width of the text column on wide screens, in CSS pixels. The site draws the texture at
// a fixed CSS size and the hero image as wide as the column, so the tiles of both have the
// same size only at this column width.
export const PAGE_COLUMN = 1216;

const columnOf = (settings: Settings, scale: number) =>
  (OUT_W * scale) / (1 + (2 * settings.hero.side) / 100);

// Half the panel is the side strip plus half the columns, and it shows the source up to its
// middle: FRAME.side * S + cols * cell / 2 = FRAME.topMid * S.
const scalePerCell = (settings: Settings) => settings.grid.cols / (2 * (FRAME.topMid - FRAME.side));

const cellOf = (settings: Settings, scale: number) =>
  Math.round(
    columnOf(settings, scale) / (settings.grid.cols + 2 * FRAME.side * scalePerCell(settings)),
  );

// The texture square holds a whole number of wall tiles, as close to `texture.size` CSS
// pixels as it can. `cssSize` is the side of the square on the page. It comes from the
// export size, so the preview uses the same number of tiles.
export function textureRepeat(settings: Settings): { count: number; cssSize: number } {
  const cellCss = (cellOf(settings, 1) * PAGE_COLUMN) / columnOf(settings, 1);
  const count = Math.max(1, Math.round(settings.texture.size / cellCss));
  return { count, cssSize: count * cellCss };
}

// The parts of a box that lie outside `panel`, as boxes that do not overlap.
function outside(box: Box, panel: Box): Box[] {
  const right = box.x + box.w;
  const bottom = box.y + box.h;
  const panelR = panel.x + panel.w;
  const panelB = panel.y + panel.h;
  if (right <= panel.x || box.x >= panelR || bottom <= panel.y || box.y >= panelB) return [box];
  const parts: Box[] = [];
  if (box.y < panel.y) parts.push({ ...box, h: panel.y - box.y });
  if (bottom > panelB) parts.push({ ...box, y: panelB, h: bottom - panelB });
  const top = Math.max(box.y, panel.y);
  const h = Math.min(bottom, panelB) - top;
  if (box.x < panel.x) parts.push({ x: box.x, y: top, w: panel.x - box.x, h });
  if (right > panelR) parts.push({ x: panelR, y: top, w: right - panelR, h });
  return parts;
}

// The author hero. The outer edge of the frame lies on the edge of the text column. The top
// strip of the frame is the top strip of the source, scaled so its corner and its middle
// flower fit the grid width: the flower sits on a tile when the number of columns is odd and
// on a seam when it is even. So the frame grows with the number of columns, as in the source.
//
// The wall is one lattice of tiles around the panel. The site repeats the texture from the
// top of the hero and centres it on the column. The image starts below the hero top by the
// height of the page header minus the top offset. The wall lattice starts where the texture
// starts, so its tiles lie on the tiles of the texture when the column is PAGE_COLUMN wide.
export function layout(settings: Settings, scale: number): Layout {
  const { cols, rows } = settings.grid;
  const { top, gap, below, header } = settings.hero;
  const width = Math.round(OUT_W * scale);
  const column = columnOf(settings, scale);
  const cell = cellOf(settings, scale);
  const frameScale = scalePerCell(settings) * cell;
  const frameTop = Math.round(FRAME.top * frameScale);
  const frameSide = Math.round(FRAME.side * frameScale);
  const panelW = cols * cell + 2 * frameSide;
  const panelH = rows * cell + 2 * frameTop;
  const panel = {
    x: Math.round((width - panelW) / 2),
    y: Math.round((column * (top + gap)) / 100),
    w: panelW,
    h: panelH,
  };
  const grid = { x: panel.x + frameSide, y: panel.y + frameTop, w: cols * cell, h: rows * cell };
  const height = Math.round(panel.y + panelH + (column * below) / 100);

  const sideSpan = FRAME.sideMid - FRAME.top;
  const sideHalf = (panelH / 2 - frameTop) / frameScale;
  const sideStretch =
    Math.abs(sideHalf / sideSpan - 1) <= MAX_SIDE_STRETCH ? sideSpan / sideHalf : 0;

  const tiles: Tile[] = [];

  // Index (0, 0) of the wall is the top left tile of the texture square that the site draws
  // at the top of the hero, in the middle of the page.
  const { count } = textureRepeat(settings);
  const wallX = Math.round(width / 2 - (count * cell) / 2);
  const wallY = Math.round((column * top) / 100 - (column * header) / PAGE_COLUMN);
  const firstI = Math.floor(-wallX / cell);
  const firstJ = Math.floor(-wallY / cell);
  for (let j = firstJ; wallY + j * cell < height; j++) {
    for (let i = firstI; wallX + i * cell < width; i++) {
      const box = { x: wallX + i * cell, y: wallY + j * cell, w: cell, h: cell };
      for (const part of outside(box, panel)) {
        tiles.push({
          kind: "wall",
          x0: part.x,
          y0: part.y,
          w: part.w,
          h: part.h,
          i0: i,
          i1: i + 1,
          j0: j,
          j1: j + 1,
        });
      }
    }
  }

  // Panel seams are indexed so the top left logo tile is (0, 0) and the frame is at -1.
  const colSeams = Array.from({ length: cols - 1 }, (_, c) => grid.x + (c + 1) * cell);
  const rowSeams = Array.from({ length: rows - 1 }, (_, r) => grid.y + (r + 1) * cell);
  const gridR = grid.x + grid.w;
  const gridB = grid.y + grid.h;
  const panelR = panel.x + panelW;
  const ys = [panel.y, grid.y, ...rowSeams, gridB, panel.y + panelH];
  const gridXs = [panel.x, grid.x, ...colSeams, gridR, panelR];
  const frameXs = [panel.x, ...colSeams, panelR];
  const indexOfX = (x: number) => gridXs.indexOf(x) - 1;
  for (let j = 0; j + 1 < ys.length; j++) {
    const y0 = ys[j]!;
    const y1 = ys[j + 1]!;
    const inGridRow = y0 >= grid.y && y1 <= gridB;
    const xs = inGridRow ? gridXs : frameXs;
    for (let i = 0; i + 1 < xs.length; i++) {
      const x0 = xs[i]!;
      const x1 = xs[i + 1]!;
      const base = {
        x0,
        y0,
        w: x1 - x0,
        h: y1 - y0,
        i0: indexOfX(x0),
        i1: indexOfX(x1),
        j0: j - 1,
        j1: j,
      };
      if (inGridRow && x0 >= grid.x && x1 <= gridR) {
        tiles.push({ ...base, kind: "grid", index: base.j0 * cols + base.i0 });
      } else {
        tiles.push({ ...base, kind: "frame" });
      }
    }
  }

  return {
    width,
    height,
    column,
    cell,
    px: cell / SOURCE_CELL,
    frameScale,
    frameTop,
    frameSide,
    panel,
    grid,
    sideStretch,
    tiles,
  };
}
