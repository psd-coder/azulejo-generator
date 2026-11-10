import { assets } from "./assets";
import { layout } from "./engine/geometry";
import { render } from "./engine/render";
import { DEFAULTS, type Settings } from "./engine/settings";

declare global {
  interface Window {
    azulejo: { DEFAULTS: Settings; render: typeof render; assets: typeof assets };
  }
}

window.azulejo = { DEFAULTS, render, assets };

const params = new URLSearchParams(location.search);
const numberParam = (name: string, fallback: number, min: number, max: number) => {
  const value = Number(params.get(name) ?? fallback);
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
};

const settings: Settings = structuredClone(DEFAULTS);
settings.grid.cols = Math.round(numberParam("cols", settings.grid.cols, 2, 8));
settings.grid.rows = Math.round(numberParam("rows", settings.grid.rows, 1, 5));
const scale = numberParam("scale", 0.5, 0.1, 2);

const status = document.getElementById("status");
const stage = document.getElementById("stage");
if (!status || !stage) throw new Error("preview.html lacks #status or #stage");
document.body.style.background = settings.hero.pageColor;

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
    status.textContent = `Render failed: ${error instanceof Error ? error.message : String(error)}`;
    throw error;
  },
);
