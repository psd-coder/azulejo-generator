import type { HeroSettings, Settings } from "./settings";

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

// The share of `band` where the wall has faded out fully. With a hard edge the fade ends at
// `fadeStart`. The image ends there, because the wall beyond it is transparent or the page
// colour.
export const fadeReach = (hero: HeroSettings) => Math.max(hero.fadeStart, hero.fadeEnd);

// A tile on the wall. `i0..i1` and `j0..j1` are its seams as indices of the seam lattice,
// where the top left logo tile starts at (0, 0).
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
  // The width of the text column of the site page, and its left edge.
  column: number;
  columnX: number;
  cell: number;
  // The height of a grid tile, `tileRatio` percent of its width.
  cellH: number;
  // Logo, label and sprig sizes are shares of the shorter side of a grid tile.
  inkUnit: number;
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

// Seams of the wall along one axis: the seams of the panel, continued at `pitch` on both
// sides up to the image edge.
function seamList(panelSeams: number[], pitch: number, limit: number): number[] {
  const first = panelSeams[0] ?? 0;
  const last = panelSeams.at(-1) ?? 0;
  const before: number[] = [];
  for (let v = first - pitch; v > -pitch; v -= pitch) before.unshift(v);
  const after: number[] = [];
  for (let v = last + pitch; v < limit + pitch; v += pitch) after.push(v);
  return [...before, ...panelSeams, ...after];
}

// The sizes of the author hero in output pixels. The top strip of the frame is the top strip
// of the source, scaled so its corner and its middle flower fit the grid width: the flower
// sits on a tile when the number of columns is odd and on a seam when it is even. So the frame
// grows with the number of columns, as in the source. The wall shows `band` of a tile, cut
// where the fade ends, on each side of the panel that has `wallTop`, `wallRight`, `wallBottom`
// or `wallLeft` on, and the image ends at the frame on the other sides. The image is OUT_W wide at scale 1, so with a
// tile of whole pixels the wall on the left and right differs from `band` by a few pixels. `frameOut` moves the frame out of
// the text column: at 0 the outer edge of the frame lies on the column edge, at 100 the tiles
// fill the column.
function heroSizes(settings: Settings, scale: number) {
  const { cols, rows } = settings.grid;
  const { hero } = settings;
  const { frameOut, tileRatio, wallTop, wallRight, wallBottom, wallLeft } = hero;
  const band = hero.band * fadeReach(hero);
  const sideWalls = Number(wallLeft) + Number(wallRight);
  // Half the panel is the side strip plus half the columns, and it shows the source up to its
  // middle: FRAME.side * S + cols * cell / 2 = FRAME.topMid * S.
  const scalePerCell = cols / (2 * (FRAME.topMid - FRAME.side));
  const sideCells = FRAME.side * scalePerCell;
  const width = Math.round(OUT_W * scale);
  const frameSideOf = (cell: number) => Math.round(FRAME.side * (scalePerCell * cell));
  const panelWOf = (cell: number) => cols * cell + 2 * frameSideOf(cell);
  let cell = Math.round(width / (cols + 2 * sideCells + sideWalls * band));
  // Without a wall the rounded tile can make the panel a pixel wider than the image.
  while (panelWOf(cell) > width) cell--;
  const cellH = Math.round((cell * tileRatio) / 100);
  const frameScale = scalePerCell * cell;
  const frameTop = Math.round(FRAME.top * frameScale);
  const frameSide = frameSideOf(cell);
  const bandWidth = Math.round(band * cell);
  const panelW = panelWOf(cell);
  const panelH = rows * cellH + 2 * frameTop;
  // With one side wall the panel touches the other edge. Without side walls the rounded tile
  // can leave a few pixels, and the panel stays centred.
  const panelX =
    wallLeft === wallRight ? Math.round((width - panelW) / 2) : wallLeft ? width - panelW : 0;
  const panelY = wallTop ? bandWidth : 0;
  const column = panelW - (2 * frameSide * frameOut) / 100;
  return {
    cell,
    cellH,
    frameScale,
    frameTop,
    frameSide,
    bandWidth,
    panelX,
    panelY,
    panelW,
    panelH,
    width,
    height: panelH + (Number(wallTop) + Number(wallBottom)) * bandWidth,
    column,
    // The text column is centred on the panel.
    columnX: panelX + (panelW - column) / 2,
  };
}

