import { BORDERS, isTiledBorder, type BorderId } from "./ornaments";
import type { Settings } from "./settings";

// The traced frame in source pixels: the top strip is 354 high and mirror symmetric around
// x = 1440, a side strip is 161 wide and mirror symmetric around y = 960. The side flower sits
// 62 px from the outer edge of the side strip.
export const FRAME = { top: 354, side: 161, topMid: 1440, sideMid: 960, flower: 62 } as const;

// A panel tile of the source photo is 327 px wide. Lengths given in source pixels scale with
// the tile through `px`.
const SOURCE_CELL = 327;

// The smallest tile, in CSS pixels. Side walls that leave less room push the image wider.
const MIN_TILE = 40;

// A side close to the source length stretches by up to this share and joins its corner.
const MAX_SIDE_STRETCH = 0.25;

export type Box = { x: number; y: number; w: number; h: number };

// The cells that a grid tile covers, to the right and down from its own cell.
export type Span = { cols: number; rows: number };

// The span of each grid cell in row-major order, or null for a cell that a tile before it
// covers. A span stops at the grid edge and at the cells that an earlier tile already covers, so
// two spans never overlap. A covered tile keeps its settings and comes back when the span that
// covers it shrinks.
export function gridSpans(settings: Settings): (Span | null)[] {
  const { cols, rows } = settings.grid;
  const covered = new Array<boolean>(cols * rows).fill(false);
  const spans: (Span | null)[] = [];
  const freeRun = (r: number, c: number, w: number) =>
    covered.slice(r * cols + c, r * cols + c + w).every((cell) => !cell);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (covered[r * cols + c]) {
        spans.push(null);
        continue;
      }
      const tile = settings.tiles[r * cols + c];
      const wantCols = Math.min(Math.max(1, Math.round(tile?.spanCols ?? 1)), cols - c);
      const wantRows = Math.min(Math.max(1, Math.round(tile?.spanRows ?? 1)), rows - r);
      let w = 1;
      while (w < wantCols && freeRun(r, c + w, 1)) w++;
      let h = 1;
      while (h < wantRows && freeRun(r + h, c, w)) h++;
      for (let y = r; y < r + h; y++) covered.fill(true, y * cols + c, y * cols + c + w);
      spans.push({ cols: w, rows: h });
    }
  }
  return spans;
}

// A tile on the wall. `i0..i1` and `j0..j1` are its seams as indices of the seam lattice,
// where the top left panel tile starts at (0, 0).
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
  // Layout pixels for one CSS pixel of the image: 1 for the preview, the density for an export.
  scale: number;
  width: number;
  height: number;
  cell: number;
  // The height of a grid tile, `tileRatio` percent of its width.
  cellH: number;
  // Image, label and sprig sizes are shares of the shorter side of a grid tile.
  inkUnit: number;
  px: number;
  border: BorderId;
  // Output pixels for one source pixel of the traced frame. 1 for a tiled border.
  frameScale: number;
  // The brush unit of the traced frame: source pixels of the frame for one source pixel of the
  // photo, `px / frameScale`. It is worked out without the tile size, because in floating point
  // `px / frameScale` changes in its last digits with the tile size, and the frame paint with it.
  frameUnit: number;
  frameTop: number;
  frameSide: number;
  panel: Box;
  grid: Box;
  // 0 when the side borders fold at the source scale, else the stretch of the side strip. 1 for
  // a tiled border.
  sideStretch: number;
  // The same for the top and bottom strips.
  topStretch: number;
  tiles: Tile[];
  junctions: Junction[];
};

// A place where joints meet: a crossing of four tiles, or a T-junction, where the corners of two
// tiles lie on the side of a third. `i` and `j` are its indices on the seam lattice. `arms` are
// the lengths of the joints that leave it to the right, left, down and up, up to the next place
// where tiles meet, and 0 where no joint leaves.
export type Junction = { x: number; y: number; i: number; j: number; arms: number[] };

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

