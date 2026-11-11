import { blankTile, DEFAULTS, SCHEMA } from "../engine/settings";
import { mergeSettings } from "./settings-io";

function compareKeys(path: string, settings: object, schema: object, problems: string[]): void {
  const settingKeys = Object.keys(settings);
  const schemaKeys = Object.keys(schema);
  for (const key of settingKeys) {
    if (!schemaKeys.includes(key)) problems.push(`SCHEMA lacks ${path}${key}`);
  }
  for (const key of schemaKeys) {
    if (!settingKeys.includes(key)) problems.push(`DEFAULTS lacks ${path}${key}`);
  }
}

// The editor builds its controls from SCHEMA, so a setting that SCHEMA lacks has no control,
// and a control that DEFAULTS lacks edits nothing.
function checkSchema(): void {
  const problems: string[] = [];
  const { tiles: tileSchema, ...folderSchemas } = SCHEMA;
  compareKeys("", DEFAULTS, SCHEMA, problems);
  const schemas: Record<string, { fields: object }> = folderSchemas;
  for (const [key, folder] of Object.entries(DEFAULTS)) {
    const schema = schemas[key];
    if (key !== "tiles" && schema) compareKeys(`${key}.`, folder, schema.fields, problems);
  }
  const { style, ...tile } = blankTile(DEFAULTS);
  compareKeys("tiles[].", tile, tileSchema.fields, problems);
  compareKeys("tiles[].style.", style, tileSchema.style.fields, problems);
  const parsed = mergeSettings(structuredClone(DEFAULTS));
  const rejected = parsed.ok ? parsed.rejected : [parsed.error];
  if (rejected.length) problems.push(`DEFAULTS do not pass SCHEMA: ${rejected.join("; ")}`);
  if (problems.length) throw new Error(`DEFAULTS and SCHEMA disagree:\n${problems.join("\n")}`);
}

if (import.meta.env.DEV) checkSchema();
