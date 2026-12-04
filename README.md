# azulejo-generator

Paint your logos and labels onto a wall of Portuguese azulejo tiles in the browser, and download the result as a PNG.

**[Open the editor](https://azulejo.psdcoder.dev)**

![The editor with a 4 by 2 panel of blue and yellow tiles in a Baroque frame. Two tiles show a sun and a boat logo with the labels "Sol" and "Mar", two show the labels "Lisboa" and "Porto", and the rest show a tulip. The settings sidebar is on the right.](./docs/screenshot.jpg)

The image shows a panel, a grid of tiles inside an ornamental frame, on a wall of plain tiles that fades out towards the edges. You choose the colours, the border and the motifs, put your images and words on the panel tiles, and export it as a cover, a page header or any other picture. Every tile is drawn from noise, so each one has its own glaze, worn edges, chips and grime, as on a real old wall. The editor runs in your browser, and your images stay on your computer.

- **Randomize**: one click picks a new colour scheme, border, corner motif, centre motif, tile height and age of the tiles. While every tile is blank, it also adds or removes a column or a row. Your images, labels, image size and walls stay as they are, and "Back" steps back through the last 20 clicks.
- **21 colour schemes** after historical tiles, such as Lisbon blue and white, Delft blue, Seville cuerda seca, Iznik, Moroccan zellige and Art Deco. Each colour stays free to change.
- **26 borders**: a Baroque frame traced from a photo of a real azulejo panel, and 25 borders built from tiles, such as a fleur-de-lis band, an Iznik chintamani, a Greek key or Art Deco steps. The tiled borders have their own corner tiles and fit any grid.
- **23 corner motifs and 30 centre motifs**: 6 motifs sit inside each tile corner, and 17 sit on the corner where four tiles meet, so each tile shows one quarter. A centre motif, such as a Dutch tulip, a sailing ship or a Barcelos rooster, fills the tiles that have no image or label.
- **Your images on the tiles**: SVG, PNG, JPEG or WebP. The "Image colours" setting of a tile paints its image in the tile colours, like the ornaments, or keeps the colours of the file.
- **Labels** in six Google Fonts, with several lines on a tile.
- **Any grid**: 2 to 8 columns and 1 to 5 rows, and a tile can cover several cells as one larger tile.
- **Size in CSS pixels**: you set the width, and also the height when the image needs an exact one. The export comes at 1x, 2x or 3x, for normal and high-density screens.
- **A background for your page**: the PNG can be transparent around the panel, and a matching `texture.jpg` repeats under it.
- **Saved as you work**: every change is saved in your browser, and "Save config" puts the design and its images into one JSON file.
- **Fast**: the tiles render on the GPU with WebGL2, so a full export takes well under a second.

## Making an image

1. Click "Randomize" until you like the design. "Back" returns to an earlier one.
2. In the Image folder, set the width of the image, and the height if it needs one. A height of 0 lets the grid decide it. The Wall folder sets how much blank tile wall shows around the panel on each side.
3. In the Grid folder, set the number of columns and rows.
4. Open the Tiles folder and upload your images in its Images group. Then open each tile, pick an image, type a label, and make the tile larger in its Span folder if you like.
5. Change one part of the design in the Design folder, the colours in Palette, or the glaze, grout and wear in Finish. The ↺ button at the end of a row resets that setting.
6. Click "Export tiles.png" in the Export pane at the bottom of the sidebar, where "Density" sets 1x, 2x or 3x.
7. Click "Save config" to keep the design in a file. "Load config" opens it again in any browser.

For a page header, keep "Transparent around the panel" on in the Image folder, as it is by default. The wall then fades out to transparency, and "Export texture.jpg" gives you a plaster texture in the same glaze to repeat behind it. Set "Repeat width" in the Texture folder, 384 CSS pixels by default. The texture lines up with the image when both are centred and start at the same top edge:

```css
.header {
  background: url("texture.jpg") center top / 384px repeat;
}
.header img {
  display: block;
  width: 1200px; /* the width set in the Image folder */
  margin: 0 auto;
}
```

## Good to know

- The editor needs a browser with WebGL2, which recent Chrome, Edge, Firefox and Safari have. Without it, the preview and the exports show an error.
- Your settings stay in the browser where you made them. A config file moves them to another browser or computer. "Load config" checks the whole file first, and a broken file changes nothing.
- The browser keeps about 5 MB for the page, and a few large PNG images can fill it. The sidebar then says that the images cannot be saved, and "Save config" still keeps them in a file.
- Labels need a network connection to load their fonts. Without one, they fall back to another font.
- At 3x, or with few columns on a wide image, the Baroque frame is shown larger than its source drawing and looks soft. The status line in the bar over the preview warns about it.

## Development

You need Node.js 24 and pnpm 11, the versions the deploy workflow uses.

```bash
pnpm install
pnpm dev
```

Vite prints the local URL, `http://localhost:5173/` by default. The status line in the bar over the preview shows "Sharp preview" with the render time when the first render is done.

| Command          | What it does                                     |
| ---------------- | ------------------------------------------------ |
| `pnpm dev`       | Serves the editor and reloads it on every change |
| `pnpm build`     | Builds the editor into `dist/`                   |
| `pnpm typecheck` | Checks the types with `tsc`                      |
| `pnpm lint`      | Checks the formatting with Prettier              |
| `pnpm format`    | Formats every file with Prettier                 |

Every push to `main` builds the editor and deploys it to GitHub Pages at [azulejo.psdcoder.dev](https://azulejo.psdcoder.dev), through `.github/workflows/pages.yml`. The asset URLs in `dist/` are relative, so the build also works from any other path or host.

### Project layout

- `src/editor/` - the editor: the preview, the settings sidebar and the exports. It builds the controls from `SCHEMA` in `src/engine/settings.ts`.
- `src/engine/` - the renderer. It has no DOM, runs in a Web Worker and draws the tiles with the WebGL2 shaders in `src/engine/shaders/`.
- `src/worker/` - the render worker and its protocol with the page.
- `source/ornaments/` - the frame and sprigs traced from a photo, and the borders and motifs that `scripts/ornaments.mjs` draws.
- `scripts/probe.js` - renders and hashes test cases in the browser, to check that a change to the engine moves only the pixels it should.

`AGENTS.md` describes the rules of the engine in detail, such as units, seeds and caches, and how to add a setting or an ornament.

### Design notes

- **Every length follows the tile.** Sizes come from the tile width, and every random value from the place of a tile on the wall. So the fast preview, the sharp preview and the export show the same image at different sizes.
- **The texture has no grout lines.** The seams of the wall move with the grid, and a repeating texture cannot follow them. So the texture is plain glaze, and the grout of the wall fades out into it.
- **The worker asks the page for pixels.** A Web Worker cannot decode an SVG, so the page draws the ornaments and tile images for it, at the size the tiles use them.

## License

[MIT](./LICENSE.md)
