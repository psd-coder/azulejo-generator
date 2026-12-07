import { atom, computed, type ReadableAtom } from "nanostores";
import { define } from "nanotags";
import type { BindingApi } from "@tweakpane/core";
import { Pane, type FolderApi } from "tweakpane";
import { imageUrl, loadImage } from "../images";
import { CONFIG_FILE, IMAGE_FILE, TEXTURE_FILE, usesTexture } from "../engine/output";
import { DEFAULTS, SCHEMA } from "../engine/settings";
import { renderImage, renderTexture } from "../worker/client";
import { track } from "./analytics";
import { addFields } from "./pane-fields";
import { configText, parseConfig, type Images } from "./settings-io";
import { $assets, $images, $settings } from "./state";

declare global {
  interface HTMLElementTagNameMap {
    "az-exports": InstanceType<typeof AzExports>;
  }
}

type ExportName = typeof IMAGE_FILE | typeof TEXTURE_FILE;

type Message = { kind: "info" | "error"; text: string };

const NO_MESSAGE: Message = { kind: "info", text: "" };

// The values the pane shows. Tweakpane reads them from an object.
type Fields = { exportMessage: string; configMessage: string };

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

function download(blob: Blob, name: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 20000);
}

// A read-only text field as wide as the pane. It shows a new value when it is refreshed.
function addText(folder: FolderApi, fields: Fields, key: keyof Fields, rows: number) {
  const binding = folder.addBinding(fields, key, {
    readonly: true,
    multiline: true,
    rows,
    bufferSize: 1,
    interval: 0,
  });
  binding.label = null;
  return binding;
}

// Decodes every image of a config, so a config with a broken image changes nothing.
async function checkImages(images: Images): Promise<void> {
  await Promise.all(
    Object.values(images).map((image) =>
      loadImage(imageUrl(image.source)).catch((error: unknown) => {
        throw new Error(`The image ${image.name} cannot be decoded`, { cause: error });
      }),
    ),
  );
}

const AzExports = define("az-exports")
  .withRefs((r) => ({ container: r.one("div") }))
  .setup((ctx) => {
    const { container } = ctx.refs;
    const $busy = atom<ExportName | null>(null);
    const $exportMessage = atom<Message>(NO_MESSAGE);
    const $configMessage = atom<Message>(NO_MESSAGE);
    const $usesTexture = computed($settings, usesTexture);
    const fields: Fields = { exportMessage: "", configMessage: "" };

    const pane = new Pane({ container, title: "Export" });
    ctx.onCleanup(() => pane.dispose());
    const exportModel = { ...$settings.get().export };
    const showResets = addFields(
      pane,
      exportModel,
      SCHEMA.export.fields,
      () => DEFAULTS.export,
      () => $settings.set({ ...$settings.get(), export: { ...exportModel } }),
    );
    const imageButton = pane.addButton({ title: `Export ${IMAGE_FILE}` });
    const textureButton = pane.addButton({ title: `Export ${TEXTURE_FILE}` });
    const exportMessage = addText(pane, fields, "exportMessage", 2);
    const config = pane.addFolder({ title: "Config" });
    const saveConfig = config.addButton({ title: "Save config" });
    const loadConfig = config.addButton({ title: "Load config" });
    const reset = config.addButton({ title: "Reset to defaults" });
    const configMessage = addText(config, fields, "configMessage", 3);

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = ".json,application/json";
    fileInput.hidden = true;
    container.append(fileInput);

    // The export renders in the worker, so the page and the preview stay responsive meanwhile.
    async function exportFile(name: ExportName) {
      $busy.set(name);
      $exportMessage.set({ kind: "info", text: `Rendering ${name}…` });
      try {
        const settings = $settings.get();
        const { blob, width, height } =
          name === IMAGE_FILE
            ? await renderImage(settings, $assets.get())
            : await renderTexture(settings, settings.export.density, "image/jpeg");
        download(blob, name);
        track(name === IMAGE_FILE ? "export-image" : "export-texture");
        const size = (blob.size / 1048576).toFixed(2);
        $exportMessage.set({
          kind: "info",
          text: `Exported ${name}: ${width}×${height}, ${size} MB.`,
        });
      } catch (error) {
        $exportMessage.set({
          kind: "error",
          text: `Export of ${name} failed: ${errorText(error)}`,
        });
      } finally {
        $busy.set(null);
      }
    }

    async function load(file: File) {
      try {
        const parsed = parseConfig(await file.text());
        if (!parsed.ok) {
          $configMessage.set({ kind: "error", text: parsed.error });
          return;
        }
        await checkImages(parsed.value.images);
        $images.set(parsed.value.images);
        $settings.set(parsed.value.settings);
        track("load-config");
        $configMessage.set({ kind: "info", text: `Loaded ${file.name}.` });
      } catch (error) {
        $configMessage.set({ kind: "error", text: `${file.name}: ${errorText(error)}` });
      }
    }

    // A message field shows only while it has a message, in red for an error.
    function showMessage(binding: BindingApi, key: keyof Fields, $message: ReadableAtom<Message>) {
      ctx.effect($message, ({ kind, text }) => {
        fields[key] = text;
        binding.refresh();
        binding.hidden = !text;
        binding.element.dataset["state"] = kind;
      });
    }

    imageButton.on("click", () => void exportFile(IMAGE_FILE));
    textureButton.on("click", () => void exportFile(TEXTURE_FILE));
    saveConfig.on("click", () => {
      const text = configText($settings.get(), $images.get());
      download(new Blob([text], { type: "application/json" }), CONFIG_FILE);
      track("save-config");
      $configMessage.set({ kind: "info", text: `Saved ${CONFIG_FILE}.` });
    });
    loadConfig.on("click", () => fileInput.click());
    ctx.on(fileInput, "change", () => {
      const file = fileInput.files?.[0];
      fileInput.value = "";
      if (file) void load(file);
    });
    reset.on("click", () => {
      if (!confirm("Reset every setting to its default and remove the images?")) return;
      $images.set({});
      $settings.set(structuredClone(DEFAULTS));
      track("reset-config");
      $configMessage.set({ kind: "info", text: "Settings reset to defaults." });
    });

    ctx.effect($busy, (busy) => {
      imageButton.disabled = busy !== null;
      textureButton.disabled = busy !== null;
      imageButton.title = busy === IMAGE_FILE ? `Rendering ${IMAGE_FILE}…` : `Export ${IMAGE_FILE}`;
      textureButton.title =
        busy === TEXTURE_FILE ? `Rendering ${TEXTURE_FILE}…` : `Export ${TEXTURE_FILE}`;
    });
    ctx.effect($settings, (settings) => {
      if (settings.export.density === exportModel.density) return;
      Object.assign(exportModel, settings.export);
      pane.refresh();
      showResets();
    });
    ctx.effect($usesTexture, (uses) => {
      textureButton.hidden = !uses;
    });
    showMessage(exportMessage, "exportMessage", $exportMessage);
    showMessage(configMessage, "configMessage", $configMessage);
  });
