# Azulejo cover generator

A Vite app that paints logos onto a procedural wall of azulejo tiles and exports the hero background of an author page on evilmartians.com.

`README.md` holds the commands, the file layout and the design notes. Read the design notes before you change the layout, the frame or the wall.

## Words

- **Text column**: the fixed middle column of the site page. It is 1216 px wide in a window of about 1700 px or wider. The image is wider than the column, and the author calls the parts outside it "ears".
- **Wall**: the blank tiles that cover the whole image and fade out around the panel.
- **Panel**: the frame with the grid of logo tiles inside it.
- **Frame**: the ornamental border, which the author also calls "border". Its top and bottom strips scale with the number of columns, and its side borders fit the height of the grid.
- **Ornament**: the frame or a corner sprig, a traced SVG or a PNG or WebP image in `source/ornaments/`.

## Where the image goes

The export becomes `bg.png` in `content/authors/<slug>/` of the site repo, which is at `~/projects/em/evilmartians.com` on this machine. The hero of the generator mirrors `src/layouts/HeroLayout/` there.

- **Offsets are shares of the text column width.** The site makes the image as wide as the column plus `bg_offset.left` and `bg_offset.right`, and moves it up by `bg_offset.top`. CSS resolves these percentages against the column width. So `hero.top` and `hero.bottom` are shares of that width too. The side offset is not a setting: `heroOffsets` in `src/engine/geometry.ts` works it out from the layout, and the frontmatter prints it.
- **`bg_offset.bottom` is a cut.** The site gives the image a negative bottom margin by this amount, so the content after the image starts higher and lies over the bottom of the image. The preview draws this line as a guide.
- **`hero.pageColor` is the author's `theme.background`.** The preview shows the image on this colour, and the wall fades into it when "Transparent around the panel" is off. The site value can be an `oklch()` colour, and the setting holds a hex, so convert it.
- **The texture is a second layer that the site has to support.** With "Transparent around the panel" on, the exports are a transparent `bg.png` and a repeating `bg-texture.jpg`, and the frontmatter has `bg_texture_size`. The site repeats the texture under the image, `bg_texture_size` CSS px wide, from the top of the hero and centred (`background-position: 50% 0`). The site build fails when the author's folder has `bg-texture.*` without `bg_texture_size`. Look for `bgTexture` in `HeroLayout.tsx` on the site branch you work with before you suggest these exports, because `master` lacks it.

## How the code is built

