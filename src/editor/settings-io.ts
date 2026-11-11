import {
  DEFAULTS,
  globalTileStyle,
  SCHEMA,
  type Settings,
  type TileSettings,
} from "../engine/settings";

export type Field = {
  label: string;
  min?: number;
  max?: number;
  step?: number;
  options?: Record<string, unknown>;
  hint?: string;
};
export type FolderFields = Record<string, Field>;

// `rejected` lists the values that kept their default because their type or range was wrong.
export type Parsed =
  { ok: true; settings: Settings; rejected: string[] } | { ok: false; error: string };

const HEX = /^#[0-9a-f]{6}$/i;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const sameSettings = (a: Settings, b: Settings) => JSON.stringify(a) === JSON.stringify(b);

export const blankTile = (settings: Settings): TileSettings => ({
  logo: "",
  label: "",
  colorMode: "mono",
  override: false,
  style: globalTileStyle(settings.logo, settings.label, "mono"),
});

// Pads or cuts `tiles` to one entry for each grid cell.
export function resizeTiles(settings: Settings): void {
  const count = settings.grid.cols * settings.grid.rows;
  settings.tiles = Array.from(
    { length: count },
    (_, i) => settings.tiles[i] ?? blankTile(settings),
  );
}

function fieldError(path: string, value: unknown, fallback: unknown, field: Field | undefined) {
  if (typeof value !== typeof fallback) return `${path} must be a ${typeof fallback}`;
  if (typeof fallback === "string" && HEX.test(fallback) && !HEX.test(String(value))) {
    return `${path} must be a colour like #1a2b3c`;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return `${path} must be a finite number`;
    if (field?.min !== undefined && value < field.min)
      return `${path} must be ${field.min} or more`;
    if (field?.max !== undefined && value > field.max)
      return `${path} must be ${field.max} or less`;
  }
  if (field?.options && !Object.values(field.options).includes(value)) {
    return `${path} must be one of ${Object.values(field.options).join(", ")}`;
  }
  return null;
}

// Copies the values of `input` that `target` has a key for into `target`, and lists the
// values whose type or range does not fit.
function mergeFields(
  target: Record<string, unknown>,
  input: unknown,
  fields: FolderFields,
  path: string,
  errors: string[],
): void {
  if (input === undefined) return;
  if (!isRecord(input)) {
    errors.push(`${path} must be an object`);
    return;
  }
  for (const [key, fallback] of Object.entries(target)) {
    if (!(key in input) || isRecord(fallback)) continue;
    const error = fieldError(`${path}.${key}`, input[key], fallback, fields[key]);
    if (error) errors.push(error);
    else target[key] = input[key];
  }
}

function mergeTiles(settings: Settings, input: unknown, errors: string[]): void {
  if (input === undefined) return;
  if (!Array.isArray(input)) {
    errors.push("tiles must be an array");
    return;
  }
  const { style: styleSchema, fields } = SCHEMA.tiles;
  settings.tiles = input.map((entry: unknown, i) => {
    const tile = blankTile(settings);
    // Settings saved before tiles had a colour mode get the mode of the default tile with the
    // same logo.
    const known = isRecord(entry) && DEFAULTS.tiles.find(({ logo }) => logo === entry["logo"]);
    if (known) tile.colorMode = tile.style.colorMode = known.colorMode;
    mergeFields(tile, entry, fields, `tiles[${i}]`, errors);
    if (isRecord(entry)) {
      mergeFields(tile.style, entry["style"], styleSchema.fields, `tiles[${i}].style`, errors);
    }
    return tile;
  });
}

// Settings from any parsed JSON value: every key of DEFAULTS that the value lacks or gets
// wrong keeps its default, and keys that DEFAULTS lacks are dropped.
export function mergeSettings(input: unknown): Parsed {
  if (!isRecord(input)) return { ok: false, error: "The config must be a JSON object." };
  const settings = structuredClone(DEFAULTS);
  const errors: string[] = [];
  const root: Record<string, unknown> = settings;
  const schema: Record<string, { fields: FolderFields }> = SCHEMA;
  for (const [key, folder] of Object.entries(root)) {
    const fields = schema[key]?.fields;
    if (key !== "tiles" && isRecord(folder) && fields) {
      mergeFields(folder, input[key], fields, key, errors);
    }
  }
  mergeTiles(settings, input["tiles"], errors);
  settings.grid.cols = Math.round(settings.grid.cols);
  settings.grid.rows = Math.round(settings.grid.rows);
  resizeTiles(settings);
  return { ok: true, settings, rejected: errors };
}

export function parseSettings(text: string): Parsed {
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { ok: false, error: `The config is not valid JSON: ${error.message}` };
  }
  return mergeSettings(input);
}
