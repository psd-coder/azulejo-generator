import { atom, computed, onSet } from "nanostores";
import { define } from "nanotags";
import type { Assets } from "../assets";
import { layout, type Layout } from "../engine/geometry";
import { isTiledBorder } from "../engine/ornaments";
import { usesTexture } from "../engine/output";
import type { Settings } from "../engine/settings";
import { renderPreview } from "../worker/client";
import type { PreviewTexture } from "../worker/protocol";
import { gridSize } from "./settings-io";
import { $assets, $settings, $sharedLabelSize, savedProblems } from "./state";

declare global {
  interface HTMLElementTagNameMap {
    "az-preview": InstanceType<typeof AzPreview>;
  }
}

const FAST_SCALE = 0.3;

// The deepest zoom shows one CSS pixel of the image this many CSS pixels wide.
const MAX_ZOOM = 8;

// A zoom button or a key multiplies the zoom by this factor.
const ZOOM_STEP = 1.5;

// Each change renders a fast preview first, and a sharp render replaces it.
type Pass = "fast" | "sharp";

type Report = { details: string[]; warnings: string[] };

// A finished render with the settings, assets, scale and layout it was made from. The settings
// may have moved on while it rendered. `texture` is an object URL of the texture image, or null
// when the page shows the background colour only. The sharp pass renders at the export
// density, and the stage shows the image at its CSS size or zoomed.
type Shown = {
  image: ImageBitmap;
  texture: string | null;
  settings: Settings;
  assets: Assets;
  scale: number;
  layout: Layout;
  pass: Pass;
};

type Size = { width: number; height: number };

// The stage in CSS pixels, with the bottom edge of the floating bar over it and the gap that the
// bar keeps from the stage edge.
type Stage = Size & { barBottom: number; gap: number };

// A zoomed or panned view: CSS pixels of the stage per CSS pixel of the image, and the point of
// the image, in its CSS pixels, that lies at the centre of the stage. The fitted view has no camera.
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

const $border = storedFlag("azulejo-preview-border", true);

// The size of the image in its CSS pixels. The layout of any scale gives about the same aspect.
const imageSize = (lay: Layout): Size => ({
  width: lay.width / lay.scale,
  height: lay.height / lay.scale,
});

// Rounds a CSS length down to whole device pixels.
const devicePixels = (length: number) => Math.floor(length * devicePixelRatio) / devicePixelRatio;

// The part of the stage that Fit and 1:1 place the image in: below the floating bar, and the gap
// of the bar away from the other edges, so the image lines up with the bar.
const roomOf = ({ width, height, barBottom, gap }: Stage) => ({
  left: gap,
  top: barBottom + gap,
  width: Math.max(1, width - 2 * gap),
  height: Math.max(1, height - barBottom - 2 * gap),
});

// The start of an image `length` long in the room from `start` to `start + extent`: centred
// when it fits, and at the start when it does not, so its top or left edge shows.
const place = (length: number, start: number, extent: number) =>
  length <= extent ? start + (extent - length) / 2 : start;

// The camera that puts the top left corner of the image at (left, top) on the stage.
const cameraAt = (zoom: number, left: number, top: number, stage: Stage): Camera => ({
  zoom,
  x: (stage.width / 2 - left) / zoom,
  y: (stage.height / 2 - top) / zoom,
});

// The zoom at which the image shows at its CSS size.
const ACTUAL_ZOOM = 1;

// The fitted preview is as large as the room allows, even above its CSS size.
function fitCamera(lay: Layout, stage: Stage): Camera {
  const size = imageSize(lay);
  const room = roomOf(stage);
  const width = Math.max(
    1,
    devicePixels(Math.min(room.width, (room.height * size.width) / size.height)),
  );
  const zoom = width / size.width;
  const height = size.height * zoom;
  return cameraAt(
    zoom,
    place(width, room.left, room.width),
    place(height, room.top, room.height),
    stage,
  );
}

function actualCamera(lay: Layout, stage: Stage): Camera {
  const size = imageSize(lay);
  const room = roomOf(stage);
  const left = place(size.width, room.left, room.width);
  return cameraAt(ACTUAL_ZOOM, left, place(size.height, room.top, room.height), stage);
}

