import { atom, onSet } from "nanostores";
import { define } from "nanotags";
import { context2d } from "../engine/canvas";
import { heroOffsets, layout, OUT_W, type Layout } from "../engine/geometry";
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

const QUALITIES = ["fast", "sharp"] as const;
type Quality = (typeof QUALITIES)[number];
const isQuality = (value: string): value is Quality => QUALITIES.some((q) => q === value);
const QUALITY_NAMES: Record<Quality, string> = { fast: "Fast", sharp: "Sharp" };

// A Fast preview of the default 6x1 hero renders in about a second at this scale.
const FAST_SCALE = 0.3;

// In Sharp mode the sharp render replaces the Fast one this long after the last change.
const SHARP_DELAY_MS = 1000;

type Report = { details: string[]; warnings: string[] };

// A finished render with the settings, scale and layout it was made from. The settings may
// have moved on while it rendered.
type Shown = {
  image: HTMLCanvasElement;
  texture: HTMLCanvasElement | null;
  settings: Settings;
  scale: number;
  quality: Quality;
  layout: Layout;
};

type PreviewState =
  | { status: "rendering" }
  | { status: "done"; shown: Shown; ms: number; report: Report }
  | { status: "failed"; message: string };

// A preview option that each viewer keeps in their own browser.
function stored<TValue extends string | boolean>(
  key: string,
  parse: (saved: string) => TValue | null,
  fallback: NoInfer<TValue>,
) {
  let value = fallback;
  try {
    const saved = localStorage.getItem(key);
    if (saved !== null) value = parse(saved) ?? fallback;
  } catch (error) {
    console.warn("A preview option cannot be read", error);
  }
  const $option = atom(value);
  onSet($option, ({ newValue }) => {
    try {
      localStorage.setItem(key, String(newValue));
    } catch (error) {
      console.warn("A preview option cannot be saved", error);
    }
  });
  return $option;
}

const $guides = stored("azulejo-preview-guides", (saved) => saved === "true", true);
const $quality = stored(
  "azulejo-preview-quality",
  (saved) => (isQuality(saved) ? saved : null),
  "fast",
);

// The width of the image on the author page in CSS pixels, at the column width of a wide screen.
const pageWidth = (settings: Settings) =>
  PAGE_COLUMN * (1 + (2 * heroOffsets(settings).side) / 100);

// The smallest render that keeps the preview sharp at its page width on this screen.
const sharpScale = (settings: Settings) =>
  Math.min(1, (pageWidth(settings) * devicePixelRatio) / OUT_W);

const scaleFor = (settings: Settings, quality: Quality) =>
  quality === "fast" ? Math.min(FAST_SCALE, sharpScale(settings)) : sharpScale(settings);

const textureCache = new Map<number, { key: string; canvas: Promise<HTMLCanvasElement> }>();

// The texture changes only with the settings listed in the key, so a drag of any other
// slider reuses the last texture. Each scale keeps its own texture, so Sharp mode does not
// render both textures again after each change.
function textureFor(settings: Settings, scale: number): Promise<HTMLCanvasElement> {
  const { grid, hero, texture, glaze, grime, surface, depth, palette } = settings;
  const key = JSON.stringify([
    scale,
    grid,
    hero.band,
    hero.frameOut,
    texture,
    glaze,
    grime,
    surface,
    depth,
    palette,
  ]);
  const cached = textureCache.get(scale);
  if (cached?.key === key) return cached.canvas;
  const canvas = renderTexture(settings, scale);
  canvas.catch(() => {
    if (textureCache.get(scale)?.key === key) textureCache.delete(scale);
  });
  textureCache.set(scale, { key, canvas });
  return canvas;
}

