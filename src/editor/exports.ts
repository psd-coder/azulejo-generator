import * as TextareaPlugin from "@kitschpatrol/tweakpane-plugin-textarea";
import { atom, computed, type ReadableAtom } from "nanostores";
import { define } from "nanotags";
import type { BindingApi } from "@tweakpane/core";
import { Pane, type FolderApi } from "tweakpane";
import { frontmatter, IMAGE_FILE, TEXTURE_FILE, usesTexture } from "../engine/output";
import { render } from "../engine/render";
import { DEFAULTS } from "../engine/settings";
import { renderTexture } from "../engine/texture";
import { parseSettings } from "./settings-io";
import { $assets, $settings } from "./state";

declare global {
  interface HTMLElementTagNameMap {
    "az-exports": InstanceType<typeof AzExports>;
  }
}

const JPEG_QUALITY = 0.92;

type ExportName = typeof IMAGE_FILE | typeof TEXTURE_FILE;

type Message = { kind: "info" | "error"; text: string };

const NO_MESSAGE: Message = { kind: "info", text: "" };

// The values the pane shows. Tweakpane reads them from an object.
type Fields = { frontmatter: string; exportMessage: string; json: string; configMessage: string };

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

// Waits until the browser has painted, so the busy state shows before a render blocks the page.
const painted = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

async function download(canvas: HTMLCanvasElement, name: ExportName): Promise<string> {
  const type = name.endsWith(".png") ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, JPEG_QUALITY),
  );
  if (!blob) throw new Error("the browser returned no image data");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 20000);
  const size = (blob.size / 1048576).toFixed(2);
  return `Exported ${name}: ${canvas.width}×${canvas.height}, ${size} MB.`;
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

const AzExports = define("az-exports")
  .withRefs((r) => ({ container: r.one("div") }))
  .setup((ctx) => {
    const { container } = ctx.refs;
    const $busy = atom<ExportName | null>(null);
    const $exportMessage = atom<Message>(NO_MESSAGE);
    const $configMessage = atom<Message>(NO_MESSAGE);
    const $frontmatter = computed($settings, frontmatter);
    const $usesTexture = computed($settings, usesTexture);
    const fields: Fields = { frontmatter: "", exportMessage: "", json: "", configMessage: "" };

    const pane = new Pane({ container, title: "Export" });
    ctx.onCleanup(() => pane.dispose());
    pane.registerPlugin(TextareaPlugin);
    const imageButton = pane.addButton({ title: `Export ${IMAGE_FILE}` });
    const textureButton = pane.addButton({ title: `Export ${TEXTURE_FILE}` });
    const exportMessage = addText(pane, fields, "exportMessage", 2);
    const frontmatterField = addText(pane, fields, "frontmatter", 7);
    const copyFrontmatter = pane.addButton({ title: "Copy frontmatter" });
    const config = pane.addFolder({ title: "Config" });
    const jsonField = config.addBinding(fields, "json", {
      view: "textarea",
      rows: 8,
      placeholder: "Paste a config JSON",
    });
    jsonField.label = null;
    // The plugin reads the text on keyup only, so a paste with the mouse would not reach it.
    const jsonInput = jsonField.element.querySelector("textarea");
    if (!jsonInput) throw new Error("the config field has no textarea");
    const copyJson = config.addButton({ title: "Copy JSON" });
    const applyJson = config.addButton({ title: "Apply JSON" });
    const reset = config.addButton({ title: "Reset to defaults" });
    const configMessage = addText(config, fields, "configMessage", 3);

    async function exportFile(name: ExportName) {
      $busy.set(name);
      $exportMessage.set({ kind: "info", text: `Rendering ${name}…` });
      try {
        await painted();
        const settings = $settings.get();
        const canvas =
          name === IMAGE_FILE
            ? await render(settings, 1, $assets.get())
            : await renderTexture(settings, 1);
        $exportMessage.set({ kind: "info", text: await download(canvas, name) });
      } catch (error) {
        $exportMessage.set({
          kind: "error",
          text: `Export of ${name} failed: ${errorText(error)}`,
        });
      } finally {
        $busy.set(null);
      }
    }

    function copy(text: string, done: string, $message: typeof $exportMessage) {
      navigator.clipboard.writeText(text).then(
        () => $message.set({ kind: "info", text: done }),
        (error: unknown) =>
          $message.set({ kind: "error", text: `Copy failed: ${errorText(error)}` }),
      );
    }

    // A message field shows only while it has a message, in red for an error.
    function showMessage(
      binding: BindingApi,
      key: "exportMessage" | "configMessage",
      $message: ReadableAtom<Message>,
    ) {
      ctx.effect($message, ({ kind, text }) => {
        fields[key] = text;
        binding.refresh();
        binding.hidden = !text;
        binding.element.dataset["state"] = kind;
      });
    }

    imageButton.on("click", () => void exportFile(IMAGE_FILE));
    textureButton.on("click", () => void exportFile(TEXTURE_FILE));
    copyFrontmatter.on("click", () =>
      copy($frontmatter.get(), "Frontmatter copied.", $exportMessage),
    );
    copyJson.on("click", () =>
      copy(JSON.stringify($settings.get(), null, 2), "Config copied.", $configMessage),
    );
    ctx.on(jsonInput, "input", () => {
      fields.json = jsonInput.value;
    });
    applyJson.on("click", () => {
      const parsed = parseSettings(fields.json);
      if (!parsed.ok || parsed.rejected.length) {
        const text = parsed.ok ? parsed.rejected.join("; ") : parsed.error;
        $configMessage.set({ kind: "error", text });
        return;
      }
      $settings.set(parsed.settings);
      $configMessage.set({ kind: "info", text: "Config applied." });
    });
    reset.on("click", () => {
      if (!confirm("Reset every setting to its default?")) return;
      $settings.set(structuredClone(DEFAULTS));
      $configMessage.set({ kind: "info", text: "Settings reset to defaults." });
    });

    ctx.effect($busy, (busy) => {
      imageButton.disabled = busy !== null;
      textureButton.disabled = busy !== null;
      imageButton.title = busy === IMAGE_FILE ? `Rendering ${IMAGE_FILE}…` : `Export ${IMAGE_FILE}`;
      textureButton.title =
        busy === TEXTURE_FILE ? `Rendering ${TEXTURE_FILE}…` : `Export ${TEXTURE_FILE}`;
    });
    ctx.effect($usesTexture, (uses) => {
      textureButton.hidden = !uses;
    });
    ctx.effect($frontmatter, (text) => {
      fields.frontmatter = text;
      frontmatterField.refresh();
    });
    showMessage(exportMessage, "exportMessage", $exportMessage);
    showMessage(configMessage, "configMessage", $configMessage);
  });