// The sizes of the image in layout pixels. At a frame size of 100% the top strip of the frame is
// the top strip of the source, scaled so its corner and its middle flower fit the grid width:
// the flower sits on a tile when the number of columns is odd and on a seam when it is even. So
// the frame grows with the number of columns, as in the source. Another frame size scales the
// frame by that share, and the top strip stretches or folds to fit. The panel fills the image width without the
// side walls. The tile is whole pixels, so the side walls take up the few pixels left over, and
// the image keeps its width. Without side walls the image is as wide as the panel. A tiled border
// is its preset width in tiles, times the frame size, on every side.
// With a height set, the panel also fits between the top and bottom walls, and the tile is the
// smaller of the two fits. The walls then take up the room left over on each axis, in the ratio of
// their sizes, so the image keeps both sizes. Without top and bottom walls the image is as tall as
// the panel. A height of 0 leaves the height to the panel and the walls.
function imageSizes(settings: Settings, scale: number) {
  const { cols, rows, tileRatio } = settings.grid;
  const { wall } = settings;
  const { border, frameSize } = settings.panel;
  const tiled = isTiledBorder(border);
  // Half the panel is the side strip plus half the columns, and it shows the source up to its
  // middle: FRAME.side * S + cols * cell / 2 = FRAME.topMid * S.
  const scalePerCell = ((frameSize / 100) * cols) / (2 * (FRAME.topMid - FRAME.side));
  const sideCells = tiled ? (BORDERS[border].width * frameSize) / 100 : FRAME.side * scalePerCell;
  const topCells = tiled ? sideCells : FRAME.top * scalePerCell;
  const width = Math.round(settings.image.width * scale);
  const height = Math.round(settings.image.height * scale);
  const sideWalls = (wall.left + wall.right) * scale;
  const endWalls = (wall.top + wall.bottom) * scale;
  const minCell = Math.round(MIN_TILE * scale);
  const panelOf = (cell: number) => {
    const cellH = Math.max(1, Math.round((cell * tileRatio) / 100));
    const frameScale = tiled ? 1 : scalePerCell * cell;
    const frameSide = Math.max(1, Math.round(tiled ? sideCells * cell : FRAME.side * frameScale));
    const frameTop = tiled ? frameSide : Math.round(FRAME.top * frameScale);
    const panelW = cols * cell + 2 * frameSide;
    const panelH = rows * cellH + 2 * frameTop;
    return { cell, cellH, frameScale, frameSide, frameTop, panelW, panelH };
  };
  const frameUnit = 1 / (SOURCE_CELL * scalePerCell);
  const byWidth = Math.round((width - sideWalls) / (cols + 2 * sideCells));
  if (height <= 0) {
    const p = panelOf(Math.max(minCell, byWidth));
    const room = Math.max(0, width - p.panelW);
    const leftShare = sideWalls > 0 ? wall.left / (wall.left + wall.right) : 0;
    const top = Math.round(wall.top * scale);
    const bottom = Math.round(wall.bottom * scale);
    return {
      ...p,
      frameUnit,
      panelX: sideWalls > 0 ? Math.round(room * leftShare) : 0,
      panelY: top,
      width: sideWalls > 0 ? p.panelW + room : p.panelW,
      height: top + p.panelH + bottom,
    };
  }
  // The estimate from the height can be a pixel too large after the rounding of the tile height
  // and the frame, so the loop steps down until the panel fits.
  const byHeight = Math.ceil((height - endWalls) / ((rows * tileRatio) / 100 + 2 * topCells));
  let p = panelOf(Math.max(minCell, Math.min(byWidth, byHeight)));
  while (p.cell > minCell && p.panelH > height - endWalls) p = panelOf(p.cell - 1);
  const roomX = Math.max(0, width - p.panelW);
  const roomY = Math.max(0, height - p.panelH);
  const leftShare = sideWalls > 0 ? wall.left / (wall.left + wall.right) : 0;
  const topShare = endWalls > 0 ? wall.top / (wall.top + wall.bottom) : 0;
  return {
    ...p,
    frameUnit,
    panelX: sideWalls > 0 ? Math.round(roomX * leftShare) : 0,
    panelY: endWalls > 0 ? Math.round(roomY * topShare) : 0,
    width: sideWalls > 0 ? p.panelW + roomX : p.panelW,
    height: endWalls > 0 ? p.panelH + roomY : p.panelH,
  };
}

