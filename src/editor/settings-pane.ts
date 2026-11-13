import * as ImagePlugin from "@kitschpatrol/tweakpane-plugin-image";
import * as TextareaPlugin from "@kitschpatrol/tweakpane-plugin-textarea";
import { atom } from "nanostores";
import { define } from "nanotags";
import { Pane, type FolderApi } from "tweakpane";
import { SCHEMA, type Settings } from "../engine/settings";
import { addFields } from "./pane-fields";
import { growTiles, isRecord, sameSettings, type FolderFields } from "./settings-io";
import { $logos, $saveProblems, $settings } from "./state";
import { buildTileFolders, showGridTiles, type TileFolders } from "./tile-folders";
import { pickTileLogo } from "./uploads";

declare global {
  interface HTMLElementTagNameMap {
    "az-settings": InstanceType<typeof AzSettings>;
  }
}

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

    let tilesFolder: FolderApi | undefined;
    const root: Record<string, unknown> = model;
    const schemas: Record<string, { title: string; expanded: boolean; fields: FolderFields }> =
      SCHEMA;
    for (const [key, schema] of Object.entries(schemas)) {
      // The export settings sit in the export pane.
      if (key === "export") continue;
      const folder = pane.addFolder({ title: schema.title, expanded: schema.expanded });
      const target = root[key];
      if (key === "tiles") tilesFolder = folder;
      else if (isRecord(target)) {
        addFields(folder, target, schema.fields, key === "grid" ? onGridChange : commit);
      }
    }
    if (!tilesFolder) throw new Error("SCHEMA lacks the tiles folder");

    const tileFolders: TileFolders = {
      folder: tilesFolder,
      model,
      logos: $logos.get(),
      commit,
      pick: (index, image) => {
        $notice.set("");
        pickTileLogo(image).then(
          ({ id, logo }) => {
            const tile = model.tiles[index];
            if (!tile) return;
            tile.logo = id;
            $logos.set({ ...$logos.get(), [id]: logo });
            commit();
          },
          (error: unknown) => {
            const reason = error instanceof Error ? error.message : String(error);
            $notice.set(`The picked file cannot be used as a logo: ${reason}`);
          },
        );
      },
    };

    function rebuildTiles() {
      tileFolders.logos = $logos.get();
      buildTileFolders(tileFolders);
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

    ctx.effect($logos, rebuildTiles);
    ctx.effect($settings, (settings) => {
      if (!sameSettings(model, settings)) importSettings(settings);
    });
    ctx.effect([$notice, $saveProblems], (text, problems) => {
      notice.textContent = [text, problems.settings, problems.logos].filter(Boolean).join(" ");
      notice.hidden = !notice.textContent;
    });
  });