function reportFor(settings: Settings, assets: Assets, lay: Layout): Report {
  const report: Report = {
    details: [],
    warnings: savedSettingsProblem ? [savedSettingsProblem] : [],
  };
  const { side, gap, below } = heroOffsets(settings);
  const percent = (value: number) => `${value.toFixed(2)}%`;
  report.details.push(
    `side ${percent(side)}, gap above frame ${percent(gap)}, below frame ${percent(below)} of the column`,
  );
  if (gap < 0) {
    report.warnings.push(
      `The header covers the top of the frame by ${percent(-gap)} of the column: lower the top offset or widen the wall`,
    );
  }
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

// The canvas has the device pixels of the sharp preview, and the render is drawn scaled
// up to them, so the guides stay sharp over a Fast render. The texture goes first at the
// size it has on the page, as the site draws it below the image.
function compose(target: HTMLCanvasElement, shown: Shown, guides: boolean) {
  const { image, texture, settings, scale, layout: lay } = shown;
  const zoom = sharpScale(settings) / scale;
  target.width = Math.round(image.width * zoom);
  target.height = Math.round(image.height * zoom);
  target.style.width = `${pageWidth(settings)}px`;
  const ctx = context2d(target);
  ctx.imageSmoothingQuality = "high";
  ctx.scale(target.width / image.width, target.height / image.height);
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
    qualityField: r.one("select"),
    status: r.one("p"),
    stage: r.one("div"),
    canvas: r.one("canvas"),
  }))
  .setup((ctx) => {
    const { guides, qualityField, status, stage, canvas } = ctx.refs;
    const $state = atom<PreviewState>({ status: "rendering" });

    async function renderShown(
      settings: Settings,
      assets: Assets,
      quality: Quality,
    ): Promise<Shown> {
      const scale = scaleFor(settings, quality);
      const [image, texture] = await Promise.all([
        render(settings, scale, assets),
        usesTexture(settings) ? textureFor(settings, scale) : null,
      ]);
      return { image, texture, settings, scale, quality, layout: layout(settings, scale) };
    }

    // Each change renders a Fast preview first. In Sharp mode a sharp render follows once the
    // settings stay the same for SHARP_DELAY_MS. Only the newest render may draw, so a render
    // that started before the last change drops its result.
    ctx.effect([$settings, $assets, $quality], (settings, assets, mode) => {
      $state.set({ status: "rendering" });
      const changed = performance.now();
      let current = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      function pass(quality: Quality) {
        const started = performance.now();
        renderShown(settings, assets, quality).then(
          (shown) => {
            if (!current) return;
            const ms = Math.round(performance.now() - started);
            const report = reportFor(settings, assets, shown.layout);
            $state.set({ status: "done", shown, ms, report });
            if (quality === "sharp" || mode === "fast") return;
            const wait = Math.max(0, changed + SHARP_DELAY_MS - performance.now());
            timer = setTimeout(() => pass("sharp"), wait);
          },
          (error: unknown) => {
            if (!current) return;
            const message = error instanceof Error ? error.message : String(error);
            $state.set({ status: "failed", message });
          },
        );
      }
      timer = setTimeout(() => pass("fast"), RENDER_DELAY_MS);
      return () => {
        current = false;
        clearTimeout(timer);
      };
    });

    ctx.bind($guides, guides);
    ctx.bind($quality, qualityField);

    ctx.effect($settings, (settings) => {
      stage.style.background = settings.hero.pageColor;
    });

    ctx.effect([$state, $guides], (state, showGuides) => {
      if (state.status !== "done") return;
      compose(canvas, state.shown, showGuides);
      canvas.hidden = false;
    });

    ctx.effect([$state, $quality], (state, mode) => {
      switch (state.status) {
        case "rendering":
          status.textContent = "Rendering…";
          status.dataset["state"] = "busy";
          return;
        case "done": {
          const { shown, ms, report } = state;
          const { width, height } = shown.image;
          const details = [
            `${QUALITY_NAMES[shown.quality]} preview ${width}×${height}, rendered in ${ms} ms`,
          ];
          if (shown.quality !== mode) details.push("the sharp render follows");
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
