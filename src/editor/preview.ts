import { atom } from "nanostores";
import { define } from "nanotags";
import { layout } from "../engine/geometry";
import { render, type Assets } from "../engine/render";
import type { Settings } from "../engine/settings";
import { $assets, $settings, savedSettingsProblem } from "./state";

declare global {
  interface HTMLElementTagNameMap {
    "az-preview": InstanceType<typeof AzPreview>;
  }
}

const RENDER_DELAY_MS = 300;

type Report = { details: string[]; warnings: string[] };

type PreviewState =
  | { status: "rendering" }
  | { status: "done"; canvas: HTMLCanvasElement; ms: number; report: Report }
  | { status: "failed"; message: string };

function reportFor(settings: Settings, assets: Assets, scale: number): Report {
  const report: Report = {
    details: [],
    warnings: savedSettingsProblem ? [savedSettingsProblem] : [],
  };
  const { sideStretch } = layout(settings, scale);
  if (!sideStretch) report.details.push("side borders folded at the source scale");
  else report.details.push(`side borders stretched to ${Math.round(100 / sideStretch)}%`);
  settings.tiles.forEach((tile, i) => {
    if (tile.logo && assets.logos[tile.logo] === undefined) {
      report.warnings.push(
        `Tile ${i + 1} is blank: its uploaded logo only lasted until the reload`,
      );
    }
  });
  return report;
}

const AzPreview = define("az-preview")
  .withProps((p) => ({ scale: p.number(0.5) }))
  .withRefs((r) => ({ status: r.one("p"), stage: r.one("div") }))
  .setup((ctx) => {
    const { status, stage } = ctx.refs;
    const $state = atom<PreviewState>({ status: "rendering" });

    // Only the newest render may draw, so a render that started before the last change
    // drops its result.
    ctx.effect([$settings, $assets, ctx.props.$scale], (settings, assets, scale) => {
      $state.set({ status: "rendering" });
      let current = true;
      const timer = setTimeout(() => {
        const started = performance.now();
        render(settings, scale, assets).then(
          (canvas) => {
            if (!current) return;
            const ms = Math.round(performance.now() - started);
            $state.set({ status: "done", canvas, ms, report: reportFor(settings, assets, scale) });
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

    ctx.effect($settings, (settings) => {
      stage.style.background = settings.hero.pageColor;
    });

    ctx.effect($state, (state) => {
      switch (state.status) {
        case "rendering":
          status.textContent = "Rendering…";
          status.dataset["state"] = "busy";
          return;
        case "done": {
          const { canvas, ms, report } = state;
          const details = [`${canvas.width}×${canvas.height} preview, rendered in ${ms} ms`];
          status.textContent = [[...details, ...report.details].join(", "), ...report.warnings]
            .map((line) => `${line}.`)
            .join(" ");
          status.dataset["state"] = report.warnings.length ? "warning" : "ok";
          stage.replaceChildren(state.canvas);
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
