import { BORDERS, isTiledBorder, type BorderId } from "./ornaments";
import type { Settings } from "./settings";

// The traced frame in source pixels: the top strip is 354 high and mirror symmetric around
// x = 1440, a side strip is 161 wide and mirror symmetric around y = 960. The side flower sits
// 62 px from the outer edge of the side strip.
export const FRAME = { top: 354, side: 161, topMid: 1440, sideMid: 960, flower: 62 } as const;

// A logo tile of the source photo is 327 px wide. Lengths given in source pixels scale with
// the tile through `px`.
const SOURCE_CELL = 327;

// The smallest tile, in CSS pixels. Side walls that leave less room push the image wider.
const MIN_TILE = 40;

// A side close to the source length stretches by up to this share and joins its corner.
const MAX_SIDE_STRETCH = 0.25;

export type Box = { x: number; y: number; w: number; h: number };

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
  // Layout pixels for one CSS pixel of the image: 1 for the preview, the density for an export.
  scale: number;
  width: number;
  height: number;
  cell: number;
  // The height of a grid tile, `tileRatio` percent of its width.
  cellH: number;
  // Logo, label and sprig sizes are shares of the shorter side of a grid tile.
  inkUnit: number;
  px: number;
  border: BorderId;
  // Output pixels for one source pixel of the traced frame. 1 for a tiled border.
  frameScale: number;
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

// The sizes of the image in layout pixels. At a frame size of 100% the top strip of the frame is
// the top strip of the source, scaled so its corner and its middle flower fit the grid width:
// the flower sits on a tile when the number of columns is odd and on a seam when it is even. So
// the frame grows with the number of columns, as in the source. Another frame size scales the
// frame by that share, and the top strip stretches or folds to fit. The panel fills the image width without the
// side walls. The tile is whole pixels, so the side walls take up the few pixels left over, and
// the image keeps its width. Without side walls the image is as wide as the panel. A tiled border
// is its preset width in tiles, times the frame size, on every side.
function imageSizes(settings: Settings, scale: number) {
  const { cols, rows, tileRatio } = settings.grid;
  const { wall } = settings;
  const { border, frameSize } = settings.panel;
  const tiled = isTiledBorder(border);
  // Half the panel is the side strip plus half the columns, and it shows the source up to its
  // middle: FRAME.side * S + cols * cell / 2 = FRAME.topMid * S.
  const scalePerCell = ((frameSize / 100) * cols) / (2 * (FRAME.topMid - FRAME.side));
  const sideCells = tiled ? (BORDERS[border].width * frameSize) / 100 : FRAME.side * scalePerCell;
  const width = Math.round(settings.image.width * scale);
  const sideWalls = (wall.left + wall.right) * scale;
  const cell = Math.max(
    Math.round(MIN_TILE * scale),
    Math.round((width - sideWalls) / (cols + 2 * sideCells)),
  );
  const cellH = Math.max(1, Math.round((cell * tileRatio) / 100));
  const frameScale = tiled ? 1 : scalePerCell * cell;
  const frameSide = Math.max(1, Math.round(tiled ? sideCells * cell : FRAME.side * frameScale));
  const frameTop = tiled ? frameSide : Math.round(FRAME.top * frameScale);
  const panelW = cols * cell + 2 * frameSide;
  const panelH = rows * cellH + 2 * frameTop;
  const room = Math.max(0, width - panelW);
  const leftShare = sideWalls > 0 ? wall.left / (wall.left + wall.right) : 0;
  const panelX = sideWalls > 0 ? Math.round(room * leftShare) : 0;
  const top = Math.round(wall.top * scale);
  const bottom = Math.round(wall.bottom * scale);
  return {
    cell,
    cellH,
    frameScale,
    frameTop,
    frameSide,
    panelX,
    panelY: top,
    panelW,
    panelH,
    width: sideWalls > 0 ? panelW + room : panelW,
    height: top + panelH + bottom,
  };
}

export function layout(settings: Settings, scale: number): Layout {
  const { cols, rows } = settings.grid;
  const { border } = settings.panel;
  const tiled = isTiledBorder(border);
  const sizes = imageSizes(settings, scale);
  const { cell, cellH, frameScale, frameTop, frameSide, panelW, panelH, width, height } = sizes;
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
    scale,
    width,
    height,
    cell,
    cellH,
    inkUnit: Math.min(cell, cellH),
    px: cell / SOURCE_CELL,
    border,
    frameScale,
    frameTop,
    frameSide,
    panel,
    grid,
    sideStretch,
    topStretch,
    tiles,
  };
}