- **The engine has no DOM and runs in a worker.** `src/engine/` draws on `OffscreenCanvas` only. `src/worker/render-worker.ts` runs every render: the preview, both exports and the probe. The page and the worker talk through typed-channel requests, declared in `src/worker/protocol.ts`. A worker cannot decode an SVG, so the worker asks the page for pixels with the `rasterize` request, and `src/images.ts` draws the frame layers at source size, a sprig layer at the largest size a tile draws it, and a trimmed logo at twice its size on the tile. So none of them is scaled up. Bitmaps move between the two sides as transfers.
- **The pixels of the tiles and the texture come from WebGL2 shaders.** `src/engine/shaders/` holds them, and `runPasses` in `src/engine/gpu.ts` runs them in the worker and reads the pixels back. A tile takes two passes. `tile-height.frag` writes the glaze height, the distance to the tile edge, the nearest side, its wear and the paint into float textures, one pixel wider on each side than the tile. Then `tile-color.frag` reads them, together with the heights of the neighbours for the light. `renderCell` in `src/engine/tile.ts` works out what is the same for the whole tile, such as the edge shapes, the chips and the tint, and passes it as uniforms and textures. Under `pnpm dev`, the first pass of each program throws when its shader reads a uniform that the pass does not set, or gets a value of the wrong length. A uniform name that the shader lacks is still skipped without an error, because the compiler drops every uniform that a shader does not use. So check the name when a new setting has no effect. The integer hash in `common.glsl` gives the same bits as `hash` in `src/engine/noise.ts`, and the edge shapes and sprig positions use the JavaScript one, so change both or neither. The painting of the ornaments and logos in `src/engine/paint.ts` stays on a 2D canvas. The renderer needs WebGL2 with `EXT_color_buffer_float`, and without it every render fails with that message.
- **Fonts load in the worker.** `src/worker/fonts.ts` reads the Google Fonts style sheet and adds each face to the font set of the worker. A new label font goes into both `FONTS` in `src/engine/settings.ts` and that style sheet URL.
- **Tiles are cached between renders.** Each render slot keeps its tiles before the fade in `src/engine/tile-cache.ts`. A render draws only the tiles whose key changed, so a label or fade change does not draw the wall again. `tileKeys` in `src/engine/render.ts` builds each key from the settings that `renderCell` and the tile shaders read. When they start to read another setting, add that setting to `tileKeys`. Otherwise the preview keeps old tiles after a change of that setting. The probe only shows this when two cases in a row differ in that setting alone.
- **Renders can be aborted.** Long loops call `checkpoint(signal)` from `src/engine/steps.ts`, which gives the thread back every 10 ms and stops on abort. A new loop over pixels or tiles calls it too, or a slider drag waits for the whole render.
- **Every length derives from the layout.** `layout(settings, scale)` in `src/engine/geometry.ts` gives the tile width `cell`, `cellH` and `inkUnit`. `frameScale` is the number of output pixels for one source pixel of the frame. `px = cell / 327` is the number of output pixels for one pixel of the source photo. `scale` is 1 for the export (2880 px wide), 0.3 for the fast preview and up to 1 for the sharp preview. A length written in plain pixels makes the preview differ from the export.
- **Seeds come from lattice coordinates.** A tile takes its seed from `settings.grid.seed` and its seam indices `i0`, `j0`, through `seedOf`. Noise is sampled in units of `cell` or `px`. A seed or a noise input taken from a pixel position breaks preview and export parity in the same way.
- **The wall continues the panel seams.** Columns above and below the panel continue the seams of the frame, ear columns step outward from the panel edge one `cell` at a time, and ear rows follow the frame and grid rows. The texture cannot follow these seams, because they move with the grid. So `src/engine/texture.ts` draws glaze without grout, seams or bevels, repeating through the wrap period of the noise. It looks like plaster: the glaze colour with fine grain and wrinkles from the Texture settings. The large tone patches of the tiles (wash, warm glaze, gloss and stains) show only at the "Tone patches" share, because they look like clouds on a large surface, and the broad glaze waves are left out. On the site, the grout lines of the wall fade out into plain glaze, and the page shows one set of grout lines.
- **Paint works as transmission.** The painted frame, sprigs and logos are colour images on white. `tile-height.frag` turns each paint pixel into the share of the glaze colour that it lets through. Then it multiplies the glaze by that share, so white leaves the glaze as it is.

## Settings

- **`DEFAULTS` and `SCHEMA` in `src/engine/settings.ts` are the settings schema.** A new setting is a key in `DEFAULTS` plus a field in `SCHEMA`, and the editor builds its control from `SCHEMA`. Under `pnpm dev`, `src/editor/schema-check.ts` throws on page load when the two disagree, so the editor does not start and the error shows in the console. `pnpm build` skips this check.
- **Saved settings live under `STORAGE_KEY` in `src/editor/state.ts`.** The page merges them over `DEFAULTS`, drops unknown keys and keeps the default for a value of the wrong type or range. There is no migration: a renamed key resets that value for the user, and a new `STORAGE_KEY` resets every setting. The author's tuned settings exist only in their browser, so keep keys and `STORAGE_KEY` as they are unless the user asks.

## Adding a logo or changing an ornament

