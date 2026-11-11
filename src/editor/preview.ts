import { atom, onSet } from "nanostores";
import { define } from "nanotags";
import { context2d } from "../engine/canvas";
import { layout, OUT_W, type Layout } from "../engine/geometry";
import { usesTexture } from "../engine/output";
import { render, type Assets } from "../engine/render";
import type { HeroSettings, Settings } from "../engine/settings";
import { PAGE_COLUMN, renderTexture } from "../engine/texture";
import { $assets, $settings, savedSettingsProblem } from "./state";

declare global {
  interface HTMLElementTagNameMap {
    "az-preview": InstanceType<typeof AzPreview>;
  }
}

const RENDER_DELAY_MS = 300;
const GUIDE_COLOR = "#d6336c";

type Report = { details: string[]; warnings: string[] };

// A finished render with the settings and layout it was made from. The settings may have
// moved on while it rendered.
type Shown = {
  image: HTMLCanvasElement;
  texture: HTMLCanvasElement | null;
  settings: Settings;
  layout: Layout;
};

type PreviewState =
  | { status: "rendering" }
  | { status: "done"; shown: Shown; ms: number; report: Report }
  | { status: "failed"; message: string };

// A preview option that each viewer keeps in their own browser.
function storedFlag(key: string, fallback: boolean) {
  let value = fallback;
  try {
    const saved = localStorage.getItem(key);
    if (saved !== null) value = saved === "true";
  } catch (error) {
    console.warn("A preview option cannot be read", error);
  }
  const $flag = atom(value);
  onSet($flag, ({ newValue }) => {
    try {
      localStorage.setItem(key, String(newValue));
    } catch (error) {
      console.warn("A preview option cannot be saved", error);
    }
  });
  return $flag;
}

const $guides = storedFlag("azulejo-preview-guides", true);

// The width of the image on the author page in CSS pixels, at the column width of a wide screen.
const pageWidth = ({ hero }: Settings) => PAGE_COLUMN * (1 + (2 * hero.side) / 100);

// The smallest render that keeps the preview sharp at its page width on this screen.
const previewScale = (settings: Settings) =>
  Math.min(1, (pageWidth(settings) * devicePixelRatio) / OUT_W);

let textureCache: { key: string; canvas: Promise<HTMLCanvasElement> } | null = null;

// The texture changes only with the settings listed in the key, so a drag of any other
// slider reuses the last texture.
function textureFor(settings: Settings, scale: number): Promise<HTMLCanvasElement> {
  const { grid, hero, texture, glaze, grime, surface, depth, palette } = settings;
  const key = JSON.stringify([
    scale,
    grid,
    hero.side,
    hero.frameOut,
    texture,
    glaze,
    grime,
    surface,
    depth,
    palette,
  ]);
  if (textureCache?.key !== key) {
    const canvas = renderTexture(settings, scale);
    canvas.catch(() => {
      if (textureCache?.key === key) textureCache = null;
    });
    textureCache = { key, canvas };
  }
  return textureCache.canvas;
}

function reportFor(settings: Settings, assets: Assets, lay: Layout): Report {
  const report: Report = {
    details: [],
    warnings: savedSettingsProblem ? [savedSettingsProblem] : [],
  };
  if (!lay.sideStretch) report.details.push("side borders folded at the source scale");
  else report.details.push(`side borders stretched to ${Math.round(100 / lay.sideStretch)}%`);
  settings.tiles.forEach((tile, i) => {
    if (tile.logo && assets.logos[tile.logo] === undefined) {
      report.warnings.push(
        `Tile ${i + 1} is blank: its uploaded logo only lasted until the reload`,
      );
    }
  });
  return report;
}

