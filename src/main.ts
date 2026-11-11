// The schema check comes first, so a mismatch stops the page before the editor builds.
import "./editor/schema-check";
import { assets, type Assets } from "./assets";
import { $settings } from "./editor/state";
import { frontmatter } from "./engine/output";
import { DEFAULTS, type Settings } from "./engine/settings";
import { renderPreview, renderTexture } from "./worker/client";
// Side-effect imports register the custom elements of index.html.
import "./editor/exports";
import "./editor/preview";
import "./editor/settings-pane";

declare global {
  interface Window {
    azulejo: {
      DEFAULTS: Settings;
      render: (settings: Settings, scale: number, assets: Assets) => Promise<HTMLCanvasElement>;
      renderTexture: (settings: Settings, scale: number) => Promise<HTMLCanvasElement>;
      frontmatter: typeof frontmatter;
      assets: typeof assets;
    };
    azulejoApp: { settings: () => Settings };
  }
}

function canvasOf(image: ImageBitmap): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("the browser gave no 2D canvas context");
  ctx.drawImage(image, 0, 0);
  image.close();
  return canvas;
}

const NEVER = new AbortController().signal;

// The probe renders through the worker, as the page does, and reads the pixels from a canvas.
// The texture comes as a PNG, so its pixels stay exact.
window.azulejo = {
  DEFAULTS,
  render: async (settings, scale, assets) => {
    const params = { settings, assets, scale, generation: 0, texture: false };
    return canvasOf((await renderPreview({ ...params, slot: "probe" }, NEVER)).image);
  },
  renderTexture: async (settings, scale) => {
    const { blob } = await renderTexture(settings, scale, "image/png");
    return canvasOf(await createImageBitmap(blob));
  },
  frontmatter,
  assets,
};
window.azulejoApp = { settings: () => structuredClone($settings.get()) };
