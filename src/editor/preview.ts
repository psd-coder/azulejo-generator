import { atom, computed, onSet } from "nanostores";
import { define } from "nanotags";
import type { Assets } from "../assets";
import { heroOffsets, layout, OUT_W, type Layout } from "../engine/geometry";
import { usesTexture } from "../engine/output";
import type { Settings } from "../engine/settings";
import { PAGE_COLUMN } from "../engine/texture";
import { renderPreview } from "../worker/client";
import type { PreviewTexture } from "../worker/protocol";
import { gridSize } from "./settings-io";
import { $assets, $settings, $sharedLabelSize, savedSettingsProblem } from "./state";
import { isUploadId } from "./uploads";

declare global {
  interface HTMLElementTagNameMap {
    "az-preview": InstanceType<typeof AzPreview>;
  }
}

const GUIDE_COLOR = "#d6336c";

const FAST_SCALE = 0.3;

// The fast pass only runs when the sharp render is at least this many times as wide. The
// fitted view renders at about 0.35, where a fast pass would draw nearly the same image twice.
const FAST_RATIO = 2;

// The sharp scale goes up in steps of 1 / SCALE_STEPS, so a resize of the window does not
// start a new render for each pixel.
const SCALE_STEPS = 20;

// A zoom renders a sharper image once the gesture has stopped for this long.
const ZOOM_SETTLE_MS = 250;

// The deepest zoom gives one export pixel this many device pixels.
const MAX_DEVICE_ZOOM = 8;

// A zoom button or a key multiplies the zoom by this factor.
const ZOOM_STEP = 1.5;

// Each change renders a fast preview first, and a sharp render replaces it.
type Pass = "fast" | "sharp";

type Report = { details: string[]; warnings: string[] };

// A finished render with the settings, assets, scale and layout it was made from. The settings
// may have moved on while it rendered. `texture` is an object URL of the texture image, or null
// when the page shows the page colour only. `target` is the scale of the sharp pass.
type Shown = {
  image: ImageBitmap;
  texture: string | null;
  settings: Settings;
  assets: Assets;
  scale: number;
  target: number;
  layout: Layout;
  pass: Pass;
};

type Size = { width: number; height: number };

// A zoomed or panned view: CSS pixels per export pixel, and the point of the export, in export
// pixels, that lies at the centre of the stage. The fitted view has no camera.
type Camera = { zoom: number; x: number; y: number };

// Where the stage shows the image: its size and offset in CSS pixels, CSS pixels per image
// pixel, and the camera that gives this view.
type View = {
  shown: Shown;
  width: number;
  height: number;
  left: number;
  top: number;
  ratio: number;
  camera: Camera;
};

// `follows` is true while a sharp render is still to replace the shown fast one.
type PreviewState =
  | { status: "rendering" }
  | { status: "done"; shown: Shown; ms: number; report: Report; follows: boolean }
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

const $guides = storedFlag("azulejo-preview-guides", true);

// The space the fitted preview keeps free around the image, in CSS pixels.
const FIT_MARGIN = 24;

// The width of the image on the author page in CSS pixels, at the column width of a wide screen.
const pageWidth = (lay: Layout) => (PAGE_COLUMN * lay.width) / lay.column;

// Rounds a CSS length down to whole device pixels.
const devicePixels = (length: number) => Math.floor(length * devicePixelRatio) / devicePixelRatio;

// The fitted preview is as large as the stage allows and never larger than on the page.
function fitWidth(lay: Layout, stage: Size): number {
  const aspect = lay.width / lay.height;
  return Math.min(
    pageWidth(lay),
    stage.width - 2 * FIT_MARGIN,
    (stage.height - 2 * FIT_MARGIN) * aspect,
  );
}

// The size of the export in export pixels. The layout of any scale gives the same aspect.
const exportSize = (lay: Layout): Size => ({
  width: OUT_W,
  height: (OUT_W * lay.height) / lay.width,
});