// Distances around the panel as percents of the text column width, the unit of `bg_offset`
// on the site. `top` is the header below the image top, `left` and `right` the image beyond
// the column on each side, and `gap` the wall between the header and the frame. A negative gap
// means the header covers the top of the frame. The `top` setting counts from the wall edge
// before the fade cuts it, so the cut moves the image top down and keeps the frame in place.
export function heroOffsets(settings: Settings) {
  const { hero } = settings;
  const { width, column, columnX, panelY, cell } = heroSizes(settings, 1);
  const share = (length: number) => (100 * length) / column;
  const gap = share(hero.wallTop ? Math.round(hero.band * cell) : 0) - hero.top;
  return {
    top: share(panelY) - gap,
    left: share(columnX),
    right: share(width - columnX - column),
    gap,
  };
}

export function layout(settings: Settings, scale: number): Layout {
  const { cols, rows } = settings.grid;
  const sizes = heroSizes(settings, scale);
  const { cell, cellH, frameScale, frameTop, frameSide, panelW, panelH, width, height } = sizes;
  const panel = { x: sizes.panelX, y: sizes.panelY, w: panelW, h: panelH };
  const grid = { x: panel.x + frameSide, y: panel.y + frameTop, w: cols * cell, h: rows * cellH };

  const sideSpan = FRAME.sideMid - FRAME.top;
  const sideHalf = (panelH / 2 - frameTop) / frameScale;
  const sideStretch =
    Math.abs(sideHalf / sideSpan - 1) <= MAX_SIDE_STRETCH ? sideSpan / sideHalf : 0;

  const colSeams = Array.from({ length: cols - 1 }, (_, c) => grid.x + (c + 1) * cell);
  const rowSeams = Array.from({ length: rows - 1 }, (_, r) => grid.y + (r + 1) * cellH);
  const gridR = grid.x + grid.w;
  const gridB = grid.y + grid.h;
  const panelR = panel.x + panelW;
  const ys = seamList([panel.y, grid.y, ...rowSeams, gridB, panel.y + panelH], cell, height);
  const outerXs = seamList([panel.x, ...colSeams, panelR], cell, width);
  const gridXs = seamList([panel.x, grid.x, ...colSeams, gridR, panelR], cell, width);
  const xIndex = new Map(gridXs.map((x, i) => [x, i - gridXs.indexOf(grid.x)]));
  const yIndex = (y: number) => ys.indexOf(y) - ys.indexOf(grid.y);
  const indexOfX = (x: number) => {
    const i = xIndex.get(x);
    if (i === undefined) throw new Error(`seam ${x} is not on the lattice`);
    return i;
  };

  const tiles: Tile[] = [];
  for (let j = 0; j + 1 < ys.length; j++) {
    const y0 = ys[j]!;
    const y1 = ys[j + 1]!;
    if (y1 <= 0 || y0 >= height) continue;
    const inGridRow = y0 >= grid.y && y1 <= gridB;
    const xs = inGridRow ? gridXs : outerXs;
    for (let i = 0; i + 1 < xs.length; i++) {
      const x0 = xs[i]!;
      const x1 = xs[i + 1]!;
      if (x1 <= 0 || x0 >= width) continue;
      const base = {
        x0,
        y0,
        w: x1 - x0,
        h: y1 - y0,
        i0: indexOfX(x0),
        i1: indexOfX(x1),
        j0: yIndex(y0),
        j1: yIndex(y1),
      };
      const inPanel = x0 >= panel.x && x1 <= panelR && y0 >= panel.y && y1 <= panel.y + panelH;
      if (inGridRow && x0 >= grid.x && x1 <= gridR) {
        tiles.push({ ...base, kind: "grid", index: base.j0 * cols + base.i0 });
      } else {
        tiles.push({ ...base, kind: inPanel ? "frame" : "wall" });
      }
    }
  }

  return {
    width,
    height,
    column: sizes.column,
    columnX: sizes.columnX,
    cell,
    cellH,
    inkUnit: Math.min(cell, cellH),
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
