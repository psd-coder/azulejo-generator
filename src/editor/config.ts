import { atom } from "nanostores";
import { define } from "nanotags";
import { DEFAULTS } from "../engine/settings";
import { parseSettings } from "./settings-io";
import { $settings } from "./state";

declare global {
  interface HTMLElementTagNameMap {
    "az-config": InstanceType<typeof AzConfig>;
  }
}

type Message = { kind: "info" | "error"; text: string };

const AzConfig = define("az-config")
  .withRefs((r) => ({
    input: r.one("textarea"),
    copy: r.one("button"),
    apply: r.one("button"),
    reset: r.one("button"),
    message: r.one("p"),
  }))
  .setup((ctx) => {
    const { input, copy, apply, reset, message } = ctx.refs;
    const $message = atom<Message>({ kind: "info", text: "" });

    ctx.on(copy, "click", () => {
      navigator.clipboard.writeText(JSON.stringify($settings.get(), null, 2)).then(
        () => $message.set({ kind: "info", text: "Config copied." }),
        (error: unknown) => $message.set({ kind: "error", text: `Copy failed: ${String(error)}` }),
      );
    });
    ctx.on(apply, "click", () => {
      const parsed = parseSettings(input.value);
      if (!parsed.ok || parsed.rejected.length) {
        const text = parsed.ok ? parsed.rejected.join("; ") : parsed.error;
        $message.set({ kind: "error", text });
        return;
      }
      $settings.set(parsed.settings);
      $message.set({ kind: "info", text: "Config applied." });
    });
    ctx.on(reset, "click", () => {
      if (!confirm("Reset every setting to its default?")) return;
      $settings.set(structuredClone(DEFAULTS));
      $message.set({ kind: "info", text: "Settings reset to defaults." });
    });

    ctx.effect($message, ({ kind, text }) => {
      message.textContent = text;
      message.dataset["state"] = kind;
    });
  });