// The zoom at which one export pixel takes one device pixel.
const actualZoom = () => 1 / devicePixelRatio;

const fitCamera = (lay: Layout, stage: Size): Camera => {
  const size = exportSize(lay);
  const zoom = Math.max(1, devicePixels(fitWidth(lay, stage))) / size.width;
  return { zoom, x: size.width / 2, y: size.height / 2 };
};

// The zoom goes out to half of the fitted view and in to MAX_DEVICE_ZOOM device pixels for
// each export pixel. The point at the centre of the stage stays on the image.
function clampCamera(camera: Camera, lay: Layout, stage: Size): Camera {
  const size = exportSize(lay);
  const least = Math.min(fitCamera(lay, stage).zoom / 2, actualZoom());
  const zoom = Math.min(MAX_DEVICE_ZOOM * actualZoom(), Math.max(least, camera.zoom));
  return {
    zoom,
    x: Math.min(size.width, Math.max(0, camera.x)),
    y: Math.min(size.height, Math.max(0, camera.y)),
  };
}

// The scale of the sharp pass: one image pixel for each device pixel of the view, up to the
// export size.
function scaleFor(zoom: number): number {
  const steps = Math.ceil(zoom * devicePixelRatio * SCALE_STEPS);
  return Math.min(SCALE_STEPS, Math.max(1, steps)) / SCALE_STEPS;
}

// The corner of the image sits on a device pixel, so the view at one device pixel for each
// export pixel stays sharp.
function viewOf(shown: Shown, stage: Size, camera: Camera | null): View {
  const { image, layout: lay } = shown;
  const view = camera ? clampCamera(camera, lay, stage) : fitCamera(lay, stage);
  const size = exportSize(lay);
  const width = size.width * view.zoom;
  const height = size.height * view.zoom;
  return {
    shown,
    width,
    height,
    left: devicePixels(stage.width / 2 - view.x * view.zoom),
    top: devicePixels(stage.height / 2 - view.y * view.zoom),
    ratio: width / image.width,
    camera: view,
  };
}

// The name, role, avatar and links above the image on the author page, in CSS pixels on a
// wide screen. The image moves up under them by the top offset.
const PAGE_HEADER = 400;

// The site repeats the texture `texture.size` CSS pixels wide on a wide screen, centred on the
// text column and starting at the top of the hero, which lies above the image by the page header
// minus the top offset.
function backgroundOf({ shown, width, left, top, ratio }: View) {
  const { texture, settings, layout: lay } = shown;
  if (!texture) return { image: "none", size: "auto", position: "0 0" };
  const tile = ((settings.texture.size * lay.column) / PAGE_COLUMN) * ratio;
  const offsetTop = heroOffsets(settings).top;
  const heroTop =
    ((lay.column * offsetTop) / 100 - (lay.column * PAGE_HEADER) / PAGE_COLUMN) * ratio;
  return {
    image: `url("${texture}")`,
    size: `${tile}px`,
    position: `${left + (lay.columnX + lay.column / 2) * ratio - tile / 2}px ${top + heroTop}px`,
  };
}

function reportFor(settings: Settings, assets: Assets, lay: Layout): Report {
  const report: Report = {
    details: [],
    warnings: savedSettingsProblem ? [savedSettingsProblem] : [],
  };
  const { left, right, gap } = heroOffsets(settings);
  const percent = (value: number) => `${value.toFixed(2)}%`;
  report.details.push(
    `left ${percent(left)}, right ${percent(right)}, gap above frame ${percent(gap)} of the column`,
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
        isUploadId(tile.logo)
          ? `Tile ${i + 1} is blank: its uploaded logo only lasted until the reload`
          : `Tile ${i + 1} is blank: the built-in logo "${tile.logo}" is gone`,
      );
    }
  });
  return report;
}

