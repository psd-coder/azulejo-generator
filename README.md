# azulejo-generator

A browser editor that paints images, such as logos, and labels onto a wall of Portuguese azulejo tiles and exports the image as a PNG. Every tile is drawn from noise. Only the borders and the corner motifs come from SVG files.

- **Any grid**: 2 to 8 columns and 1 to 5 rows of panel tiles inside an ornamental frame. The top strip of the frame scales with the columns, "Frame size" in the Panel folder makes the whole frame larger or smaller, and its side borders fit the height of the grid.
- **Sizes in CSS pixels**: you set the image width and the wall on each side of the frame in CSS pixels. "Density" in the Export pane gives the exports 1, 2 or 3 image pixels for each CSS pixel, 2x by default for Retina screens. The panel fills the width between the side walls, and the image height follows from the grid. Set a height as well, and the panel fits between the walls on both axes: the walls on the axis with room to spare grow, so the image has both sizes exactly. A height of 0 leaves the height to the grid.
- **Procedural tiles**: glaze, bevels, worn edges, chips, crackle, grime and grout come from noise. Each tile takes its seed from its place on the wall, so no two tiles repeat.
- **Painted images**: the Images group in the Tiles folder uploads SVG, PNG, JPEG or WebP files, shows a thumbnail of each one and removes the ones you no longer need. Each tile picks one of these images. An image is painted in one colour, in tonal paint, in paint and accent, or keeps its original colours.
- **Colour schemes**: the Scheme list in the Design folder sets the paint, accent, outline and glaze colours after one of 21 historical tile palettes, such as Lisbon blue and white, Delft blue, Seville cuerda seca, Iznik, Samarkand, Moroccan zellige, Victorian encaustic or Art Deco. Each colour stays free to tune, and the list then shows "Custom".
- **Borders and corner motifs**: "Border" in the Design folder picks the traced Baroque frame or one of 25 borders built from tiles, such as a fleur-de-lis band, an altar-cloth fringe, a Greek key, a Sevillian star band, an Iznik chintamani, a zellige star band or Art Deco steps. A tiled border has its own corner tiles and fits any grid, and "Frame size" sets its width. "Corner motif" in the Design folder picks one of six inset motifs, such as the mixed sprigs, a trefoil or a Deco fan, which sit inside each corner. Or it picks one of 17 joined motifs, such as an ox-head, a trellis, a camellia knot or an eight-point star, which is centred on the corner where four tiles meet, so each tile shows one quarter of it.
- **Centre motifs**: "Centre motif" in the Design folder draws a figure in the middle of every panel tile without an image or label, so the panel can mix content tiles with plain pattern tiles. It picks one of 21 figures made for the centre, such as a Dutch tulip, a compass rose, a sailing ship, a Barcelos rooster or an armillary sphere, or a joined corner motif drawn whole, such as a rosette or an eight-point star. Its size and offsets set where it sits on the tile. "Centre motifs on wall tiles" in the Wall folder puts it on the wall too, and with corner motifs on, the wall becomes a pattern of its own.
- **Randomize**: the button at the top of the sidebar picks a new colour scheme, border, corner motif and centre motif, all from the presets, so every result is a design that works. It also changes the tile height and the seeds, and picks one of three ages: fresh, worn or old. The columns and rows change by one at most, and only while every tile is blank. A grid keeps its orientation and stays within 3:1. Your images, labels, spans, sizes, walls, fonts and export settings stay as they are. "Back" steps back through the last 20 clicks.
- **Reset**: the ↺ button at the end of a row puts that setting back to its default, and the one in a folder title resets the whole folder. Each shows only while there is something to reset.
- **Spans**: a tile can span several columns and rows of the grid, as one larger tile with its corner motifs at its own corners. "Columns spanned" and "Rows spanned" in the Span folder of a tile set its size. A span stops at the grid edge and at the cells of an earlier span, and the tiles it covers keep their settings for when it shrinks.
- **Labels**: six Google Fonts, labels of several lines, and one shared size: the largest at which every label fits between the corner motifs of its tile, and at least half of the label size setting.
- **Exports**: `tiles.png`, which can be transparent around the panel, and a repeating `texture.jpg` that a page can show under a transparent image.
- **Preview**: the image fits the editor, and on a large screen it shows larger than its CSS size. Pinch or Ctrl+scroll zooms at the pointer, and drag or scroll pans. The bar has zoom buttons, "Fit" and "1:1", which shows the image at its CSS size, and double-click switches between the fitted view and 1:1. The keys are `+`, `-`, `0` for Fit and `1` for 1:1. The preview renders at the export density and shows the image at its CSS size, so at 2x or 3x it has 2 or 3 pixels for each CSS pixel, as the export does. The image shows over the background colour and the texture, with a dashed line along its edge. The status line gives the image size and the place of the panel in CSS pixels.
- **Render on the GPU in a Web Worker**: WebGL2 shaders draw the tiles and the texture, so a full export takes well under a second. Sliders stay responsive, and only the tiles that a change affects are drawn again. Each change shows a fast preview at 0.3x first, and the sharp render at the export density then replaces it. The editor needs a browser with WebGL2.
- **Config files**: every change goes to `localStorage`, images included. "Save config" writes the settings and the images of the tiles into one JSON file, and "Load config" restores the image from it.

## Getting started

```bash
pnpm install
pnpm dev
```

