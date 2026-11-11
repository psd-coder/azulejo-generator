import { FolderApi } from "tweakpane";
import { assets } from "../assets";
import { clamp } from "../engine/math";
import { globalTileStyle, SCHEMA, type Settings, type TileSettings } from "../engine/settings";
import { svgUrl } from "../images";
import { addFields } from "./pane-fields";
import { gridSize } from "./settings-io";
import { $sharedLabelSize, type Upload } from "./state";
import { isUploadId } from "./uploads";

const IMAGE_EXTENSIONS = [".svg", ".png", ".jpg", ".jpeg", ".webp"];

export type TileFolders = {
  folder: FolderApi;
  model: Settings;
  uploads: Record<string, Upload>;
  commit: () => void;
  pick: (index: number, image: HTMLImageElement) => void;
};

export const tileTitle = (tile: TileSettings, index: number) =>
  tile.label.replace(/\s+/g, " ").trim() || `Tile ${index + 1}`;

function imageOf(logo: string, uploads: Record<string, Upload>): string {
  const builtIn = assets.logos[logo];
  if (builtIn !== undefined) return builtIn.startsWith("data:") ? builtIn : svgUrl(builtIn);
  return uploads[logo]?.source ?? "placeholder";
}

function logoOptions(logo: string, uploads: Record<string, Upload>): Record<string, string> {
  const options: Record<string, string> = { none: "" };
  for (const id of Object.keys(assets.logos)) options[id] = id;
  Object.entries(uploads).forEach(([id, upload], i) => {
    options[`Upload ${i + 1}: ${upload.name}`] = id;
  });
  if (logo && !Object.values(options).includes(logo)) {
    options[isUploadId(logo) ? "Missing upload" : `Missing: ${logo}`] = logo;
  }
  return options;
}

function addTileFolder(folders: TileFolders, tile: TileSettings, index: number, expanded: boolean) {
  const { model, uploads, commit } = folders;
  const { fields, style: styleSchema } = SCHEMA.tiles;
  const folder = folders.folder.addFolder({ title: tileTitle(tile, index), expanded });

  // The image control holds an image element after a pick, so it edits a copy of the logo
  // and `pick` turns the file into a logo id.
  const proxy: { image: string | HTMLImageElement } = { image: imageOf(tile.logo, uploads) };
  const image = folder.addBinding(proxy, "image", {
    label: fields.logo.label,
    view: "input-image",
    imageFit: "contain",
    extensions: IMAGE_EXTENSIONS,
  });
  image.on("change", ({ value }) => {
    if (value instanceof HTMLImageElement && value.src.startsWith("blob:")) {
      folders.pick(index, value);
    }
  });

  folder
    .addBinding(tile, "logo", { label: "Built-in logo", options: logoOptions(tile.logo, uploads) })
    .on("change", () => {
      proxy.image = imageOf(tile.logo, uploads);
      image.refresh();
      commit();
    });

  const label = folder.addBinding(tile, "label", {
    label: fields.label.label,
    view: "textarea",
    rows: 2,
    placeholder: "",
  });
  label.on("change", () => {
    folder.title = tileTitle(tile, index);
    commit();
  });
  // The plugin reads the text on keyup only, so a paste with the mouse would not reach it.
  const labelInput = label.element.querySelector("textarea");
  if (!labelInput) throw new Error("the label field has no textarea");
  labelInput.addEventListener("input", () => {
    tile.label = labelInput.value;
    folder.title = tileTitle(tile, index);
    commit();
  });

  const colorMode = folder.addBinding(tile, "colorMode", {
    ...fields.colorMode,
    hidden: tile.override,
  });
  colorMode.on("change", commit);

  const override = folder.addBinding(tile, "override", { label: fields.override.label });
  const style = folder.addFolder({
    title: styleSchema.title,
    expanded: styleSchema.expanded,
    hidden: !tile.override,
  });
  override.on("change", () => {
    if (tile.override) {
      // The tile starts from how it looks now, so its label keeps the size that it shares.
      const field = styleSchema.fields.labelSize;
      const shared = $sharedLabelSize.get() ?? model.label.size;
      const labelSize = "min" in field ? clamp(shared, field.min, field.max) : shared;
      Object.assign(tile.style, globalTileStyle(model.logo, model.label, tile.colorMode), {
        labelSize,
      });
      style.refresh();
    }
    style.hidden = !tile.override;
    colorMode.hidden = tile.override;
    commit();
  });
  addFields(style, tile.style, styleSchema.fields, commit);
}

// Replaces the folder of every tile and keeps which of them were open.
export function buildTileFolders(folders: TileFolders): void {
  const expanded = folders.folder.children.map(
    (child) => child instanceof FolderApi && child.expanded,
  );
  for (const child of folders.folder.children) child.dispose();
  folders.model.tiles.forEach((tile, i) => addTileFolder(folders, tile, i, expanded[i] ?? false));
  showGridTiles(folders);
}

// Hides the folders of the tiles that are past the grid.
export function showGridTiles({ folder, model }: TileFolders): void {
  const size = gridSize(model);
  folder.children.forEach((child, i) => {
    child.hidden = i >= size;
  });
}
