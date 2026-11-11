import { atom, computed } from "nanostores";
import { define } from "nanotags";
import { frontmatter, IMAGE_FILE, TEXTURE_FILE, usesTexture } from "../engine/output";
import { render } from "../engine/render";
import { renderTexture } from "../engine/texture";
import { $assets, $settings } from "./state";

declare global {
  interface HTMLElementTagNameMap {
    "az-exports": InstanceType<typeof AzExports>;
  }
}

const JPEG_QUALITY = 0.92;

type ExportName = typeof IMAGE_FILE | typeof TEXTURE_FILE;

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

const AzExports = define("az-exports")
  .withRefs((r) => ({
    image: r.one("button"),
    texture: r.one("button"),
    message: r.one("p"),
    frontmatter: r.one("pre"),
    copy: r.one("button"),
  }))
  .setup((ctx) => {
    const { image, texture, message, frontmatter: block, copy } = ctx.refs;
    const $busy = atom<ExportName | null>(null);
    const $message = atom("");
    const $frontmatter = computed($settings, frontmatter);
    const $usesTexture = computed($settings, usesTexture);

    async function exportFile(name: ExportName) {
      $busy.set(name);
      $message.set(`Rendering ${name}…`);
      try {
        await painted();
        const settings = $settings.get();
        const canvas =
          name === IMAGE_FILE
            ? await render(settings, 1, $assets.get())
            : await renderTexture(settings, 1);
        $message.set(await download(canvas, name));
      } catch (error) {
        $message.set(`Export of ${name} failed: ${errorText(error)}`);
      } finally {
        $busy.set(null);
      }
    }

    ctx.on(image, "click", () => void exportFile(IMAGE_FILE));
    ctx.on(texture, "click", () => void exportFile(TEXTURE_FILE));
    ctx.on(copy, "click", () => {
      navigator.clipboard.writeText($frontmatter.get()).then(
        () => $message.set("Frontmatter copied."),
        (error: unknown) => $message.set(`Copy failed: ${errorText(error)}`),
      );
    });

    ctx.effect($busy, (busy) => {
      image.disabled = busy !== null;
      texture.disabled = busy !== null;
      image.textContent = busy === IMAGE_FILE ? "Exporting…" : `Export ${IMAGE_FILE}`;
      texture.textContent = busy === TEXTURE_FILE ? "Exporting…" : `Export ${TEXTURE_FILE}`;
    });
    ctx.effect($usesTexture, (uses) => {
      texture.hidden = !uses;
    });
    ctx.effect($frontmatter, (text) => {
      block.textContent = text;
    });
    ctx.effect($message, (text) => {
      message.textContent = text;
    });
  });
