import { atom, computed, onSet } from "nanostores";
import { define } from "nanotags";
import { heroOffsets, layout, OUT_W, type Layout } from "../engine/geometry";
import { usesTexture } from "../engine/output";
import type { Assets } from "../assets";
import type { HeroSettings, Settings } from "../engine/settings";
import { PAGE_COLUMN } from "../engine/texture";
import { renderHero, renderTextureImage } from "../render-page";
import { gridSize } from "./settings-io";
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

// The sharp render, or the final resolution, replaces the Fast one this long after the last
// change.
const SHARP_DELAY_MS = 1000;

type Report = { details: string[]; warnings: string[] };

// A finished render with the settings, scale and layout it was made from. The settings may
// have moved on while it rendered. `texture` is the URL of the texture image, or null when the
// page shows the page colour only. `quality` is the pass that made it: a Fast render comes
// first, and in final resolution the sharp pass renders the export size.
type Shown = {
  image: OffscreenCanvas;
  texture: string | null;
  settings: Settings;
  scale: number;
  layout: Layout;
  quality: Quality;
  final: boolean;
};

type Size = { width: number; height: number };

// Where the stage shows the image: its size and offset in CSS pixels, and CSS pixels per image
// pixel.
type View = {
  shown: Shown;
  width: number;
  height: number;
  left: number;
  top: number;
  ratio: number;
};

// `follows` is true while a sharp render is still to replace the shown Fast one.
type PreviewState =
  | { status: "rendering" }
  | { status: "done"; shown: Shown; ms: number; report: Report; follows: boolean }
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

// Final resolution renders the export and shows it at one image pixel per device pixel.
const $final = atom(false);

// The space the fitted preview keeps free around the image, in CSS pixels.
const FIT_MARGIN = 24;

// The width of the image on the author page in CSS pixels, at the column width of a wide screen.
const pageWidth = (lay: Layout) => (PAGE_COLUMN * lay.width) / lay.column;

// The scale of the sharp pass: the export size in final resolution, else the smallest render
// that keeps the preview sharp at its page width on this screen.
const sharpScale = (settings: Settings, final: boolean) =>
  final ? 1 : Math.min(1, (pageWidth(layout(settings, 1)) * devicePixelRatio) / OUT_W);

const scaleFor = (settings: Settings, quality: Quality, final: boolean) =>
  quality === "fast"
    ? Math.min(FAST_SCALE, sharpScale(settings, final))
    : sharpScale(settings, final);

// One texture for each pass, so the sharp pass does not render the Fast texture again after
// each change.
const textureCache = new Map<string, { key: string; url: Promise<string> }>();

// The texture changes only with the values listed in the key, so a drag of any other slider
// reuses the last texture.
function textureFor(settings: Settings, scale: number, slot: string): Promise<string> {
  const { grid, texture, glaze, grime, surface, depth, palette } = settings;
  const { cell, column } = layout(settings, scale);
  const key = JSON.stringify([
    scale,
    cell,
    column,
    grid.seed,
    texture,
    glaze,
    grime,
    surface,
    depth,
    palette,
  ]);
  const cached = textureCache.get(slot);
  if (cached?.key === key) return cached.url;
  const url = renderTextureImage(settings, scale)
    .then((canvas) => canvas.convertToBlob())
    .then((blob) => URL.createObjectURL(blob));
  if (cached)
    void cached.url.then(
      (old) => URL.revokeObjectURL(old),
      () => undefined,
    );
  url.catch(() => {
    if (textureCache.get(slot)?.key === key) textureCache.delete(slot);
  });
  textureCache.set(slot, { key, url });
  return url;
}

// Rounds a CSS length down to whole device pixels.
const devicePixels = (length: number) => Math.floor(length * devicePixelRatio) / devicePixelRatio;

