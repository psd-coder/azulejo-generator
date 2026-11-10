# Azulejo cover generator

A static page that paints logos onto a wall of azulejo tiles and exports the hero background of an author page on evilmartians.com.

`README.md` holds the file layout, the build command and the design notes. Read the design notes before you change the frame, a side border or a build script.

## Words

- **Text column**: the fixed middle column of the site page, 1216 px on wide screens. The image is wider than the column, and the author calls the parts outside it "ears".
- **Wall**: the blank tiles that cover the whole image and fade out around the panel.
- **Panel**: the frame with the grid of logo tiles inside it.
- **Frame**: the ornamental border, which the author also calls "border". Its top and bottom strips keep their size, and its side borders fit the height of the grid.
- **Atlas**: an image the engine cuts tiles from. `clean` is the source image without logos, `bare` is the source without any paint, and `frame` is the paint of the frame alone.

## Where the image goes

The export becomes `bg.png` in `content/authors/<slug>/` of the site repo, which is at `~/projects/em/evilmartians.com` on this machine. The hero layout of the generator mirrors `src/layouts/HeroLayout/` there.

- **Offsets are shares of the text column width.** The site makes the image as wide as the column plus `bg_offset.left` and `bg_offset.right`, and moves it up by `bg_offset.top`. CSS resolves these percentages against the column width. So `hero.side`, `hero.top`, `hero.gap` and `hero.below` are shares of that width too, and the Output section prints the frontmatter that matches them.
- **`output.pageColor` equals the author's `theme.background`.** The wall fades into that colour.
- **The texture is a second layer that the site has to support.** With Texture below switched on, the exports are a transparent PNG and a repeating `bg-texture.jpg`. The site draws the texture when the author's folder has `bg-texture.*` and the frontmatter has `bg_texture_size`, which the Output section prints too. Look for `bgTexture` in `HeroLayout.tsx` on the site branch you work with before you suggest these exports, because older branches lack it.
- **A narrow screen can get its own image.** Below 1280 px the site uses `bg-mobile.*` when the author's folder has one.

## How the code is built

- **The page runs from `file://` without a server, a bundler or packages.** A canvas that draws an image file from `file://` cannot be exported, so every image reaches the page as a data URL in `assets.js`. A new image goes through `scripts/build-assets.mjs`.
- **`engine.js` draws, `ui.js` does the rest.** `window.Azulejo.render(cfg, scale, assets)` turns the settings into a canvas. Controls, saved settings and the export live in `ui.js`.
- **Every pixel length comes from three factors.** Engine geometry is in units of the source image (1536×1024). `ATLAS_SCALE` turns units into atlas pixels. `k` turns units into canvas pixels at the size of a tile. In the hero layout the frame has its own factor `s`, which matches `k` only at 5 columns. The `scale` argument is 1 for the export and 0.5 for the preview. A length that skips it makes the preview differ from the export.
- **Paint is stored as transmission.** A paint pixel holds the share of the glaze colour that it lets through, and the engine puts it on the tiles with `multiply`. The logos and the frame paint both work this way.
- **`DEFAULTS` in `ui.js` is the settings schema.** A new setting is a key in `DEFAULTS` plus a field in `SECTIONS`, and `normalize` gives the default to saved settings that lack the key. Keep the existing keys and `STORAGE_KEY` as they are. The author's tuned settings exist only in their browser, and a rename resets them.

## Checking a change

The project has no tests. The check is the rendered image, taken with `scripts/probe.js` in a browser that you drive.

1. **Take the baseline before the first edit.** Open `index.html` by its `file://` URL, inject the probe with `agent-browser eval "$(cat scripts/probe.js)"`, and keep the output of `probe.hashAll()`. Done when you hold one hash for each case.
2. **Compare after the edit.** Run `node --check engine.js && node --check ui.js` (one call checks only its first file), reload the page, inject the probe and run `probe.hashAll()` again. A refactor is done when every hash equals the baseline. In a visual change, every case that you did not mean to change keeps its hash.
3. **Look at every case that changed.** `probe.shot(patch)` returns the whole image, and `probe.shot(patch, [x, y, width, height])` returns an area at full size. Save one with `agent-browser eval "probe.shot(...)" | sed 's/^"//; s/"$//; s/^data:image\/jpeg;base64,//' | base64 -d > shot.jpg`. Defects sit at seams and frame corners and disappear in the whole image. Done when you have viewed a frame corner and a seam of each changed case at full size.
4. **Check a build script by its output.** Run `md5sum work/*.webp` before and after `pnpm build`. The build has fixed random seeds, so a refactor is done when all four sums stay the same.

A new path through the engine gets a case in `CASES` of the probe.

The author's settings live in their browser. Yours starts from `DEFAULTS`, or from what its own profile saved earlier. To see what the author sees, ask for the JSON from the Config section and pass it to the probe as the patch.

The labels use Google Fonts, and a render waits up to 1.5 seconds for them. Without a network connection the labels use another font and the hashes change, so compare hashes that you took with the same network state.

## Known limits

- Faint marks remain in the frame paint where the source seams crossed it. They show at full size.
- The rebuilt frame has flatter tile edges than the source frame. This is why 5 columns by 2 rows keeps the source frame.
- A side border that is longer than the source one stretches, to 158% at 4 columns by 3 rows. The status line warns past 25%.
