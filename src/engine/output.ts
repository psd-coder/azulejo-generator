import { heroOffsets } from "./geometry";
import type { Settings } from "./settings";

export const IMAGE_FILE = "bg.png";
export const TEXTURE_FILE = "bg-texture.jpg";

// The site draws the texture below the image only when the wall around the panel fades to
// transparency.
export const usesTexture = (settings: Settings) => settings.hero.transparent;

export const exportFiles = (settings: Settings) =>
  usesTexture(settings) ? [IMAGE_FILE, TEXTURE_FILE] : [IMAGE_FILE];

const decimals = (value: number) => Number(value.toFixed(2));

// The frontmatter of the author page for this hero. The site reads the offsets as shares of
// the text column width, and the texture size in CSS pixels.
export function frontmatter(settings: Settings): string {
  const { hero } = settings;
  const { side } = heroOffsets(settings);
  return [
    "is_bg_full_size: false",
    "bg_offset:",
    `  top: ${decimals(hero.top)}%`,
    `  right: ${decimals(side)}%`,
    `  left: ${decimals(side)}%`,
    `  bottom: ${decimals(hero.bottom)}%`,
    ...(usesTexture(settings) ? [`bg_texture_size: ${decimals(settings.texture.size)}`] : []),
  ].join("\n");
}