// Marks the text column, the lower edge of the name, avatar and links of the site page, and
// the line where the site cuts the image off when the bottom offset is set.
function drawGuides(ctx: CanvasRenderingContext2D, lay: Layout, settings: Settings) {
  const { hero } = settings;
  const s = lay.width / OUT_W;
  const left = lay.columnX;
  const right = left + lay.column;
  const textBottom = (lay.column * heroOffsets(settings).top) / 100;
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

// The canvas has the pixels of the sharp pass, and a fast render is drawn scaled up to them,
// so the guides stay sharp over it.
function compose(target: HTMLCanvasElement, shown: Shown, guides: boolean) {
  const { image, settings, scale, layout: lay } = shown;
  const zoom = shown.target / scale;
  target.width = Math.round(image.width * zoom);
  target.height = Math.round(image.height * zoom);
  const ctx = target.getContext("2d");
  if (!ctx) throw new Error("the browser gave no 2D canvas context");
  ctx.imageSmoothingQuality = "high";
  ctx.scale(target.width / image.width, target.height / image.height);
  ctx.drawImage(image, 0, 0);
  if (guides) drawGuides(ctx, lay, settings);
}

// The texture URL of each pass. A pass keeps its URL while its texture stays the same, so the
// background does not load again after each change.
const textureUrls = new Map<Pass, { key: string; url: string }>();

function textureUrl(pass: Pass, texture: PreviewTexture | null): string | null {
  if (!texture) return null;
  const known = textureUrls.get(pass);
  if (known?.key === texture.key) return known.url;
  if (known) URL.revokeObjectURL(known.url);
  const url = URL.createObjectURL(texture.blob);
  textureUrls.set(pass, { key: texture.key, url });
  return url;
}

// The newest render. A result of an older one never shows.
let generation = 0;

// The zoom percent counts device pixels for each export pixel.
const zoomPercent = (zoom: number) => `${Math.round(zoom * devicePixelRatio * 100)}%`;

const AzPreview = define("az-preview")
  .withRefs((r) => ({
    stage: r.one("div"),
    sheet: r.one("div"),
    canvas: r.one("canvas"),
    guides: r.one("input"),
    zoomOut: r.one("button"),
    zoom: r.one("output"),
    zoomIn: r.one("button"),
    fit: r.one("button"),
    actual: r.one("button"),
    status: r.one("p"),
  }))
  .setup((ctx) => {
    const { stage, sheet, canvas, guides, zoomOut, zoom, zoomIn, fit, actual, status } = ctx.refs;
    const $state = atom<PreviewState>({ status: "rendering" });
    const $shown = atom<Shown | null>(null);
    const $stageSize = atom<Size>({ width: stage.clientWidth, height: stage.clientHeight });
    const $camera = atom<Camera | null>(null);
    const $view = computed(
      [$shown, $stageSize, $camera],
      (shown, size, camera) => shown && viewOf(shown, size, camera),
    );
    // The scale that gives the current settings one image pixel for each device pixel.
    const $wanted = computed([$settings, $stageSize, $camera], (settings, size, camera) => {
      const lay = layout(settings, 1);
      return scaleFor((camera ? clampCamera(camera, lay, size) : fitCamera(lay, size)).zoom);
    });
    // A drag that pans the view: where the pointer started and the camera it started from.
    const $drag = atom<{ x: number; y: number; camera: Camera } | null>(null);

    // The render that runs, and the scale of its sharp pass.
    let running = { controller: new AbortController(), target: 0 };
    ctx.onCleanup(() => running.controller.abort());

    // A change of a zoomed in view renders a fast preview first and a sharp render that replaces
    // it. The fast pass is skipped when the image of these settings already shows and only the
    // scale changes.
    async function renderPasses(
      settings: Settings,
      assets: Assets,
      target: number,
      signal: AbortSignal,
    ) {
      const current = ++generation;
      const shownNow = $shown.get();
      const same = shownNow?.settings === settings && shownNow.assets === assets;
      const passes: [Pass, number][] = [["sharp", target]];
      if (target >= FAST_SCALE * FAST_RATIO && !same) passes.unshift(["fast", FAST_SCALE]);
      for (const [i, [pass, scale]] of passes.entries()) {
        const started = performance.now();
        const texture = usesTexture(settings);
        const params = { settings, assets, scale, generation: current, slot: pass, texture };
        const preview = await renderPreview(params, signal);
        const shown: Shown = {
          image: preview.image,
          texture: textureUrl(pass, preview.texture),
          settings,
          assets,
          scale,
          target,
          layout: layout(settings, scale),
          pass,
        };
        if (signal.aborted || preview.generation !== generation) {
          shown.image.close();
          return;
        }
        const ms = Math.round(performance.now() - started);
        const report = reportFor(settings, assets, shown.layout);
        $shown.set(shown);
        $sharedLabelSize.set(preview.labelSize);
        $state.set({ status: "done", shown, ms, report, follows: i < passes.length - 1 });
      }
    }

    // Aborts the render that runs and starts a new one.
    function render(settings: Settings, assets: Assets, target: number) {
      running.controller.abort();
      const controller = new AbortController();
      running = { controller, target };
      $state.set({ status: "rendering" });
      renderPasses(settings, assets, target, controller.signal).catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        $state.set({ status: "failed", message });
      });
    }

    function setCamera(camera: Camera) {
      const shown = $shown.get();
      if (shown) $camera.set(clampCamera(camera, shown.layout, $stageSize.get()));
    }

    // Zooms by `factor` and keeps the export pixel under the stage point (x, y) in place.
    function zoomAt(factor: number, x: number, y: number) {
      const view = $view.get();
      if (!view) return;
      const { camera } = view;
      const size = $stageSize.get();
      const next = clampCamera(
        { ...camera, zoom: camera.zoom * factor },
        view.shown.layout,
        size,
      ).zoom;
      const dx = x - size.width / 2;
      const dy = y - size.height / 2;
      setCamera({
        zoom: next,
        x: camera.x + dx / camera.zoom - dx / next,
        y: camera.y + dy / camera.zoom - dy / next,
      });
    }

    function zoomAtCentre(factor: number) {
      const size = $stageSize.get();
      zoomAt(factor, size.width / 2, size.height / 2);
    }

    const stagePoint = (event: MouseEvent) => {
      const box = stage.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };

    const observer = new ResizeObserver(() => {
      $stageSize.set({ width: stage.clientWidth, height: stage.clientHeight });
    });
    observer.observe(stage);
    ctx.onCleanup(() => observer.disconnect());

    ctx.on(stage, "pointerdown", (event) => {
      const view = $view.get();
      if (!view || (event.button !== 0 && event.button !== 1)) return;
      event.preventDefault();
      stage.setPointerCapture(event.pointerId);
      $drag.set({ x: event.clientX, y: event.clientY, camera: view.camera });
    });
    ctx.on(stage, "pointermove", (event) => {
      const drag = $drag.get();
      if (!drag) return;
      const { camera } = drag;
      setCamera({
        ...camera,
        x: camera.x - (event.clientX - drag.x) / camera.zoom,
        y: camera.y - (event.clientY - drag.y) / camera.zoom,
      });
    });
    ctx.on(stage, "pointerup", () => $drag.set(null));
    ctx.on(stage, "pointercancel", () => $drag.set(null));

    // A pinch on a trackpad comes as a wheel event with the Ctrl key, and the browser zooms the
    // whole page unless the event is cancelled, so the listener is not passive.
    ctx.on(
      stage,
      "wheel",
      (event) => {
        const view = $view.get();
        if (!view) return;
        event.preventDefault();
        let unit = 1;
        if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) unit = 16;
        if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) unit = stage.clientHeight;
        if (event.ctrlKey || event.metaKey) {
          const delta = Math.min(50, Math.max(-50, event.deltaY * unit));
          const point = stagePoint(event);
          zoomAt(Math.exp(-delta / 100), point.x, point.y);
          return;
        }
        const { camera } = view;
        setCamera({
          ...camera,
          x: camera.x + (event.deltaX * unit) / camera.zoom,
          y: camera.y + (event.deltaY * unit) / camera.zoom,
        });
      },
      { passive: false },
    );

    // A double click fits the image, or zooms a fitted image to actual pixels at the pointer.
    ctx.on(stage, "dblclick", (event) => {
      const view = $view.get();
      if (!view) return;
      if ($camera.get()) {
        $camera.set(null);
        return;
      }
      const point = stagePoint(event);
      zoomAt(actualZoom() / view.camera.zoom, point.x, point.y);
    });

    ctx.on(zoomIn, "click", () => zoomAtCentre(ZOOM_STEP));
    ctx.on(zoomOut, "click", () => zoomAtCentre(1 / ZOOM_STEP));
    ctx.on(fit, "click", () => $camera.set(null));
    ctx.on(actual, "click", () => {
      const view = $view.get();
      if (view) zoomAtCentre(actualZoom() / view.camera.zoom);
    });

    ctx.on(document, "keydown", (event) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest("input, textarea, select, [contenteditable]")
      ) {
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "+" || event.key === "=") zoomAtCentre(ZOOM_STEP);
      else if (event.key === "-") zoomAtCentre(1 / ZOOM_STEP);
      else if (event.key === "0") $camera.set(null);
      else if (event.key === "1") {
        const view = $view.get();
        if (view) zoomAtCentre(actualZoom() / view.camera.zoom);
      } else return;
      event.preventDefault();
    });

    // A change of settings renders at the scale of the current view.
    ctx.effect([$settings, $assets], (settings, assets) => {
      render(settings, assets, $wanted.get());
    });

    // A zoom renders a sharper image once it settles. A zoom out or a pan keeps the image.
    ctx.effect($wanted, (wanted) => {
      if (wanted <= running.target) return;
      const timer = setTimeout(() => {
        if (wanted > running.target) render($settings.get(), $assets.get(), wanted);
      }, ZOOM_SETTLE_MS);
      return () => clearTimeout(timer);
    });

    ctx.bind($guides, guides);

    ctx.effect($settings, (settings) => {
      stage.style.backgroundColor = settings.hero.pageColor;
    });

    ctx.effect($drag, (drag) => {
      stage.toggleAttribute("data-dragging", drag !== null);
    });

    ctx.effect($shown, (shown) => {
      if (shown) return () => shown.image.close();
    });

    ctx.effect([$shown, $guides], (shown, showGuides) => {
      if (!shown) return;
      compose(canvas, shown, showGuides);
      canvas.hidden = false;
    });

    // Past one device pixel for each pixel of the canvas, the pixels show as squares.
    ctx.effect($view, (view) => {
      if (!view) return;
      canvas.style.width = `${view.width}px`;
      canvas.style.height = `${view.height}px`;
      canvas.style.left = `${view.left}px`;
      canvas.style.top = `${view.top}px`;
      canvas.style.imageRendering =
        view.width * devicePixelRatio > canvas.width + 0.5 ? "pixelated" : "auto";
      const background = backgroundOf(view);
      sheet.style.backgroundColor = view.shown.settings.hero.pageColor;
      sheet.style.backgroundImage = background.image;
      sheet.style.backgroundSize = background.size;
      sheet.style.backgroundPosition = background.position;
      zoom.value = zoomPercent(view.camera.zoom);
    });

    ctx.effect($camera, (camera) => {
      fit.disabled = camera === null;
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
          const kind = shown.pass === "fast" ? "Fast preview" : "Sharp preview";
          const details = [`${kind} ${width}×${height}, rendered in ${ms} ms`];
          if (follows) details.push("the sharp render follows");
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
