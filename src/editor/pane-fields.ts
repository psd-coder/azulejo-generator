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

// Colour fields may come back in another letter case than the defaults.
const sameValue = (a: unknown, b: unknown) =>
  typeof a === "string" && typeof b === "string" ? a.toLowerCase() === b.toLowerCase() : a === b;

function resetButton(title: string, className: string, onClick: () => void) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = "↺";
  button.title = title;
  button.addEventListener("click", onClick);
  return button;
}

// Shows a reset button while there is something to reset. A hidden button keeps its place, so
// the buttons of all rows stay in one column.
const showButton = (button: HTMLButtonElement, shown: boolean) => {
  button.style.visibility = shown ? "" : "hidden";
};

// One control for each field, bound to the value of the same key in `target`, with a reset
// button at the end of its row. A folder of several fields also gets a reset button in its
// title, before the collapse toggle, that resets them all.
// `defaults` gives the default values of the folder, which can depend on other settings. The
// returned function shows the reset buttons again after the values changed elsewhere, such as
// on Load config.
export function addFields(
  folder: FolderApi,
  target: Record<string, unknown>,
  fields: FolderFields,
  defaults: () => Record<string, unknown>,
  onChange: (key: string) => void,
): () => void {
  const resets: [key: string, button: HTMLButtonElement][] = [];
  let resetAll: HTMLButtonElement | undefined;
  const isDefault = (key: string) => sameValue(target[key], defaults()[key]);
  const showResets = () => {
    for (const [key, button] of resets) showButton(button, !isDefault(key));
    if (resetAll) showButton(resetAll, !resets.every(([key]) => isDefault(key)));
  };
  const reset = (keys: string[]) => {
    const changed = keys.filter((key) => !isDefault(key));
    for (const key of changed) target[key] = structuredClone(defaults()[key]);
    folder.refresh();
    for (const key of changed) onChange(key);
    showResets();
  };

  for (const [key, field] of Object.entries(fields)) {
    const binding = folder.addBinding(target, key, paramsOf(field, target[key]));
    binding.on("change", () => {
      onChange(key);
      showResets();
    });
    if (field.hint) binding.element.title = field.hint;
    const button = resetButton("Reset to default", "reset", () => reset([key]));
    binding.element.append(button);
    resets.push([key, button]);
  }
  if (resets.length > 1) {
    resetAll = resetButton("Reset this section to defaults", "reset reset-section", () =>
      reset(Object.keys(fields)),
    );
    folder.element.append(resetAll);
  }
  showResets();
  return showResets;
}
