# azulejo-cover-generator

A browser editor that paints logos and labels onto a wall of Portuguese azulejo tiles and exports the hero background of an author page on evilmartians.com. Every tile is drawn from noise. Only the frame ornaments and the corner sprigs come from traced SVG files.

- **Any grid**: 2 to 8 columns and 1 to 5 rows of logo tiles inside an ornamental frame. The top strip of the frame scales with the columns, and its side borders fit the height of the grid.
- **Procedural tiles**: glaze, bevels, worn edges, chips, crackle, grime and grout come from noise. Each tile takes its seed from its place on the wall, so no two tiles repeat.
- **Painted logos**: ten SVG logos are built in, and a tile can also take an SVG, PNG, JPEG or WebP file. A logo is painted in one colour, in tonal blue, in blue and yellow, or keeps its original colours.
- **Labels**: six Google Fonts, labels of several lines, and one shared size: the largest at which every label fits between the corner sprigs of its tile, and at least half of the label size setting.
- **Author page exports**: `bg.png` exactly 2880 px wide and transparent around the panel, a repeating `bg-texture.jpg`, and the frontmatter block with `bg_offset` and `bg_texture_size`.
- **Preview like the page**: the image fits the editor and is never larger than next to a 1216 px text column. Pinch or Ctrl+scroll zooms at the pointer, and drag or scroll pans. The bar has zoom buttons, "Fit" and "1:1", which gives each export pixel one screen pixel, and double-click switches between the fitted view and 1:1. The keys are `+`, `-`, `0` for Fit and `1` for 1:1. A zoom in renders a sharper image, up to the export size, once the gesture stops. It shows over the page colour and the texture, with guides for the column and the author header.
- **Render on the GPU in a Web Worker**: WebGL2 shaders draw the tiles and the texture, so a full 2880 px export takes well under a second. Sliders stay responsive, and only the tiles that a change affects are drawn again. When the sharp render is at least twice as large as a fast preview at 0.3 scale, as in a zoomed in view, each change shows the fast preview first, and the sharp render then replaces it. The editor needs a browser with WebGL2.
- **Saved settings**: every change goes to `localStorage`. The Config folder copies the settings as JSON, applies a pasted JSON and resets to the defaults.

## Getting started

```bash
pnpm install
pnpm dev
```

Vite prints the local URL, `http://localhost:5173/` by default. The preview fills the left side and the settings fill the sidebar. The status line in the floating bar shows `Sharp preview` with the image size and the render time, and `Fast preview` first in a zoomed in view. The label fonts load from Google Fonts, so without a network connection the labels use another font.

## Commands

| Command          | What it does                                                    |
| ---------------- | --------------------------------------------------------------- |
| `pnpm dev`       | Serves the editor with Vite and reloads it when a file changes. |
| `pnpm build`     | Builds the editor into `dist/`.                                 |
| `pnpm typecheck` | Checks the types with `tsc`.                                    |
| `pnpm lint`      | Checks the formatting with Prettier.                            |
| `pnpm format`    | Formats every file with Prettier.                               |

`pnpm build` makes a regular single-page app: `dist/index.html`, the main script and the render worker script in `dist/assets/`. The asset URLs are relative (`base: "./"` in `vite.config.ts`), so `dist/` works from any path. Host it as static files on GitHub Pages, also under the sub-path of a project page, or on Vercel or Cloudflare.

`.github/workflows/pages.yml` builds the app and deploys it to GitHub Pages on every push to `main`. It can also run by hand from the Actions tab. Pages must use GitHub Actions as its source: Settings, Pages, "Build and deployment", Source "GitHub Actions". The editor saves settings in the browser per origin, so the deployed page starts from `DEFAULTS` and keeps its own settings apart from `pnpm dev`.

## Exporting for an author page

The author page lives in `content/authors/<slug>/` of the evilmartians.com repo.

1. Set "Page colour" in the Layout folder to the `theme.background` of the author. The field takes a hex colour, so convert an `oklch()` value first.
2. Pick the logos and labels in the Tiles folder, and tune the layout. The status line shows the side offset, the gap above the frame and the space below it as percents of the text column, and it warns when the site header would cover the frame.
3. Click "Export bg.png" in the Export pane and put the file in the author folder.
4. With "Transparent around the panel" on, also click "Export bg-texture.jpg" and put that file next to it. The site repeats it under the image. Without it, the wall fades into the page colour and the export is `bg.png` alone.
5. Click "Copy frontmatter" and paste the block into the `index.mdx` of the author. It sets `bg_offset` and, when the texture is on, `bg_texture_size`.

The texture needs a site branch that supports `bg_texture_size`. On a branch without it, switch "Transparent around the panel" off.

## Project layout

- `index.html` and `src/main.ts` - the page and its custom elements.
- `src/editor/` - the editor, nanotags components over nanostores with Tweakpane panes built from `SCHEMA`. It holds the preview, the settings, the tile folders, the exports and the saved settings.
- `src/engine/` - the renderer. It has no DOM and draws on `OffscreenCanvas`. `settings.ts` holds `DEFAULTS` and `SCHEMA`, `geometry.ts` the layout, `tile.ts` one tile, `render.ts` the image, `texture.ts` the texture and `output.ts` the frontmatter. The WebGL2 shaders in `shaders/` draw the pixels of the tiles and the texture, and `gpu.ts` runs them.
- `src/worker/` - the render worker, the typed-channel protocol between the page and the worker, and the label fonts.
- `src/images.ts` - decodes the SVGs on the page and draws the pixels the worker asks for.
- `source/ornaments/` - `frame.svg` and `sprig-1.svg` to `sprig-9.svg`, traced from the source azulejo photo, with one path for each paint colour.
- `source/logos/` - the built-in logos, which `src/assets.ts` loads at build time. A new SVG, PNG or WebP file here becomes a built-in logo, with its file name as its id.
- `scripts/probe.js` - hashes and shots of the render for checking a change in a browser. `AGENTS.md` has the procedure.

## Design notes

- **Lengths follow the tile.** Every length comes from the tile width of the layout, and every seed from the place of a tile on the wall. So the fast preview, the sharp preview and the export show the same image at different sizes.
- **The wall continues the panel seams.** The columns above and below the panel continue the seams of the frame, and the ears follow the frame and grid rows. No wall tile is smaller than a frame tile, except where the image edge cuts it.
- **The texture has no grout.** The wall seams move with the grid, and a repeating texture cannot follow them. So the texture is the glaze of the wall without tile edges, and on the page the grout lines of the wall fade out into plain glaze. It looks like plaster: an even tone with fine grain and wrinkles, because the tone patches of the tiles look like clouds over a whole page.
- **The frame comes from one traced quarter.** The engine reads the top left quarter of `frame.svg` and mirrors it. A side border within 25% of the source length stretches to fit. A longer or shorter side runs out from its flower at the source scale and folds back where the source strip ends.
- **The worker asks the page for pixels.** A worker cannot decode an SVG, so the page draws the ornament layers and the logos for it. The page draws a sprig at its size on the tile and a logo at twice the size of the logo on the tile, so neither is scaled up. The frame is drawn at its source size, and the image shows it at that size or smaller.
