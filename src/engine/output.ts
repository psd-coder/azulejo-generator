import type { Settings } from "./settings";

export const IMAGE_FILE = "tiles.png";
export const TEXTURE_FILE = "texture.jpg";
export const CONFIG_FILE = "azulejo-config.json";

// The texture goes under an image whose wall fades to transparency.
export const usesTexture = (settings: Settings) => settings.image.transparent;