- **A logo** is an SVG, PNG or WebP file in `source/logos/`. Its file name without the extension is its id, and it shows up in the "Built-in logo" list of each tile after a reload. A default tile names its logo by this id in `DEFAULTS.tiles`. `src/images.ts` trims the logo to its painted part. A JPEG logo only comes in through the image field of a tile, and it only lasts for the session.
- **An ornament** is a file in `source/ornaments/` named `frame` or `sprig-<n>`. A traced SVG is preferred. `svgLayers` in `src/images.ts` reads an SVG with a regular expression, so keep the shape of the existing files. The `<svg>` tag has `width` directly followed by `height`. There is one `<path>` for each paint class, and `class` is its first attribute: `blue`, `light`, `dark`, `yellow` and `navy` in the frame, `blue`, `light` and `dark` in a sprig. With two paths of the same class, only one of them is drawn. The fill colour is ignored. A light or dark patch lies on top of blue paint.
- **A PNG or WebP ornament** goes through `rasterLayers` in `src/images.ts`. Each pixel joins the paint layers of the closest colour in `TRACED_COLORS`, and white is bare glaze, so paint the image in those colours. A raster frame has the size of `frame.svg`, because `FRAME` measures it in source pixels.
- **The frame is 2880×1920, and the engine only reads its top left quarter.** It mirrors that quarter around x = 1440 and y = 960. `FRAME` in `src/engine/geometry.ts` holds the sizes of the trace: the top strip height, the side strip width and where the side flower sits. A new trace needs new numbers there.

## Checking a change

The project has no tests. Run `pnpm typecheck` for the types. The check of a render is the image itself, taken with `scripts/probe.js` in a browser that you drive. Its header lists the probe API.

1. **Take the baseline before the first edit.** Run `pnpm dev`, open the page, and wait with `agent-browser wait --fn "!!window.azulejo"`. The `!!` matters, because `wait --fn` prints the value. Inject the probe with `agent-browser eval "$(cat scripts/probe.js)"`. `hashAll` takes about 15 seconds, so start it with `agent-browser eval "setTimeout(async () => { window.hashes = await probe.hashAll(); }, 100)"`, wait with `agent-browser wait --fn "!!window.hashes" --timeout 600000`, and read `JSON.stringify(window.hashes)`. Done when you hold one hash for each case in `CASES`.
2. **Compare after the edit.** Reload the page, inject the probe again and take the hashes in the same way. A refactor is done when every hash equals the baseline. In a visual change, every case that you did not mean to change keeps its hash.
3. **Look at every case that changed.** `probe.shot(patch)` returns the whole image, and `probe.shot(patch, [x, y, width, height])` returns an area at full size. Save one with `agent-browser eval "probe.shot(...)" | sed 's/^"//; s/"$//; s/^data:image\/jpeg;base64,//' | base64 -d > shot.jpg`. Defects sit at seams and frame corners and disappear in the whole image. Done when you have viewed a frame corner and a seam of each changed case at full size.

A new path through the engine gets a case in `CASES` of the probe.

Compare only hashes taken on the same machine in the same browser. The shaders compute in 32-bit floats, and another GPU or driver can round a few pixels differently, so a hash belongs to one machine. Two runs on one machine give the same hashes. Hashes taken before the tiles moved to the GPU do not match. Against the old JavaScript, almost every pixel is within 2 levels of 255, and a few single pixels where the colour steps sharply differ by up to about 30. The labels use Google Fonts, and a render waits up to 1.5 seconds for them. Without a network connection the labels use another font and the hashes change, so take both sets with the same network state.

The author's settings live in their browser, and yours start from `DEFAULTS`. To see what the author sees, ask for the JSON from "Copy JSON" in the Config folder and pass it to the probe as the patch.

## Known limits

- With an even number of rows, the middle of the panel is a row seam, and the grout hides the centre of the side flower.
- A side border stretches to fit when its length is within 25% of the source side (`MAX_SIDE_STRETCH`). A shorter or longer side runs out from the flower at the source scale and folds back where the source strip ends. The status line says which one happened.
- The export is always 2880 px wide, and the tile is a whole number of pixels. So the wall on the left and right can be a few pixels wider or narrower than "Wall around frame" asks for.
- The renderer needs WebGL2 with float render targets. In a browser without them, the preview and the exports show an error.
- A logo file picked from disk is gone after a reload. The tile is then blank, and the status line says so.
