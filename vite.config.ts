import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// `pnpm build` makes one HTML file that works from file://, so every script, style and image
// goes inline.
export default defineConfig({
  plugins: [viteSingleFile()],
  build: { assetsInlineLimit: Number.MAX_SAFE_INTEGER },
});
