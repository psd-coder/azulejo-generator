import { assets } from "./assets";
import { layout } from "./engine/geometry";
import { exportFiles, frontmatter, IMAGE_FILE, TEXTURE_FILE, usesTexture } from "./engine/output";
import { render } from "./engine/render";
import { DEFAULTS, type Settings } from "./engine/settings";
import { renderTexture } from "./engine/texture";

declare global {
  interface Window {
    azulejo: {
      DEFAULTS: Settings;
      render: typeof render;
      renderTexture: typeof renderTexture;
      frontmatter: typeof frontmatter;
      assets: typeof assets;
    };
  }
}

window.azulejo = { DEFAULTS, render, renderTexture, frontmatter, assets };

const JPEG_QUALITY = 0.92;

const params = new URLSearchParams(location.search);
const numberParam = (name: string, fallback: number, min: number, max: number) => {
  const value = Number(params.get(name) ?? fallback);
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
};

const settings: Settings = structuredClone(DEFAULTS);
settings.grid.cols = Math.round(numberParam("cols", settings.grid.cols, 2, 8));
settings.grid.rows = Math.round(numberParam("rows", settings.grid.rows, 1, 5));
const scale = numberParam("scale", 0.5, 0.1, 2);

const element = <TElement extends HTMLElement>(id: string, type: new () => TElement) => {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`preview.html lacks #${id}`);
  return found;
};
const status = element("status", HTMLElement);
const stage = element("stage", HTMLElement);
const exportImage = element("export-image", HTMLButtonElement);
const exportTexture = element("export-texture", HTMLButtonElement);
const output = element("frontmatter", HTMLElement);

document.body.style.background = settings.hero.pageColor;
exportTexture.hidden = !usesTexture(settings);
output.textContent = `${frontmatter(settings)}\n\n# Files: ${exportFiles(settings).join(", ")}`;

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function download(canvas: HTMLCanvasElement, name: string): Promise<void> {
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
  status.textContent = `Exported ${name}: ${canvas.width}×${canvas.height}, ${size} MB`;
}

function exporter(button: HTMLButtonElement, name: string, make: () => Promise<HTMLCanvasElement>) {
  button.addEventListener("click", async () => {
    button.disabled = true;
    status.textContent = `Rendering ${name}…`;
    try {
      await download(await make(), name);
    } catch (error) {
      status.textContent = `Export failed: ${message(error)}`;
    } finally {
      button.disabled = false;
    }
  });
}

exporter(exportImage, IMAGE_FILE, () => render(settings, 1, assets));
exporter(exportTexture, TEXTURE_FILE, () => renderTexture(settings, 1));

const started = performance.now();
render(settings, scale, assets).then(
  (canvas) => {
    const ms = Math.round(performance.now() - started);
    const lay = layout(settings, scale);
    const stretch = lay.sideStretch
      ? `, side borders drawn at ${Math.round(100 / lay.sideStretch)}% of their length`
      : "";
    status.textContent = `${canvas.width}×${canvas.height}, cell ${lay.cell} px, rendered in ${ms} ms${stretch}`;
    canvas.id = "hero";
    stage.replaceChildren(canvas);
  },
  (error: unknown) => {
    status.textContent = `Render failed: ${message(error)}`;
    throw error;
  },
);
