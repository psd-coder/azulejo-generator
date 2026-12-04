import * as ImagePlugin from "@kitschpatrol/tweakpane-plugin-image";
import * as TextareaPlugin from "@kitschpatrol/tweakpane-plugin-textarea";
import { atom } from "nanostores";
import { define } from "nanotags";
import type { BindingApi } from "@tweakpane/core";
import { Pane, type FolderApi } from "tweakpane";
import { DEFAULTS, SCHEMA, type Schema, type Settings } from "../engine/settings";
import { applyScheme, isSchemeName, SCHEME_OPTIONS, schemeOf } from "./color-schemes";
import { buildImagesFolder } from "./images-folder";
import { addFields } from "./pane-fields";
import { growTiles, isRecord, sameSettings, type FolderFields, type Images } from "./settings-io";
import { $images, $saveProblems, $settings } from "./state";
import { buildTileFolders, showGridTiles, tileTitle, type TileFolders } from "./tile-folders";
import { IMAGE_EXTENSIONS, readImageFile } from "./uploads";

declare global {
  interface HTMLElementTagNameMap {
    "az-settings": InstanceType<typeof AzSettings>;
  }
}

// The folders of the export settings sit in the export pane.
type PaneFolder = Exclude<keyof Schema, "export" | "tiles">;
type Group = { title: string; folders: readonly PaneFolder[] };

// The folders from the global settings to the local ones, with the fine finish last. A group
// holds its folders as sub-folders.
const SIDEBAR = [
  "image",
  "grid",
  "design",
  "texture",
  "palette",
  "wall",
  "panel",
  { title: "Motif details", folders: ["sprigs", "centre"] },
  "tiles",
  {
    title: "Finish",
    folders: ["grout", "glaze", "wear", "grime", "shape", "depth", "surface", "painting"],
  },
] as const satisfies readonly (PaneFolder | "design" | "tiles" | Group)[];

// The shared styles of the tile images and labels, as sub-folders of Tiles, before the tiles
// that can override them.
const TILE_STYLES = ["logo", "label"] as const satisfies readonly PaneFolder[];

type Entry = (typeof SIDEBAR)[number];
type Listed =
  Extract<Entry, string> | Extract<Entry, Group>["folders"][number] | (typeof TILE_STYLES)[number];
// Fails to compile while a folder of SCHEMA is missing from the sidebar, so it has no controls.
const sidebarIsComplete: Exclude<keyof Schema, Listed | "export"> extends never ? true : false =
  true;

type FieldRef = readonly [folder: PaneFolder, field: string];

// Fields that the sidebar shows in another folder, at its end. Their own folders leave them out.
// Design holds the choices that Randomize makes, so the user can change one of them alone, and
// Palette holds the tones of the paint next to its colours.
const MOVED_FIELDS = {
  design: [
    ["panel", "border"],
    ["sprigs", "motif"],
    ["centre", "motif"],
  ],
  palette: [
    ["painting", "ornamentTone"],
    ["painting", "logoTone"],
  ],
} as const satisfies Partial<Record<PaneFolder | "design", readonly FieldRef[]>>;

const isMoved = (key: string, name: string) =>
  Object.values(MOVED_FIELDS).some((refs) =>
    refs.some(([folder, field]) => folder === key && field === name),
  );

