import { FolderApi } from "tweakpane";
import { gridSpans } from "../engine/geometry";
import { clamp } from "../engine/math";
import { globalTileStyle, SCHEMA, type Settings, type TileSettings } from "../engine/settings";
import { imageUrl } from "../images";
import { namedImages } from "./images-folder";
import { addFields } from "./pane-fields";
import { gridSize, type Images } from "./settings-io";
import { $sharedLabelSize } from "./state";

export type TileFolders = {
  folder: FolderApi;
  model: Settings;
  images: Images;
  // Shows the reset buttons of the tile styles again, after the settings changed.
  showResets: (() => void)[];
  commit: () => void;
};

export const tileTitle = (tile: TileSettings, index: number) =>
  tile.label.replace(/\s+/g, " ").trim() || `Tile ${index + 1}`;

function previewOf(id: string, images: Images): string {
  const file = images[id];
  return file ? imageUrl(file.source) : "placeholder";
}

function imageOptions(id: string, images: Images): Record<string, string> {
  const options: Record<string, string> = { none: "" };
  for (const image of namedImages(images)) options[image.name] = image.id;
  if (id && !Object.values(options).includes(id)) options["Missing image"] = id;
  return options;
}

function addTileFolder(folders: TileFolders, tile: TileSettings, index: number, expanded: boolean) {
  const { model, images, commit } = folders;
  const { fields, style: styleSchema } = SCHEMA.tiles;
  const folder = folders.folder.addFolder({ title: tileTitle(tile, index), expanded });

  const select = folder.addBinding(tile, "logo", {
    label: fields.logo.label,
    options: imageOptions(tile.logo, images),
  });
  const proxy: { image: string | HTMLImageElement } = { image: previewOf(tile.logo, images) };
  const preview = folder.addBinding(proxy, "image", {
    label: "",
    view: "input-image",
    imageFit: "contain",
    clickCallback: () => {},
    hidden: !tile.logo,
  });
  const showPreview = () => {
    proxy.image = previewOf(tile.logo, images);
    preview.refresh();
    preview.hidden = !tile.logo;
  };
  // The image control also takes a dropped file. The preview only shows the picked image, so a
  // drop puts that image back.
  preview.on("change", ({ value }) => {
    if (value !== previewOf(tile.logo, images)) showPreview();
  });
  select.on("change", () => {
    showPreview();
    commit();
  });

  const label = folder.addBinding(tile, "label", {
    label: fields.label.label,
    view: "textarea",
    rows: 2,
    placeholder: "",
  });
  label.on("change", () => {
    showGridTiles(folders);
    commit();
  });
  // The plugin reads the text on keyup only, so a paste with the mouse would not reach it.
  const labelInput = label.element.querySelector("textarea");
  if (!labelInput) throw new Error("the label field has no textarea");
  labelInput.addEventListener("input", () => {
    tile.label = labelInput.value;
    showGridTiles(folders);
    commit();
  });

  const span = folder.addFolder({ title: "Span", expanded: false });
  const { spanCols, spanRows } = fields;
  const single = () => ({ spanCols: 1, spanRows: 1 });
  const onSpan = () => {
    showGridTiles(folders);
    commit();
  };
  folders.showResets.push(addFields(span, tile, { spanCols, spanRows }, single, onSpan));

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
  // A tile style resets to the shared style, which the tile shows without its own style.
  const shared = () => globalTileStyle(model.logo, model.label, tile.colorMode);
  folders.showResets.push(addFields(style, tile.style, styleSchema.fields, shared, commit));
}

// Replaces the folder of every tile and keeps which of them were open.
export function buildTileFolders(folders: TileFolders): void {
  const expanded = folders.folder.children.map(
    (child) => child instanceof FolderApi && child.expanded,
  );
  for (const child of folders.folder.children) child.dispose();
  folders.showResets = [];
  folders.model.tiles.forEach((tile, i) => addTileFolder(folders, tile, i, expanded[i] ?? false));
  showGridTiles(folders);
}

// The index of the tile that covers each grid cell: the cell itself, or the tile whose span
// covers it.
function cellOwners(settings: Settings): number[] {
  const { cols } = settings.grid;
  const owners: number[] = [];
  gridSpans(settings).forEach((span, index) => {
    if (!span) return;
    const [r, c] = [Math.floor(index / cols), index % cols];
    for (let y = r; y < r + span.rows; y++) {
      for (let x = c; x < c + span.cols; x++) owners[y * cols + x] = index;
    }
  });
  return owners;
}

// Hides the folders of the tiles that are past the grid, and turns off the folders of the tiles
// that a span covers, with the covering tile in the title.
export function showGridTiles({ folder, model }: TileFolders): void {
  const size = gridSize(model);
  const owners = cellOwners(model);
  folder.children.forEach((child, i) => {
    child.hidden = i >= size;
    const tile = model.tiles[i];
    if (!(child instanceof FolderApi) || !tile) return;
    const owner = owners[i] ?? i;
    const ownerTile = model.tiles[owner];
    const covered = owner !== i && ownerTile !== undefined;
    child.disabled = covered;
    child.title = covered
      ? `${tileTitle(tile, i)}, covered by ${tileTitle(ownerTile, owner)}`
      : tileTitle(tile, i);
  });
}
