# azulejo-cover-generator

A browser page that paints logos and labels onto a wall of Portuguese azulejo tiles and exports the result as a cover image 2880 px wide. It runs from `index.html` with no server and no install.

- **Any grid**: 1 to 8 columns and 1 to 5 rows of logo tiles inside an ornamental frame. The tiles of the frame follow the columns and rows.
- **Four layouts**: an author page hero that fades into the page, a stretched full bleed, a cropped full bleed, and a panel on the page colour.
- **Logos in the tile palette**: a logo is repainted in one colour, in tonal blue or in blue and yellow, or it keeps its original colours. Ten logos are built in, and you can upload an SVG, PNG, JPEG or WebP file.
- **Hand-painted look**: sliders for edge wobble, uneven wash, dark edges, worn specks, glaze highlights and grain.
- **Hero extras**: a PNG that is transparent around the tiles, a square texture that repeats without a seam, and the `bg_offset` frontmatter block for an author page of evilmartians.com.
- **Saved settings**: every change goes to `localStorage`. The Config section copies the settings as JSON and applies them again.

## Getting started

Open `index.html` in a browser. The preview appears on the left, and the status line above it reads `Preview 1440×1017` with the default settings. The label fonts load from Google Fonts, so without a network connection the labels use a system font.

The Export button saves the image at full size as `bg.png` or `bg.jpg`. When the hero layout has Texture below switched on, the Export texture button appears next to it and saves the repeating square as `bg-texture.jpg`.

## Commands

| Command      | What it does                                                  |
| ------------ | ------------------------------------------------------------- |
| `pnpm dev`   | Serves the page with Vite and reloads it when a file changes. |
| `pnpm build` | Rebuilds `assets.js` from `source/`.                          |

The build needs Node.js and Python 3 with `numpy` and `Pillow`. The last build ran on Node.js 24.22, Python 3.14, numpy 2.4 and Pillow 12.1, and it took 18 seconds. Run it after you change the source image, a build script, or a logo in `source/logos/`.

A new logo also needs a line in the `LOGOS` list of `scripts/build-assets.mjs`.

## Project layout

- `index.html` and `ui.js` - the page, its controls, the saved settings and the export.
- `engine.js` - draws the image on a canvas.
- `assets.js` - the textures and the logos as data URLs, written by the build. A canvas that draws image files from `file://` cannot be exported, so the page needs them inline.
- `source/` - the build inputs: `azulejo.png` and the logo SVG files.
- `scripts/` - the three build steps, `imaging.py` with the parts that the two Python steps share, and `probe.js`, which checks a change in the browser. `AGENTS.md` has the procedure.
- `work/` - the WebP files that the Python steps write for `build-assets.mjs`.

## Design notes

- **The tile seams of the source image are fixed numbers.** `XS` and `YS` hold them in `scripts/imaging.py` and in `engine.js`, and `SIDE_NECKS` in `engine.js` marks where a side border narrows to a stem. Another source image needs new numbers in both files.
- **The frame of the source image only fits 5 columns and 2 rows.** For any other grid the generator draws blank tiles along the grid and multiplies the paint of the frame over them. `scripts/build_frame.py` lifts that paint off the source image.
- **A side border is squeezed to 75% of its length at most.** A shorter side shows the two scrolls without the flower, and an even shorter side shows the flower alone.
