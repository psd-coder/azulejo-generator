import { FolderApi } from "tweakpane";
import { gridSpans } from "../engine/geometry";
import { clamp } from "../engine/math";
import { globalTileStyle, SCHEMA, type Settings, type TileSettings } from "../engine/settings";
import { imageUrl } from "../images";
import { addFields } from "./pane-fields";
import { gridSize, type Logos } from "./settings-io";
import { $sharedLabelSize } from "./state";

const IMAGE_EXTENSIONS = [".svg", ".png", ".jpg", ".jpeg", ".webp"];

export type TileFolders = {
  folder: FolderApi;
  model: Settings;
  logos: Logos;
  // Shows the reset buttons of the tile styles again, after the settings changed.
  showResets: (() => void)[];
  commit: () => void;
  pick: (index: number, image: HTMLImageElement) => void;
};

export const tileTitle = (tile: TileSettings, index: number) =>
  tile.label.replace(/\s+/g, " ").trim() || `Tile ${index + 1}`;

function imageOf(logo: string, logos: Logos): string {
  const file = logos[logo];
  return file ? imageUrl(file.source) : "placeholder";
}

// The logos of the config by file name. A name that two logos share gets a number.
function logoOptions(logo: string, logos: Logos): Record<string, string> {
  const options: Record<string, string> = { none: "" };
  for (const [id, file] of Object.entries(logos)) {
    let name = file.name;
    for (let n = 2; name in options; n++) name = `${file.name} ${n}`;
    options[name] = id;
  }
  if (logo && !Object.values(options).includes(logo)) options["Missing logo"] = logo;
  return options;
}

function addTileFolder(folders: TileFolders, tile: TileSettings, index: number, expanded: boolean) {
  const { model, logos, commit } = folders;
  const { fields, style: styleSchema } = SCHEMA.tiles;
  const folder = folders.folder.addFolder({ title: tileTitle(tile, index), expanded });

  // The image control holds an image element after a pick, so it edits a copy of the logo
  // and `pick` turns the file into a logo id.
  const proxy: { image: string | HTMLImageElement } = { image: imageOf(tile.logo, logos) };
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
    .addBinding(tile, "logo", {
      label: "Logo of the config",
      options: logoOptions(tile.logo, logos),
    })
    .on("change", () => {
      proxy.image = imageOf(tile.logo, logos);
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