// Marks the text column, the lower edge of the name, avatar and links of the site page, and
// the line where the site cuts the image off when the bottom offset is set.
function drawGuides(ctx: CanvasRenderingContext2D, lay: Layout, hero: HeroSettings) {
  const s = lay.width / OUT_W;
  const left = (lay.width - lay.column) / 2;
  const right = left + lay.column;
  const textBottom = (lay.column * hero.top) / 100;
  const heroBottom = lay.height - (lay.column * hero.bottom) / 100;
  ctx.save();
  ctx.lineWidth = 4 * s;
  ctx.strokeStyle = GUIDE_COLOR;
  ctx.fillStyle = GUIDE_COLOR;
  ctx.setLineDash([20 * s, 16 * s]);
  ctx.beginPath();
  for (const x of [left, right]) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, lay.height);
  }
  ctx.moveTo(left, textBottom);
  ctx.lineTo(right, textBottom);
  if (hero.bottom > 0) {
    ctx.moveTo(0, heroBottom);
    ctx.lineTo(lay.width, heroBottom);
  }
  ctx.stroke();
  ctx.font = `${28 * s}px system-ui, sans-serif`;
  ctx.textBaseline = "top";
  ctx.fillText("Text column", left + 16 * s, 16 * s);
  ctx.textBaseline = "bottom";
  ctx.fillText("Name, avatar and links end here", left + 16 * s, textBottom - 10 * s);
  if (hero.bottom > 0)
    ctx.fillText("The site cuts the image here", left + 16 * s, heroBottom - 10 * s);
  ctx.restore();
}

// The texture goes first at the size it has on the page, as the site draws it below the
// image.
function compose(target: HTMLCanvasElement, shown: Shown, guides: boolean) {
  const { image, texture, settings, layout: lay } = shown;
  target.width = image.width;
  target.height = image.height;
  target.style.width = `${pageWidth(settings)}px`;
  const ctx = context2d(target);
  if (texture) {
    const pattern = ctx.createPattern(texture, "repeat");
    if (!pattern) throw new Error("the browser gave no pattern for the texture");
    const side = (settings.texture.size * lay.column) / PAGE_COLUMN;
    pattern.setTransform(new DOMMatrix().scale(side / texture.width));
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, target.width, target.height);
  }
  ctx.drawImage(image, 0, 0);
  if (guides) drawGuides(ctx, lay, settings.hero);
}

const AzPreview = define("az-preview")
  .withRefs((r) => ({
    guides: r.one("input"),
    status: r.one("p"),
    stage: r.one("div"),
    canvas: r.one("canvas"),
  }))
  .setup((ctx) => {
    const { guides, status, stage, canvas } = ctx.refs;
    const $state = atom<PreviewState>({ status: "rendering" });

    async function renderShown(settings: Settings, assets: Assets, scale: number) {
      const [image, texture] = await Promise.all([
        render(settings, scale, assets),
        usesTexture(settings) ? textureFor(settings, scale) : null,
      ]);
      return { image, texture, settings, layout: layout(settings, scale) };
    }

    // Only the newest render may draw, so a render that started before the last change
    // drops its result.
    ctx.effect([$settings, $assets], (settings, assets) => {
      $state.set({ status: "rendering" });
      const scale = previewScale(settings);
      let current = true;
      const timer = setTimeout(() => {
        const started = performance.now();
        renderShown(settings, assets, scale).then(
          (shown) => {
            if (!current) return;
            const ms = Math.round(performance.now() - started);
            const report = reportFor(settings, assets, shown.layout);
            $state.set({ status: "done", shown, ms, report });
          },
          (error: unknown) => {
            if (!current) return;
            const message = error instanceof Error ? error.message : String(error);
            $state.set({ status: "failed", message });
          },
        );
      }, RENDER_DELAY_MS);
      return () => {
        current = false;
        clearTimeout(timer);
      };
    });

    ctx.bind($guides, guides);

    ctx.effect($settings, (settings) => {
      stage.style.background = settings.hero.pageColor;
    });

    ctx.effect([$state, $guides], (state, showGuides) => {
      if (state.status !== "done") return;
      compose(canvas, state.shown, showGuides);
      canvas.hidden = false;
    });

    ctx.effect($state, (state) => {
      switch (state.status) {
        case "rendering":
          status.textContent = "Rendering…";
          status.dataset["state"] = "busy";
          return;
        case "done": {
          const { shown, ms, report } = state;
          const { width, height } = shown.image;
          const details = [`${width}×${height} preview, rendered in ${ms} ms`];
          status.textContent = [[...details, ...report.details].join(", "), ...report.warnings]
            .map((line) => `${line}.`)
            .join(" ");
          status.dataset["state"] = report.warnings.length ? "warning" : "ok";
          return;
        }
        case "failed":
          status.textContent = `Render failed: ${state.message}`;
          status.dataset["state"] = "error";
          return;
        default: {
          const unreachable: never = state;
          throw new Error(`unknown preview state: ${JSON.stringify(unreachable)}`);
        }
      }
    });
  });