// The zoom goes out to half of the fitted view and in to MAX_ZOOM. The point at the centre of
// the stage stays on the image.
function clampCamera(camera: Camera, lay: Layout, stage: Stage): Camera {
  const size = imageSize(lay);
  const least = Math.min(fitCamera(lay, stage).zoom / 2, ACTUAL_ZOOM);
  const zoom = Math.min(MAX_ZOOM, Math.max(least, camera.zoom));
  return {
    zoom,
    x: Math.min(size.width, Math.max(0, camera.x)),
    y: Math.min(size.height, Math.max(0, camera.y)),
  };
}

// The corner of the image sits on a device pixel, so the image stays sharp at its CSS size.
function viewOf(shown: Shown, stage: Stage, camera: Camera | null): View {
  const { image, layout: lay } = shown;
  const view = camera ? clampCamera(camera, lay, stage) : fitCamera(lay, stage);
  const size = imageSize(lay);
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

// The texture repeats `texture.size` CSS pixels wide from the top of the image, centred on it.
function backgroundOf({ shown, width, left, top, ratio }: View) {
  const { texture, settings, layout: lay } = shown;
  if (!texture) return { image: "none", size: "auto", position: "0 0" };
  const tile = settings.texture.size * lay.scale * ratio;
  return {
    image: `url("${texture}")`,
    size: `${tile}px`,
    position: `${left + width / 2 - tile / 2}px ${top}px`,
  };
}

// The sizes come from the layout of the export, so they are exact.
function reportFor(settings: Settings, assets: Assets): Report {
  const report: Report = {
    details: [],
    warnings: [...savedProblems],
  };
  const { density } = settings.export;
  const lay = layout(settings, density);
  const { panel } = lay;
  const css = (length: number) => Number((length / density).toFixed(1));
  report.details.push(
    `image ${css(lay.width)}×${css(lay.height)} CSS px, exported at ${lay.width}×${lay.height}`,
    `panel at ${css(panel.x)}, ${css(panel.y)}, ${css(panel.w)}×${css(panel.h)} CSS px`,
  );
  if (isTiledBorder(lay.border)) {
    report.details.push(`border ${css(lay.frameSide)} CSS px wide`);
  } else {
    if (!lay.sideStretch) report.details.push("side borders folded at the source scale");
    else report.details.push(`side borders stretched to ${Math.round(100 / lay.sideStretch)}%`);
    if (!lay.topStretch) report.details.push("top and bottom borders folded at the source scale");
    else if (lay.topStretch !== 1) {
      report.details.push(
        `top and bottom borders stretched to ${Math.round(100 / lay.topStretch)}%`,
      );
    }
  }
  const { wall, image } = settings;
  const sideWalls = lay.width - panel.w;
  if (sideWalls < (wall.left + wall.right) * density - 2 * density) {
    report.warnings.push(
      `The side walls leave too little room for the panel, so the image is ${css(lay.width)} CSS px wide with ${css(sideWalls)} CSS px of side walls`,
    );
  }
  const endWalls = lay.height - panel.h;
  if (image.height > 0 && endWalls < (wall.top + wall.bottom) * density - 2 * density) {
    report.warnings.push(
      `The walls above and below leave too little room for the panel, so the image is ${css(lay.height)} CSS px tall with ${css(endWalls)} CSS px of walls above and below`,
    );
  }
  if (lay.frameScale > 1) {
    report.warnings.push(
      `The frame is drawn ${lay.frameScale.toFixed(2)} times its source size at density ${density}x, so it looks soft`,
    );
  }
  settings.tiles.slice(0, gridSize(settings)).forEach((tile, i) => {
    if (tile.logo && assets.images[tile.logo] === undefined) {
      report.warnings.push(`Tile ${i + 1} is blank: its image is missing from the config`);
    }
  });
  return report;
}

// The canvas has the pixels of the sharp pass, and a fast render is drawn scaled up to them.
function compose(target: HTMLCanvasElement, shown: Shown) {
  const { image, scale, settings } = shown;
  const zoom = settings.export.density / scale;
  target.width = Math.round(image.width * zoom);
  target.height = Math.round(image.height * zoom);
  const ctx = target.getContext("2d");
  if (!ctx) throw new Error("the browser gave no 2D canvas context");
  ctx.imageSmoothingQuality = "high";
  ctx.scale(target.width / image.width, target.height / image.height);
  ctx.drawImage(image, 0, 0);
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

// The zoom percent counts CSS pixels of the stage for each CSS pixel of the image.
const zoomPercent = (zoom: number) => `${Math.round(zoom * 100)}%`;

const AzPreview = define("az-preview")
  .withRefs((r) => ({
    stage: r.one("div"),
    sheet: r.one("div"),
    canvas: r.one("canvas"),
    border: r.one("input"),
    zoomOut: r.one("button"),
    zoom: r.one("output"),
    zoomIn: r.one("button"),
    fit: r.one("button"),
    actual: r.one("button"),
    status: r.one("p"),
    bar: r.one("div"),
  }))
  .setup((ctx) => {
    const { stage, sheet, canvas, border, zoomOut, zoom, zoomIn, fit, actual, status, bar } =
      ctx.refs;
    const $state = atom<PreviewState>({ status: "rendering" });
    const $shown = atom<Shown | null>(null);
    const $stageSize = atom<Stage>(measureStage());
    const $camera = atom<Camera | null>(null);
    const $view = computed(
      [$shown, $stageSize, $camera],
      (shown, size, camera) => shown && viewOf(shown, size, camera),
    );
    // A drag that pans the view: where the pointer started and the camera it started from.
    const $drag = atom<{ x: number; y: number; camera: Camera } | null>(null);

    // The render that runs.
    let running = new AbortController();
    ctx.onCleanup(() => running.abort());

    // A change renders a fast preview first and a sharp render at the export density that
    // replaces it.
    async function renderPasses(settings: Settings, assets: Assets, signal: AbortSignal) {
      const current = ++generation;
      const passes: [Pass, number][] = [
        ["fast", FAST_SCALE],
        ["sharp", settings.export.density],
      ];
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
          layout: layout(settings, scale),
          pass,
        };
        if (signal.aborted || preview.generation !== generation) {
          shown.image.close();
          return;
        }
        const ms = Math.round(performance.now() - started);
        const report = reportFor(settings, assets);
        $shown.set(shown);
        $sharedLabelSize.set(preview.labelSize);
        $state.set({ status: "done", shown, ms, report, follows: i < passes.length - 1 });
      }
    }

    // Aborts the render that runs and starts a new one.
    function render(settings: Settings, assets: Assets) {
      running.abort();
      const controller = new AbortController();
      running = controller;
      $state.set({ status: "rendering" });
      renderPasses(settings, assets, controller.signal).catch((error: unknown) => {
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

    function showActual() {
      const shown = $shown.get();
      if (shown) setCamera(actualCamera(shown.layout, $stageSize.get()));
    }

    const stagePoint = (event: MouseEvent) => {
      const box = stage.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };

    function measureStage(): Stage {
      const box = stage.getBoundingClientRect();
      const barBox = bar.getBoundingClientRect();
      return {
        width: stage.clientWidth,
        height: stage.clientHeight,
        barBottom: barBox.bottom - box.top,
        gap: barBox.left - box.left,
      };
    }

    // The status line changes its length with every render, so the bar grows and shrinks. The
    // room below it only grows until the stage resizes, so the fitted image does not jump.
    const observer = new ResizeObserver((entries) => {
      const measured = measureStage();
      if (entries.some((entry) => entry.target === stage)) $stageSize.set(measured);
      else if (measured.barBottom > $stageSize.get().barBottom) {
        $stageSize.set({ ...$stageSize.get(), barBottom: measured.barBottom });
      }
    });
    observer.observe(stage);
    observer.observe(bar);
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
      zoomAt(ACTUAL_ZOOM / view.camera.zoom, point.x, point.y);
    });

    ctx.on(zoomIn, "click", () => zoomAtCentre(ZOOM_STEP));
    ctx.on(zoomOut, "click", () => zoomAtCentre(1 / ZOOM_STEP));
    ctx.on(fit, "click", () => $camera.set(null));
    ctx.on(actual, "click", showActual);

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
      else if (event.key === "1") showActual();
      else return;
      event.preventDefault();
    });

    ctx.effect([$settings, $assets], (settings, assets) => {
      render(settings, assets);
    });

    ctx.bind($border, border);

    ctx.effect($settings, (settings) => {
      stage.style.backgroundColor = settings.image.background;
    });

    ctx.effect($drag, (drag) => {
      stage.toggleAttribute("data-dragging", drag !== null);
    });

    ctx.effect($shown, (shown) => {
      if (shown) return () => shown.image.close();
    });

    ctx.effect($shown, (shown) => {
      if (!shown) return;
      compose(canvas, shown);
      canvas.hidden = false;
    });

    ctx.effect($border, (show) => {
      canvas.toggleAttribute("data-border", show);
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
      sheet.style.backgroundColor = view.shown.settings.image.background;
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