Vite prints the local URL, `http://localhost:5173/` by default. The preview fills the left side and the settings fill the sidebar. The status line in the floating bar shows `Sharp preview` with the image size and the render time, and `Fast preview` before it. The label fonts load from Google Fonts, so without a network connection the labels use another font.

## Commands

| Command          | What it does                                                    |
| ---------------- | --------------------------------------------------------------- |
| `pnpm dev`       | Serves the editor with Vite and reloads it when a file changes. |
| `pnpm build`     | Builds the editor into `dist/`.                                 |
| `pnpm typecheck` | Checks the types with `tsc`.                                    |
| `pnpm lint`      | Checks the formatting with Prettier.                            |
| `pnpm format`    | Formats every file with Prettier.                               |

`pnpm build` makes a regular single-page app: `dist/index.html`, the main script and the render worker script in `dist/assets/`. The asset URLs are relative (`base: "./"` in `vite.config.ts`), so `dist/` works from any path. Host it as static files on GitHub Pages, also under the sub-path of a project page, or on Vercel or Cloudflare.

`.github/workflows/pages.yml` builds the app and deploys it to GitHub Pages on every push to `main`. It can also run by hand from the Actions tab. Pages must use GitHub Actions as its source: Settings, Pages, "Build and deployment", Source "GitHub Actions". The editor saves settings in the browser per origin, so the deployed page starts from `DEFAULTS` and keeps its own settings apart from `pnpm dev`. A config file moves them from one to the other.

## Making an image

1. Set the width, the height if the image needs one, and the background colour in the Image folder, the walls in the Wall folder, and the density in the Export pane. A wall of 0 leaves that side of the frame at the image edge.
2. Pick a colour scheme, a border and the motifs in the Design folder, and tune the colours in the Palette folder if you like. Or click "Randomize" until you like the design, and "Back" to return to an earlier one.
3. Upload your images in the Images group of the Tiles folder. Then pick an image and a label for each tile, and make a tile larger in its Span folder if you like.
4. Click "Export tiles.png" in the Export pane.
5. With "Transparent around the panel" on, the wall fades to transparency, and "Export texture.jpg" exports a texture to repeat under the image, "Repeat width" CSS pixels wide from the top of the image. With it off, the wall fades into the background colour.
6. Click "Save config" to keep the image. An image is stored in the file as SVG text or as a base64 data URL, so the file restores the image in any browser.

## Project layout

- `index.html` and `src/main.ts` - the page and its custom elements.
- `src/editor/` - the editor, nanotags components over nanostores with Tweakpane panes built from `SCHEMA`. It holds the preview, the settings, the tile folders, the images folder, the exports and the saved settings. `settings-io.ts` checks saved settings and config files with Valibot.
- `src/engine/` - the renderer. It has no DOM and draws on `OffscreenCanvas`. `settings.ts` holds `DEFAULTS` and `SCHEMA`, `geometry.ts` the layout, `tile.ts` one tile, `grout.ts` the shadow and grime of the grout over the whole image, `render.ts` the image, `texture.ts` the texture and `output.ts` the file names. The WebGL2 shaders in `shaders/` draw the pixels of the tiles, the grout and the texture, and `gpu.ts` runs them.
- `src/worker/` - the render worker, the typed-channel protocol between the page and the worker, and the label fonts.
- `src/images.ts` - decodes the SVGs on the page and draws the pixels the worker asks for.
- `source/ornaments/` - `frame.svg` and `sprig-1.svg` to `sprig-9.svg`, traced from the source azulejo photo, with one path for each paint colour. `border-<id>-edge.svg` and `border-<id>-corner.svg` are the tiles of each tiled border, `corner-<id>.svg` is a corner motif, and `centre-<id>.svg` is a centre motif. `scripts/ornaments.mjs` draws these, with one group of shapes for each paint colour.
- `scripts/probe.js` - hashes and shots of the render for checking a change in a browser. `AGENTS.md` has the procedure.
- `scripts/ornaments.mjs` - draws the tiled borders, the corner motifs and the centre figures into `source/ornaments/`. Run `node scripts/ornaments.mjs` after a change to it.

## Design notes

- **Lengths follow the tile.** Every length comes from the tile width of the layout, and every seed from the place of a tile on the wall. So the fast preview, the sharp preview and the export show the same image at different sizes.
- **The wall continues the panel seams.** The columns above and below the panel continue the seams of the frame, and the side walls follow the frame and grid rows. No wall tile is smaller than a frame tile, except where the image edge cuts it.
- **The texture has no grout.** The wall seams move with the grid, and a repeating texture cannot follow them. So the texture is the glaze of the wall without tile edges, and on the page the grout lines of the wall fade out into plain glaze. It looks like plaster: an even tone with fine grain and wrinkles, because the tone patches of the tiles look like clouds over a whole page.
- **The frame comes from one traced quarter.** The engine reads the top left quarter of `frame.svg` and mirrors it. A side border within 25% of the source length stretches to fit. A longer or shorter side runs out from its flower at the source scale and folds back where the source strip ends. The top and bottom strips do the same when the frame size is not 100%, and a folded strip meets the corner at the first column seam.
- **The worker asks the page for pixels.** A worker cannot decode an SVG, so the page draws the ornament layers and the tile images for it. The page draws a sprig at its size on the tile and a tile image at twice its size on the tile, so neither is scaled up. The frame is drawn at its source size. When the image shows it larger, at density 3x or with few columns on a wide image, the status line warns that it looks soft.