const AzSettings = define("az-settings")
  .withRefs((r) => ({ notice: r.one("p"), container: r.one("div") }))
  .setup((ctx) => {
    const { notice, container } = ctx.refs;
    const $notice = atom("");
    const model: Settings = structuredClone($settings.get());
    const pane = new Pane({ container });
    pane.registerPlugin(ImagePlugin);
    pane.registerPlugin(TextareaPlugin);
    ctx.onCleanup(() => pane.dispose());

    function commit() {
      if (!sameSettings(model, $settings.get())) $settings.set(structuredClone(model));
    }

    function onGridChange(key: string) {
      if (key === "cols" || key === "rows") {
        const count = model.tiles.length;
        growTiles(model);
        if (model.tiles.length !== count) rebuildTiles();
        else showGridTiles(tileFolders);
      }
      commit();
    }

    // The scheme list shows the scheme of the current colours. Picking one sets the colours,
    // and the colour fields below it stay free to tune.
    const scheme: { name: string } = { name: schemeOf(model) };
    let schemeBinding: BindingApi | undefined;
    function addSchemeField(folder: FolderApi) {
      const binding = folder.addBinding(scheme, "name", {
        label: "Scheme",
        options: SCHEME_OPTIONS,
      });
      binding.on("change", () => {
        if (!isSchemeName(scheme.name)) return;
        applyScheme(model, scheme.name);
        pane.refresh();
        commit();
      });
      return binding;
    }
    function showScheme() {
      const name = schemeOf(model);
      if (name === scheme.name) return;
      scheme.name = name;
      schemeBinding?.refresh();
    }

    // Shows the reset buttons of every folder again, after the settings changed.
    const showResets: (() => void)[] = [];
    const root: Record<string, unknown> = model;
    const defaults: Record<string, unknown> = DEFAULTS;
    const schemas: Record<string, { title: string; expanded: boolean; fields: FolderFields }> =
      SCHEMA;

    function schemaOf(key: string) {
      const schema = schemas[key];
      if (!schema) throw new Error(`SCHEMA lacks the ${key} folder`);
      return schema;
    }

    function addFolderFields(folder: FolderApi, key: string, fields: FolderFields) {
      const target = root[key];
      const folderDefaults = defaults[key];
      if (!isRecord(target) || !isRecord(folderDefaults)) {
        throw new Error(`${key} is not a folder of the settings`);
      }
      const onChange = key === "grid" ? onGridChange : commit;
      showResets.push(addFields(folder, target, fields, () => folderDefaults, onChange));
    }

    function addMovedFields(folder: FolderApi, refs: readonly FieldRef[]) {
      for (const [key, name] of refs) {
        const field = schemaOf(key).fields[name];
        if (!field) throw new Error(`SCHEMA lacks ${key}.${name}`);
        addFolderFields(folder, key, { [name]: field });
      }
    }

    function addSettingsFolder(parent: FolderApi, key: PaneFolder) {
      const { title, expanded, fields } = schemaOf(key);
      const folder = parent.addFolder({ title, expanded });
      const own = Object.entries(fields).filter(([name]) => !isMoved(key, name));
      addFolderFields(folder, key, Object.fromEntries(own));
      if (key === "palette") addMovedFields(folder, MOVED_FIELDS.palette);
    }

    function addDesignFolder() {
      const folder = pane.addFolder({ title: "Design", expanded: true });
      schemeBinding = addSchemeField(folder);
      addMovedFields(folder, MOVED_FIELDS.design);
    }

    function addTilesFolder() {
      const { title, expanded } = SCHEMA.tiles;
      const folder = pane.addFolder({ title, expanded });
      const images = folder.addFolder({ title: "Images", expanded: false });
      for (const key of TILE_STYLES) addSettingsFolder(folder, key);
      return { images, tiles: folder.addFolder({ title: "Tiles", expanded: true }) };
    }

    let tilesFolder: FolderApi | undefined;
    let imagesFolder: FolderApi | undefined;
    for (const entry of SIDEBAR) {
      if (entry === "design") addDesignFolder();
      else if (entry === "tiles") ({ tiles: tilesFolder, images: imagesFolder } = addTilesFolder());
      else if (typeof entry === "string") addSettingsFolder(pane, entry);
      else {
        const group = pane.addFolder({ title: entry.title, expanded: false });
        for (const key of entry.folders) addSettingsFolder(group, key);
      }
    }
    if (!tilesFolder || !imagesFolder) throw new Error("the sidebar lacks the tiles folder");

    const tileFolders: TileFolders = {
      folder: tilesFolder,
      model,
      images: $images.get(),
      showResets: [],
      commit,
    };

    function rebuildTiles() {
      tileFolders.images = $images.get();
      buildTileFolders(tileFolders);
    }

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = IMAGE_EXTENSIONS.join(",");
    fileInput.multiple = true;
    fileInput.hidden = true;
    container.append(fileInput);

    // Decodes every file first, so a broken file adds none of them.
    async function upload(files: File[]) {
      $notice.set("");
      try {
        const added: Images = {};
        const read = await Promise.all(files.map(readImageFile));
        for (const image of read) added[`image-${crypto.randomUUID()}`] = image;
        $images.set({ ...$images.get(), ...added });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        $notice.set(`No image was added: ${reason}`);
      }
    }

    // Removes an image from the config. The tiles that show it turn blank, after a confirm.
    function removeImage(id: string, name: string) {
      const users = model.tiles.flatMap((tile, i) =>
        tile.logo === id ? [tileTitle(tile, i)] : [],
      );
      const question = `Remove ${name}? These tiles lose their image: ${users.join(", ")}.`;
      if (users.length && !confirm(question)) return;
      for (const tile of model.tiles) if (tile.logo === id) tile.logo = "";
      commit();
      $images.set(Object.fromEntries(Object.entries($images.get()).filter(([key]) => key !== id)));
    }

    // Settings that another component replaced, such as Load config or Reset.
    function importSettings(settings: Settings) {
      const next: Record<string, unknown> = structuredClone(settings);
      for (const [key, folder] of Object.entries(root)) {
        if (key === "tiles") continue;
        if (isRecord(folder)) Object.assign(folder, next[key]);
      }
      model.tiles = structuredClone(settings.tiles);
      rebuildTiles();
      pane.refresh();
    }

    ctx.on(fileInput, "change", () => {
      const files = [...(fileInput.files ?? [])];
      fileInput.value = "";
      if (files.length) void upload(files);
    });

    ctx.effect($images, (value) => {
      rebuildTiles();
      const folder = { folder: imagesFolder, upload: () => fileInput.click(), remove: removeImage };
      buildImagesFolder(folder, value);
    });
    ctx.effect($settings, (settings) => {
      if (!sameSettings(model, settings)) importSettings(settings);
      showScheme();
      for (const show of [...showResets, ...tileFolders.showResets]) show();
    });
    ctx.effect([$notice, $saveProblems], (text, problems) => {
      notice.textContent = [text, problems.settings, problems.images].filter(Boolean).join(" ");
      notice.hidden = !notice.textContent;
    });
  });