export function layout(settings: Settings, scale: number): Layout {
  const { cols, rows } = settings.grid;
  const { border } = settings.panel;
  const tiled = isTiledBorder(border);
  const sizes = imageSizes(settings, scale);
  const { cell, cellH, frameScale, frameUnit, frameTop, frameSide, panelW, panelH } = sizes;
  const { width, height } = sizes;
  const panel = { x: sizes.panelX, y: sizes.panelY, w: panelW, h: panelH };
  const grid = { x: panel.x + frameSide, y: panel.y + frameTop, w: cols * cell, h: rows * cellH };

  const sideSpan = FRAME.sideMid - FRAME.top;
  const sideHalf = (panelH / 2 - frameTop) / frameScale;
  const sideFits = Math.abs(sideHalf / sideSpan - 1) <= MAX_SIDE_STRETCH;
  const sideStretch = tiled ? 1 : sideFits ? sideSpan / sideHalf : 0;
  // The top strip runs from the corner to the middle flower, and at a frame size of 100% it fits
  // exactly, so the stretch comes from the setting and is 1 there.
  const frameShare = settings.panel.frameSize / 100;
  const topFits = Math.abs(1 / frameShare - 1) <= MAX_SIDE_STRETCH;
  const topStretch = tiled ? 1 : topFits ? frameShare : 0;

  const colSeams = Array.from({ length: cols - 1 }, (_, c) => grid.x + (c + 1) * cell);
  const rowSeams = Array.from({ length: rows - 1 }, (_, r) => grid.y + (r + 1) * cellH);
  const gridR = grid.x + grid.w;
  const gridB = grid.y + grid.h;
  const panelR = panel.x + panelW;
  const ys = seamList([panel.y, grid.y, ...rowSeams, gridB, panel.y + panelH], cell, height);
  const gridXs = seamList([panel.x, grid.x, ...colSeams, gridR, panelR], cell, width);
  // A traced frame strip runs over the corner and the first column as one tile. A tiled border
  // has its own corner tile, so its strips follow the grid seams.
  const outerXs = tiled ? gridXs : seamList([panel.x, ...colSeams, panelR], cell, width);
  const xIndex = new Map(gridXs.map((x, i) => [x, i - gridXs.indexOf(grid.x)]));
  const yIndex = (y: number) => ys.indexOf(y) - ys.indexOf(grid.y);
  const indexOfX = (x: number) => {
    const i = xIndex.get(x);
    if (i === undefined) throw new Error(`seam ${x} is not on the lattice`);
    return i;
  };

  const spans = gridSpans(settings);
  const tiles: Tile[] = [];
  const all: Box[] = [];
  for (let j = 0; j + 1 < ys.length; j++) {
    const y0 = ys[j]!;
    const y1 = ys[j + 1]!;
    const inGridRow = y0 >= grid.y && y1 <= gridB;
    const xs = inGridRow ? gridXs : outerXs;
    for (let i = 0; i + 1 < xs.length; i++) {
      const x0 = xs[i]!;
      let x1 = xs[i + 1]!;
      let tileY1 = y1;
      const inGrid = inGridRow && x0 >= grid.x && x1 <= gridR;
      const index = inGrid ? yIndex(y0) * cols + indexOfX(x0) : -1;
      if (inGrid) {
        const cellSpan = spans[index];
        if (!cellSpan) continue;
        x1 = x0 + cellSpan.cols * cell;
        tileY1 = y0 + cellSpan.rows * cellH;
      }
      all.push({ x: x0, y: y0, w: x1 - x0, h: tileY1 - y0 });
      if (x1 <= 0 || x0 >= width || tileY1 <= 0 || y0 >= height) continue;
      const base = {
        x0,
        y0,
        w: x1 - x0,
        h: tileY1 - y0,
        i0: indexOfX(x0),
        i1: indexOfX(x1),
        j0: yIndex(y0),
        j1: yIndex(tileY1),
      };
      const inPanel = x0 >= panel.x && x1 <= panelR && y0 >= panel.y && y1 <= panel.y + panelH;
      if (inGrid) {
        tiles.push({ ...base, kind: "grid", index });
      } else {
        tiles.push({ ...base, kind: inPanel ? "frame" : "wall" });
      }
    }
  }
  const corners = new Map<string, number>();
  const rowCorners = new Map<number, number[]>();
  const colCorners = new Map<number, number[]>();
  const add = <K>(map: Map<K, number[]>, key: K, value: number) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };
  for (const b of all) {
    for (const [x, y] of [
      [b.x, b.y],
      [b.x + b.w, b.y],
      [b.x, b.y + b.h],
      [b.x + b.w, b.y + b.h],
    ] as const) {
      const key = `${x},${y}`;
      corners.set(key, (corners.get(key) ?? 0) + 1);
      add(rowCorners, y, x);
      add(colCorners, x, y);
    }
  }
  // The distance from a point along its row or column to the next corner in one direction.
  const span = (list: number[], from: number, dir: number) =>
    Math.min(...list.map((v) => (v - from) * dir).filter((d) => d > 0), cell * 4);
  // Whether a joint runs from (x, y) along a row (dy = 0) or a column (dx = 0) towards `dir`.
  const rowJoint = (x: number, y: number, dir: number) =>
    all.some(
      (b) => (b.y === y || b.y + b.h === y) && b.x < x + dir * 0.5 && b.x + b.w > x + dir * 0.5,
    );
  const colJoint = (x: number, y: number, dir: number) =>
    all.some(
      (b) => (b.x === x || b.x + b.w === x) && b.y < y + dir * 0.5 && b.y + b.h > y + dir * 0.5,
    );
  const junctions: Junction[] = [];
  for (const [key, count] of corners) {
    if (count < 2) continue;
    const [x, y] = key.split(",").map(Number) as [number, number];
    // Corners that lie off the wall, around the outer tiles, are not junctions.
    if (x <= gridXs[0]! || x >= gridXs.at(-1)! || y <= ys[0]! || y >= ys.at(-1)!) continue;
    if (x < -cell || x > width + cell || y < -cell || y > height + cell) continue;
    const arms = [
      rowJoint(x, y, 1) ? span(rowCorners.get(y)!, x, 1) : 0,
      rowJoint(x, y, -1) ? span(rowCorners.get(y)!, x, -1) : 0,
      colJoint(x, y, 1) ? span(colCorners.get(x)!, y, 1) : 0,
      colJoint(x, y, -1) ? span(colCorners.get(x)!, y, -1) : 0,
    ];
    if (arms.filter((a) => a > 0).length < 3) continue;
    junctions.push({ x, y, i: indexOfX(x), j: yIndex(y), arms });
  }

  return {
    scale,
    width,
    height,
    cell,
    cellH,
    inkUnit: Math.min(cell, cellH),
    px: cell / SOURCE_CELL,
    border,
    frameScale,
    frameUnit,
    frameTop,
    frameSide,
    panel,
    grid,
    sideStretch,
    topStretch,
    tiles,
    junctions,
  };
}
