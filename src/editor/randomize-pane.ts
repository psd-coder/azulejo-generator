import { atom } from "nanostores";
import { define } from "nanotags";
import { Pane } from "tweakpane";
import type { Settings } from "../engine/settings";
import { track } from "./analytics";
import { randomDesign } from "./randomize";
import { $settings } from "./state";

declare global {
  interface HTMLElementTagNameMap {
    "az-randomize": InstanceType<typeof AzRandomize>;
  }
}

// Back steps through the settings from before the latest clicks of Randomize.
const HISTORY_SIZE = 20;

const AzRandomize = define("az-randomize")
  .withRefs((r) => ({ container: r.one("div") }))
  .setup((ctx) => {
    const { container } = ctx.refs;
    const $history = atom<Settings[]>([]);
    const pane = new Pane({ container });
    ctx.onCleanup(() => pane.dispose());
    const randomize = pane.addButton({ title: "Randomize" });
    const back = pane.addButton({ title: "Back" });

    randomize.on("click", () => {
      const current = $settings.get();
      $history.set([...$history.get().slice(1 - HISTORY_SIZE), current]);
      $settings.set(randomDesign(current));
      track("randomize");
    });
    back.on("click", () => {
      const history = $history.get();
      const previous = history.at(-1);
      if (!previous) return;
      $history.set(history.slice(0, -1));
      $settings.set(previous);
    });

    ctx.effect($history, (history) => {
      back.disabled = history.length === 0;
    });
  });
