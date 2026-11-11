// The schema check comes first, so a mismatch stops the page before the editor builds.
import "./editor/schema-check";
import { assets } from "./assets";
import { $settings } from "./editor/state";
import { frontmatter } from "./engine/output";
import { render } from "./engine/render";
import { DEFAULTS, type Settings } from "./engine/settings";
import { renderTexture } from "./engine/texture";
// Side-effect imports register the custom elements of index.html.
import "./editor/config";
import "./editor/exports";
import "./editor/preview";
import "./editor/settings-pane";

declare global {
  interface Window {
    azulejo: {
      DEFAULTS: Settings;
      render: typeof render;
      renderTexture: typeof renderTexture;
      frontmatter: typeof frontmatter;
      assets: typeof assets;
    };
    azulejoApp: { settings: () => Settings };
  }
}

window.azulejo = { DEFAULTS, render, renderTexture, frontmatter, assets };
window.azulejoApp = { settings: () => structuredClone($settings.get()) };
