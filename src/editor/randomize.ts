import { BORDER_IDS, CENTRE_IDS, MOTIF_IDS, MOTIFS } from "../engine/ornaments";
import {
  DEFAULTS,
  SCHEMA,
  type FieldFor,
  type RangeField,
  type Settings,
} from "../engine/settings";
import { applyScheme, SCHEME_NAMES, schemeOf } from "./color-schemes";
import { growTiles } from "./settings-io";

const pick = <TValue>(values: readonly TValue[]): TValue => {
  const value = values[Math.floor(Math.random() * values.length)];
  if (value === undefined) throw new Error("there is nothing to pick from");
  return value;
};

// A new value, so every click changes what the user sees.
const pickOther = <TValue>(values: readonly TValue[], current: unknown): TValue =>
  pick(values.filter((value) => value !== current));

const chance = (share: number) => Math.random() < share;

const randomInt = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));

function rangeOf(field: FieldFor<number>): RangeField {
  if (!("min" in field)) throw new Error(`${field.label} is not a range`);
  return field;
}

const COLS = rangeOf(SCHEMA.grid.fields.cols);
const ROWS = rangeOf(SCHEMA.grid.fields.rows);
const GRID_SEED = rangeOf(SCHEMA.grid.fields.seed);
const PAINT_SEED = rangeOf(SCHEMA.painting.fields.seed);

const TILE_RATIOS = [85, 100, 115, 130];

const CENTRE_SHARE = 0.7;
const WALL_MOTIF_SHARE = 0.4;

// How old the tiles look. Worn is the default look, and the other two move the same settings
// towards new tiles and towards an old wall.
type Look = {
  wear: Pick<Settings["wear"], "amount" | "edgeDark">;
  grime: Pick<Settings["grime"], "amount" | "crossings" | "creep">;
  surface: Pick<Settings["surface"], "crackle">;
  shape: Pick<Settings["shape"], "chips">;
  glaze: Pick<Settings["glaze"], "specks">;
  painting: Pick<Settings["painting"], "wornSpecks">;
};

const LOOKS: Look[] = [
  {
    wear: { amount: 0.2, edgeDark: 0.04 },
    grime: { amount: 0.12, crossings: 0.8, creep: 0.15 },
    surface: { crackle: 0.03 },
    shape: { chips: 0.15 },
    glaze: { specks: 0.12 },
    painting: { wornSpecks: 0 },
  },
  {
    wear: { amount: DEFAULTS.wear.amount, edgeDark: DEFAULTS.wear.edgeDark },
    grime: {
      amount: DEFAULTS.grime.amount,
      crossings: DEFAULTS.grime.crossings,
      creep: DEFAULTS.grime.creep,
    },
    surface: { crackle: DEFAULTS.surface.crackle },
    shape: { chips: DEFAULTS.shape.chips },
    glaze: { specks: DEFAULTS.glaze.specks },
    painting: { wornSpecks: DEFAULTS.painting.wornSpecks },
  },
  {
    wear: { amount: 0.8, edgeDark: 0.12 },
    grime: { amount: 0.6, crossings: 3.2, creep: 0.75 },
    surface: { crackle: 0.18 },
    shape: { chips: 1 },
    glaze: { specks: 0.4 },
    painting: { wornSpecks: 0.35 },
  },
];

function applyLook(settings: Settings, look: Look): void {
  Object.assign(settings.wear, look.wear);
  Object.assign(settings.grime, look.grime);
  Object.assign(settings.surface, look.surface);
  Object.assign(settings.shape, look.shape);
  Object.assign(settings.glaze, look.glaze);
  Object.assign(settings.painting, look.painting);
}

// A tile the user filled or shaped. Moving the grid would move it to another cell.
const isCustomTile = (tile: Settings["tiles"][number]) =>
  tile.logo !== "" || tile.label !== "" || tile.spanCols > 1 || tile.spanRows > 1;

const inRange = (value: number, { min, max }: RangeField) => value >= min && value <= max;

const MAX_GRID_RATIO = 3;

// The grids one column or row away from the current one. A grid keeps its orientation and
// stays within 3:1, so the clicks do not drift into a thin strip.
function nearGrids({ cols, rows }: Settings["grid"]): { cols: number; rows: number }[] {
  const wide = cols >= rows;
  const grids = [{ cols, rows }];
  for (const dc of [-1, 0, 1]) {
    for (const dr of [-1, 0, 1]) {
      const near = { cols: cols + dc, rows: rows + dr };
      if (!inRange(near.cols, COLS) || !inRange(near.rows, ROWS)) continue;
      if (near.cols >= near.rows !== wide || (dc === 0 && dr === 0)) continue;
      const ratio = Math.max(near.cols / near.rows, near.rows / near.cols);
      if (ratio <= MAX_GRID_RATIO) grids.push(near);
    }
  }
  return grids;
}

// The grid changes a little: the tile height always, and the columns and rows by one at most,
// only while every tile is blank.
function randomizeGrid(settings: Settings): void {
  const { grid } = settings;
  grid.tileRatio = pickOther(TILE_RATIOS, grid.tileRatio);
  grid.seed = randomInt(GRID_SEED.min, GRID_SEED.max);
  const visible = settings.tiles.slice(0, grid.cols * grid.rows);
  if (visible.some(isCustomTile)) return;
  Object.assign(grid, pick(nearGrids(grid)));
  growTiles(settings);
}

// A new design from the presets that look good together: a colour scheme, a border, a corner
// motif and a centre motif, a little change to the grid, one of three looks of age and new seeds.
// The images, labels, sizes, walls, fonts and exports stay as they are.
export function randomDesign(current: Settings): Settings {
  const settings = structuredClone(current);
  applyScheme(settings, pickOther(SCHEME_NAMES, schemeOf(current)));
  settings.panel.border = pickOther(BORDER_IDS, current.panel.border);
  settings.sprigs.motif = pickOther(MOTIF_IDS, current.sprigs.motif);
  const figures = CENTRE_IDS.filter((id) => id !== "none");
  settings.centre.motif = chance(CENTRE_SHARE) ? pickOther(figures, current.centre.motif) : "none";
  randomizeGrid(settings);
  applyLook(settings, pick(LOOKS));
  settings.painting.seed = randomInt(PAINT_SEED.min, PAINT_SEED.max);

  const { wall } = settings;
  const hasWall = wall.top + wall.right + wall.bottom + wall.left > 0;
  wall.sprigs = hasWall && chance(WALL_MOTIF_SHARE);
  wall.centres = hasWall && chance(WALL_MOTIF_SHARE);
  // A joined motif and a centre motif already fill the panel, so the wall keeps one of them.
  const busyPanel = MOTIFS[settings.sprigs.motif].joined && settings.centre.motif !== "none";
  if (busyPanel && wall.sprigs && wall.centres) {
    if (chance(0.5)) wall.sprigs = false;
    else wall.centres = false;
  }
  return settings;
}