// The fitted preview is as large as the stage allows and never larger than on the page. Final
// resolution gives each pixel of the export one device pixel. The image is centred in the stage
// while it is smaller, and its corner sits on a device pixel, so the final resolution stays
// sharp.
function viewOf(shown: Shown, stage: Size): View {
  const { image, scale, layout: lay, final } = shown;
  const aspect = image.width / image.height;
  const fit = Math.min(
    pageWidth(lay),
    stage.width - 2 * FIT_MARGIN,
    (stage.height - 2 * FIT_MARGIN) * aspect,
  );
  const width = final ? image.width / scale / devicePixelRatio : Math.max(1, devicePixels(fit));
  const height = width / aspect;
  return {
    shown,
    width,
    height,
    left: Math.max(0, devicePixels((stage.width - width) / 2)),
    top: Math.max(0, devicePixels((stage.height - height) / 2)),
    ratio: width / image.width,
  };
}

// The name, role, avatar and links above the image on the author page, in CSS pixels on a
// wide screen. The image moves up under them by the top offset.
const PAGE_HEADER = 400;

// The site repeats the texture `texture.size` CSS pixels wide on a wide screen, centred on the
// image and starting at the top of the hero, which lies above the image by the page header
// minus the top offset.
function backgroundOf({ shown, width, left, top, ratio }: View) {
  const { texture, settings, layout: lay } = shown;
  if (!texture) return { image: "none", size: "auto", position: "0 0" };
  const tile = ((settings.texture.size * lay.column) / PAGE_COLUMN) * ratio;
  const heroTop =
    ((lay.column * settings.hero.top) / 100 - (lay.column * PAGE_HEADER) / PAGE_COLUMN) * ratio;
  return {
    image: `url("${texture}")`,
    size: `${tile}px`,
    position: `${left + width / 2 - tile / 2}px ${top + heroTop}px`,
  };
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
  settings.tiles.slice(0, gridSize(settings)).forEach((tile, i) => {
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

// The canvas has the pixels of the sharp pass, and a Fast render is drawn scaled up to them,
// so the guides stay sharp over it.
function compose(target: HTMLCanvasElement, shown: Shown, guides: boolean) {
  const { image, settings, scale, layout: lay, final } = shown;
  const zoom = sharpScale(settings, final) / scale;
  target.width = Math.round(image.width * zoom);
  target.height = Math.round(image.height * zoom);
  const ctx = target.getContext("2d");
  if (!ctx) throw new Error("the browser gave no 2D canvas context");
  ctx.imageSmoothingQuality = "high";
  ctx.scale(target.width / image.width, target.height / image.height);
  ctx.drawImage(image, 0, 0);
  if (guides) drawGuides(ctx, lay, settings.hero);
}

const AzPreview = define("az-preview")
  .withRefs((r) => ({
    stage: r.one("div"),
    sheet: r.one("div"),
    canvas: r.one("canvas"),
    guides: r.one("input"),
    final: r.one("input"),
    qualityField: r.one("select"),
    status: r.one("p"),
  }))
  .setup((ctx) => {
    const { stage, sheet, canvas, guides, final, qualityField, status } = ctx.refs;
    const $state = atom<PreviewState>({ status: "rendering" });
    const $shown = atom<Shown | null>(null);
    const $stageSize = atom<Size>({ width: 0, height: 0 });
    const $view = computed([$shown, $stageSize], (shown, size) => shown && viewOf(shown, size));
    // A drag that pans the final resolution: where the pointer and the scroll started.
    const $drag = atom<{ x: number; y: number; left: number; top: number } | null>(null);

    async function renderShown(
      settings: Settings,
      assets: Assets,
      quality: Quality,
      showFinal: boolean,
    ): Promise<Shown> {
      const scale = scaleFor(settings, quality, showFinal);
      const slot = showFinal && quality === "sharp" ? "final" : quality;
      const [image, texture] = await Promise.all([
        renderHero(settings, scale, assets, quality),
        usesTexture(settings) ? textureFor(settings, scale, slot) : null,
      ]);
      const lay = layout(settings, scale);
      return { image, texture, settings, scale, layout: lay, quality, final: showFinal };
    }

    const observer = new ResizeObserver(() => {
      $stageSize.set({ width: stage.clientWidth, height: stage.clientHeight });
    });
    observer.observe(stage);
    ctx.onCleanup(() => observer.disconnect());

    ctx.on(stage, "pointerdown", (event) => {
      if (!$view.get()?.shown.final || event.button !== 0) return;
      stage.setPointerCapture(event.pointerId);
      $drag.set({
        x: event.clientX,
        y: event.clientY,
        left: stage.scrollLeft,
        top: stage.scrollTop,
      });
    });
    ctx.on(stage, "pointermove", (event) => {
      const drag = $drag.get();
      if (!drag) return;
      stage.scrollLeft = drag.left - (event.clientX - drag.x);
      stage.scrollTop = drag.top - (event.clientY - drag.y);
    });
    ctx.on(stage, "pointerup", () => $drag.set(null));
    ctx.on(stage, "pointercancel", () => $drag.set(null));

    // Each change renders a Fast preview first. In Sharp mode and in final resolution a sharp
    // render follows once the settings stay the same for SHARP_DELAY_MS. Only the newest render
    // may draw, so a render that started before the last change drops its result.
    ctx.effect([$settings, $assets, $quality, $final], (settings, assets, mode, showFinal) => {
      $state.set({ status: "rendering" });
      const changed = performance.now();
      let current = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      function pass(quality: Quality) {
        const started = performance.now();
        const follows = quality === "fast" && (mode === "sharp" || showFinal);
        renderShown(settings, assets, quality, showFinal).then(
          (shown) => {
            if (!current) return;
            const ms = Math.round(performance.now() - started);
            const report = reportFor(settings, assets, shown.layout);
            $shown.set(shown);
            $state.set({ status: "done", shown, ms, report, follows });
            if (!follows) return;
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
    ctx.bind($final, final);
    ctx.bind($quality, qualityField);

    // Final resolution always ends with a render of the export size, so the quality has no
    // effect there.
    ctx.effect($final, (showFinal) => {
      qualityField.disabled = showFinal;
    });

    ctx.effect($settings, (settings) => {
      stage.style.backgroundColor = settings.hero.pageColor;
    });

    ctx.effect($drag, (drag) => {
      stage.toggleAttribute("data-dragging", drag !== null);
    });

    ctx.effect([$shown, $guides], (shown, showGuides) => {
      if (!shown) return;
      compose(canvas, shown, showGuides);
      canvas.hidden = false;
    });

    // Entering a mode centres the stage on the image, which also undoes the panning of the
    // final resolution.
    ctx.effect($view, (view) => {
      if (!view) return;
      const mode = view.shown.final ? "final" : "fit";
      const entering = stage.dataset["mode"] !== mode;
      stage.dataset["mode"] = mode;
      canvas.style.width = `${view.width}px`;
      canvas.style.height = `${view.height}px`;
      canvas.style.marginLeft = `${view.left}px`;
      canvas.style.marginTop = `${view.top}px`;
      const background = backgroundOf(view);
      sheet.style.backgroundColor = view.shown.settings.hero.pageColor;
      sheet.style.backgroundImage = background.image;
      sheet.style.backgroundSize = background.size;
      sheet.style.backgroundPosition = background.position;
      if (entering) {
        stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2;
        stage.scrollTop = (stage.scrollHeight - stage.clientHeight) / 2;
      }
    });

    ctx.effect($state, (state) => {
      switch (state.status) {
        case "rendering":
          status.textContent = "Rendering…";
          status.dataset["state"] = "busy";
          return;
        case "done": {
          const { shown, ms, report, follows } = state;
          const { width, height } = shown.image;
          const kind =
            shown.final && shown.quality === "sharp"
              ? "Final resolution"
              : `${QUALITY_NAMES[shown.quality]} preview`;
          const details = [`${kind} ${width}×${height}, rendered in ${ms} ms`];
          if (follows) {
            details.push(shown.final ? "the final resolution follows" : "the sharp render follows");
          }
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
