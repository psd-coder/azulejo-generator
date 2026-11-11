// The schema check comes first, so a mismatch stops the page before the editor builds.
import "./editor/schema-check";
import { assets, type Assets } from "./assets";
import { $settings } from "./editor/state";
import { frontmatter } from "./engine/output";
import { DEFAULTS, type Settings } from "./engine/settings";
import { renderHero, renderTextureImage } from "./render-page";
// Side-effect imports register the custom elements of index.html.
import "./editor/exports";
import "./editor/preview";
import "./editor/settings-pane";

declare global {
  interface Window {
    azulejo: {
      DEFAULTS: Settings;
      render: (settings: Settings, scale: number, assets: Assets) => Promise<OffscreenCanvas>;
      renderTexture: typeof renderTextureImage;
      frontmatter: typeof frontmatter;
      assets: typeof assets;
    };
    azulejoApp: { settings: () => Settings };
  }
}

window.azulejo = {
  DEFAULTS,
  render: (settings, scale, assets) => renderHero(settings, scale, assets, "probe"),
  renderTexture: renderTextureImage,
  frontmatter,
  assets,
};
window.azulejoApp = { settings: () => structuredClone($settings.get()) };
