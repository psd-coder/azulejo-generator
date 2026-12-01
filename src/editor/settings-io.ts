import * as v from "valibot";
import { blankTile, DEFAULTS, SCHEMA, type Settings } from "../engine/settings";

export type Field = {
  label: string;
  min?: number;
  max?: number;
  step?: number;
  options?: Record<string, unknown>;
  hint?: string;
};
export type FolderFields = Record<string, Field>;

// An uploaded tile image: SVG text, or a data URL of a raster image.
const ImageFileSchema = v.object({
  name: v.string(),
  source: v.pipe(
    v.string(),
    v.check(
      (source) => source.startsWith("data:image/") || /^\s*(<\?xml|<svg)/.test(source),
      "must be SVG text or a data:image/ URL",
    ),
  ),
});
export type ImageFile = v.InferOutput<typeof ImageFileSchema>;

// Tile images by the id that the tiles refer to them by.
export const ImagesSchema = v.record(v.string(), ImageFileSchema);
export type Images = v.InferOutput<typeof ImagesSchema>;

const ConfigSchema = v.object({
  version: v.literal(1),
  settings: v.unknown(),
  // The images keep the key of older config files, so those files still load.
  logos: ImagesSchema,
});

export type Parsed<TValue> = { ok: true; value: TValue } | { ok: false; error: string };

const HEX = /^#[0-9a-f]{6}$/i;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const sameSettings = (a: Settings, b: Settings) => JSON.stringify(a) === JSON.stringify(b);

export const gridSize = ({ grid }: Settings) => grid.cols * grid.rows;

// Adds tiles until there is one for each grid cell. A new tile is the default tile at the same
// index, or a blank one past the default tiles. Tiles past the grid stay, so a grid that shrinks
// and grows again gets its tiles back.
export function growTiles(settings: Settings): void {
  for (let i = settings.tiles.length; i < gridSize(settings); i++) {
    const preset = DEFAULTS.tiles[i];
    settings.tiles.push(preset ? structuredClone(preset) : blankTile(settings));
  }
}

// The value schema of one setting. The type comes from its default, and the range or options
// from its field.
function valueSchema(fallback: unknown, field: Field | undefined): v.GenericSchema {
  const options = field?.options;
  if (options) {
    const values = Object.values(options);
    return v.custom((value) => values.includes(value), `must be one of ${values.join(", ")}`);
  }
  if (typeof fallback === "number") {
    const checks: v.GenericPipeItem<number>[] = [v.finite("must be a finite number")];
    if (field?.min !== undefined)
      checks.push(v.minValue(field.min, `must be ${field.min} or more`));
    if (field?.max !== undefined)
      checks.push(v.maxValue(field.max, `must be ${field.max} or less`));
    return v.pipe(v.number("must be a number"), ...checks);
  }
  if (typeof fallback === "boolean") return v.boolean("must be true or false");
  if (typeof fallback === "string" && HEX.test(fallback)) {
    return v.pipe(v.string("must be a colour"), v.regex(HEX, "must be a colour like #1a2b3c"));
  }
  return v.string("must be a string");
}

// The values of a folder of settings. A missing value takes its default. In a lenient folder, a
// wrong value takes its default too, and in a strict one it is an issue.
function folderEntries(defaults: object, fields: FolderFields, lenient: boolean) {
  const entries = Object.entries(defaults).map(([key, fallback]: [string, unknown]) => {
    const value = v.optional(valueSchema(fallback, fields[key]), fallback);
    return [key, lenient ? v.fallback(value, fallback) : value] as const;
  });
  return Object.fromEntries(entries);
}

const folderSchema = (defaults: object, fields: FolderFields, lenient: boolean) =>
  v.object(folderEntries(defaults, fields, lenient), "must be an object");

function tilesSchema(lenient: boolean): v.GenericSchema {
  const { style, ...tile } = blankTile(DEFAULTS);
  const tileSchema = v.object(
    {
      ...folderEntries(tile, SCHEMA.tiles.fields, lenient),
      style: v.optional(folderSchema(style, SCHEMA.tiles.style.fields, lenient), {}),
    },
    "must be an object",
  );
  return v.array(lenient ? v.fallback(tileSchema, () => blankTile(DEFAULTS)) : tileSchema);
}

// The settings schema. It is built from DEFAULTS and SCHEMA, which the schema check of the
// development build keeps in step, so its output has the shape of Settings.
function settingsSchema(lenient: boolean): v.GenericSchema<unknown, Settings> {
  const schemas: Record<string, { fields: FolderFields }> = SCHEMA;
  const entries = Object.entries(DEFAULTS).map(([key, defaults]: [string, unknown]) => {
    if (key === "tiles") return [key, v.optional(tilesSchema(lenient), DEFAULTS.tiles)] as const;
    const fields = schemas[key]?.fields;
    if (!isRecord(defaults) || !fields) throw new Error(`SCHEMA lacks the ${key} folder`);
    const folder = v.optional(folderSchema(defaults, fields, lenient), {});
    return [key, lenient ? v.fallback(folder, () => structuredClone(defaults)) : folder] as const;
  });
  // The schema is built at runtime from the two objects, so the compiler cannot follow its type.
  return v.object(Object.fromEntries(entries)) as unknown as v.GenericSchema<unknown, Settings>;
}

const strictSettings = settingsSchema(false);
const lenientSettings = settingsSchema(true);

const issueText = (issues: v.BaseIssue<unknown>[]) =>
  issues.map((issue) => `${v.getDotPath(issue) ?? "config"} ${issue.message}`).join("; ");

function finish(settings: Settings): Settings {
  settings.grid.cols = Math.round(settings.grid.cols);
  settings.grid.rows = Math.round(settings.grid.rows);
  for (const tile of settings.tiles) {
    tile.spanCols = Math.round(tile.spanCols);
    tile.spanRows = Math.round(tile.spanRows);
  }
  growTiles(settings);
  return settings;
}

// Settings that any wrong value rejects, with every issue in the error.
export function parseSettings(input: unknown): Parsed<Settings> {
  const result = v.safeParse(strictSettings, input);
  if (!result.success) return { ok: false, error: issueText(result.issues) };
  return { ok: true, value: finish(result.output) };
}

// Settings in which every wrong value keeps its default. `rejected` lists those values.
export function repairSettings(input: unknown): { settings: Settings; rejected: string } {
  const strict = v.safeParse(strictSettings, input);
  const rejected = strict.success ? "" : issueText(strict.issues);
  return { settings: finish(v.parse(lenientSettings, input)), rejected };
}

export type Config = { settings: Settings; images: Images };

export function parseConfig(text: string): Parsed<Config> {
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { ok: false, error: `The config is not valid JSON: ${error.message}` };
  }
  const config = v.safeParse(ConfigSchema, input);
  if (!config.success) return { ok: false, error: issueText(config.issues) };
  const settings = parseSettings(config.output.settings);
  if (!settings.ok) return settings;
  return { ok: true, value: { settings: settings.value, images: config.output.logos } };
}

// The config file keeps only the images that a tile uses.
export function configText(settings: Settings, images: Images): string {
  const used = Object.entries(images).filter(([id]) => settings.tiles.some((t) => t.logo === id));
  const config: v.InferInput<typeof ConfigSchema> = {
    version: 1,
    settings,
    logos: Object.fromEntries(used),
  };
  return `${JSON.stringify(config, null, 2)}\n`;
}
