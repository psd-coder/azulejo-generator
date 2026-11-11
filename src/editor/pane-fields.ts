import type { FolderApi } from "tweakpane";
import type { FolderFields } from "./settings-io";

function paramsOf(field: FolderFields[string], value: unknown) {
  if (field.options) return { label: field.label, options: field.options };
  if (typeof value === "number") {
    return { label: field.label, min: field.min, max: field.max, step: field.step };
  }
  if (typeof value === "string" && value.startsWith("#")) {
    return { label: field.label, view: "color" };
  }
  return { label: field.label };
}

// One control for each field, bound to the value of the same key in `target`.
export function addFields(
  folder: FolderApi,
  target: Record<string, unknown>,
  fields: FolderFields,
  onChange: (key: string) => void,
): void {
  for (const [key, field] of Object.entries(fields)) {
    const binding = folder.addBinding(target, key, paramsOf(field, target[key]));
    binding.on("change", () => onChange(key));
    if (field.hint) binding.element.title = field.hint;
  }
}
