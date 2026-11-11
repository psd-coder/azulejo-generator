import type { Assets } from "./assets";
import { render } from "./engine/render";
import type { Settings } from "./engine/settings";
import { renderTexture } from "./engine/texture";
import { manifestOf, rasterize } from "./images";

const NEVER = new AbortController().signal;

export async function renderHero(
  settings: Settings,
  scale: number,
  assets: Assets,
  slot: string,
): Promise<OffscreenCanvas> {
  const manifest = await manifestOf(assets);
  return render(settings, scale, { ...manifest, rasterize }, { signal: NEVER, slot });
}

export const renderTextureImage = (settings: Settings, scale: number) =>
  renderTexture(settings, scale, NEVER);
