// Checks a change to the engine in a browser that an agent drives. Open the page, then inject
// this file: agent-browser eval "$(cat scripts/probe.js)". It adds `window.probe`:
//   await probe.hashAll()                 one hash for each case in CASES
//   await probe.hash({ grid: { cols: 4 } }) the hash of one render
//   await probe.shot(patch, [x, y, w, h])  a JPEG data URL of an area of the export
// A patch is deep merged into a copy of BASE, and an array in the patch replaces the array of
// BASE. BASE is DEFAULTS with a 6x1 grid of the fixture images and labels below. A config file
// from "Save config" works as a patch too, with its own images, merged into DEFAULTS. Saved
// settings stay as they are. Renders run in the render worker of the page, as the preview
// does, so the page stays responsive. hashAll takes about 15 seconds, so start it with
// setTimeout, keep the result on `window`, wait for it with `agent-browser wait --fn` and read
// it afterwards:
//   setTimeout(async () => { window.hashes = await probe.hashAll(); }, 100)
(() => {
  const app = () => {
    if (!window.azulejo) throw new Error("window.azulejo is missing: open index.html first");
    return window.azulejo;
  };

  const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

  function merge(target, patch) {
    for (const [key, value] of Object.entries(patch)) {
      if (isObject(value) && isObject(target[key])) merge(target[key], value);
      else target[key] = structuredClone(value);
    }
    return target;
  }

  const svg = (body) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`;

  // Images in blue, yellow and navy, so every colour mode has paint to change, and one in red,
  // orange and yellow for the warm tones of the accent mode.
  const IMAGES = {
    ring: svg(
      '<circle cx="50" cy="50" r="38" fill="none" stroke="#1d3f9a" stroke-width="14"/><circle cx="50" cy="50" r="14" fill="#f2b632"/>',
    ),
    bars: svg(
      '<rect x="10" y="20" width="80" height="14" rx="7" fill="#1d3f9a"/><rect x="10" y="43" width="60" height="14" rx="7" fill="#f2b632"/><rect x="10" y="66" width="80" height="14" rx="7" fill="#1c2642"/>',
    ),
    leaf: svg(
      '<path d="M50 6 C86 26 86 74 50 94 C14 74 14 26 50 6 Z" fill="#7fa4e6"/><path d="M50 14 V88" stroke="#1c2642" stroke-width="6"/>',
    ),
    warm: svg(
      '<circle cx="20" cy="80" r="14" fill="#e11d48"/><rect x="34" y="40" width="26" height="26" fill="#f97316"/><circle cx="74" cy="28" r="22" fill="#fbbf24"/>',
    ),
  };
  const LABELS = ["ring", "bar-chart", "leaf-and-stem-tools", "ring two", "bars", "Leaf"];
  const IMAGE_IDS = ["ring", "bars", "leaf", "ring", "bars", "leaf"];

  let fixtureAssets;
  const assetsWith = (images) => ({ ...app().assets, images });
  const fixture = () => (fixtureAssets ??= assetsWith(IMAGES));

  const baseTiles = () =>
    LABELS.map((label, i) => ({
      ...structuredClone(app().DEFAULTS.tiles[0]),
      label,
      logo: IMAGE_IDS[i],
    }));

  const base = () =>
    merge(structuredClone(app().DEFAULTS), {
      image: { width: 1540 },
      grid: { cols: 6, rows: 1 },
      wall: { top: 162, right: 162, bottom: 162, left: 162 },
      tiles: baseTiles(),
    });

  // The settings and assets of a patch, or of a config file.
  function caseOf(patch = {}) {
    if (patch.version === 1) {
      const images = Object.fromEntries(
        Object.entries(patch.logos).map(([id, image]) => [id, image.source]),
      );
      return {
        settings: merge(structuredClone(app().DEFAULTS), patch.settings),
        assets: assetsWith(images),
      };
    }
    return { settings: merge(base(), patch), assets: fixture() };
  }

  const tilesWith = (change) => baseTiles().map((tile, i) => ({ ...tile, ...change(i) }));

  const overriddenTiles = () =>
    tilesWith((i) =>
      i === 0
        ? {
            override: true,
            style: {
              ...baseTiles()[0].style,
              logoSize: 0.6,
              logoX: 0.1,
              labelSize: 0.09,
              labelY: 0.85,
            },
          }
        : {},
    );

  // One label too long for its tile. The other labels keep the floor size.
  const longLabelTiles = () =>
    tilesWith((i) => (i === 1 ? { label: "bar-chart-with-a-name-far-too-long-for-its-tile" } : {}));

  // One case for each path through the engine. `texture: true` renders the texture square.
  const CASES = {
    "6x1 base": { patch: {} },
    "defaults, blank tiles": { patch: { version: 1, settings: {}, logos: {} } },
    "4x1 large tiles": { patch: { grid: { cols: 4 } } },
    "8x1 small tiles": { patch: { grid: { cols: 8 } } },
    "5x2 squeezed sides": { patch: { grid: { cols: 5, rows: 2 } } },
    "6x3 stretched sides": { patch: { grid: { cols: 6, rows: 3 } } },
    "4x3 folded sides": { patch: { grid: { cols: 4, rows: 3 } } },
    "7x2 opaque fade": { patch: { grid: { cols: 7, rows: 2 }, image: { transparent: false } } },
    "one colour": { patch: { tiles: tilesWith(() => ({ colorMode: "mono" })) } },
    "tonal colours": { patch: { tiles: tilesWith(() => ({ colorMode: "tonal" })) } },
    "original colours": { patch: { tiles: tilesWith(() => ({ colorMode: "original" })) } },
    "warm accent tones": { patch: { tiles: tilesWith(() => ({ logo: "warm" })) } },
    "manganese scheme": {
      patch: {
        palette: {
          paintLight: "#b496b2",
          paintDark: "#3a2140",
          accentLight: "#e8c45a",
          accentDark: "#b0761e",
          outline: "#2a1a2a",
          warm: "#e6d3b5",
        },
        glaze: { color: "#f4efe6" },
      },
    },
    "multiline label, italic serif": {
      patch: {
        label: { font: "Playfair Display", italic: true, lineHeight: 1.3 },
        tiles: tilesWith((i) => (i === 0 ? { label: "two\nlines" } : {})),
      },
    },
    "no hyphen wrap": { patch: { label: { wrapHyphen: false } } },
    "worn grainy paint": {
      patch: { painting: { inkOpacity: 0.9, wornSpecks: 0.4, grain: 0.2, seed: 7 } },
    },
    "tile override": { patch: { tiles: overriddenTiles() } },
    "long label floor": { patch: { label: { wrapHyphen: false }, tiles: longLabelTiles() } },
    "chipped tiles": { patch: { shape: { chips: 2 } } },
    "round bevel, depth effects": {
      patch: {
        shape: { profile: "round" },
        depth: { joint: 0.5, dome: 0.5, slant: 0.5, sheen: 0.5 },
      },
    },
    "8x1 frame 115%, top stretched": { patch: { grid: { cols: 8 }, panel: { frameSize: 115 } } },
    "4x2 frame 180%, top folded short": {
      patch: { grid: { cols: 4, rows: 2 }, panel: { frameSize: 180 } },
    },
    "2x1 frame 50%, top folded long": { patch: { grid: { cols: 2 }, panel: { frameSize: 50 } } },
    "6x2 tall tiles": { patch: { grid: { cols: 6, rows: 2, tileRatio: 130 } } },
    "4x3 narrow wall": {
      patch: { grid: { cols: 4, rows: 3 }, wall: { top: 50, right: 50, bottom: 50, left: 50 } },
    },
    "4x3 wide wall": {
      patch: { grid: { cols: 4, rows: 3 }, wall: { top: 400, right: 400, bottom: 400, left: 400 } },
    },
    "uneven walls": { patch: { wall: { top: 40, right: 60, bottom: 260, left: 300 } } },
    "wall above and left only": {
      patch: { grid: { cols: 4, rows: 2 }, wall: { right: 0, bottom: 0 } },
    },
    "no wall": { patch: { wall: { top: 0, right: 0, bottom: 0, left: 0 } } },
    "fleur-de-lis border": { patch: { panel: { border: "lilies" } } },
    "Wan-Li border, 4x3": { patch: { grid: { cols: 4, rows: 3 }, panel: { border: "wanli" } } },
    "checker border, tall tiles": {
      patch: { grid: { cols: 6, rows: 2, tileRatio: 130 }, panel: { border: "checker" } },
    },
    "ox-head corners on the wall": {
      patch: { grid: { cols: 4, rows: 2 }, sprigs: { motif: "ox" }, wall: { sprigs: true } },
    },
    "spider corners": { patch: { grid: { cols: 4, rows: 2 }, sprigs: { motif: "spider" } } },
    "fleur-de-lis corners and border": {
      patch: { grid: { cols: 4, rows: 2 }, sprigs: { motif: "lily" }, panel: { border: "lilies" } },
    },
    "acanthus border, carnation corners": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "acanthus" },
        sprigs: { motif: "carnation" },
      },
    },
    "altar-cloth fringe, fret corners": {
      patch: { grid: { cols: 4, rows: 2 }, panel: { border: "fringe" }, sprigs: { motif: "fret" } },
    },
    "Art Nouveau border, inset leaves": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "nouveau" },
        sprigs: { motif: "leaf" },
      },
    },
    "rope border, little stars": {
      patch: { grid: { cols: 4, rows: 2 }, panel: { border: "rope" }, sprigs: { motif: "star" } },
    },
    "strapwork border, half stars": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "strap" },
        sprigs: { motif: "halfstar" },
      },
    },
    "Greek key border, dots": {
      patch: { grid: { cols: 4, rows: 2 }, panel: { border: "key" }, sprigs: { motif: "dot" } },
    },
    "wolf-tooth border, trellis": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "sawtooth" },
        sprigs: { motif: "trellis" },
      },
    },
    "diamond-point border, quarter rosettes": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "diamond" },
        sprigs: { motif: "rosette" },
      },
    },
    "arista star border, eight-point stars": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "stars" },
        sprigs: { motif: "khatam" },
      },
    },
    "chintamani border, camellia knots": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "chintamani" },
        sprigs: { motif: "camelia" },
      },
    },
    "guilloche border, sunbursts": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "guilloche" },
        sprigs: { motif: "sunflower" },
      },
    },
    "square kufic border, linked rings": {
      patch: { grid: { cols: 4, rows: 2 }, panel: { border: "kufic" }, sprigs: { motif: "rings" } },
    },
    "Art Deco border, Deco fans": {
      patch: { grid: { cols: 4, rows: 2 }, panel: { border: "deco" }, sprigs: { motif: "fan" } },
    },
    "Sicilian border, trefoils": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "sicily" },
        sprigs: { motif: "trefoil" },
      },
    },
    "merlon border, three berries": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "merlon" },
        sprigs: { motif: "berries" },
      },
    },
    "egg-and-dart border, winged leaves": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "eggdart" },
        sprigs: { motif: "winged" },
      },
    },
    "festoon border, lacería stars": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "festoon" },
        sprigs: { motif: "laceria" },
      },
    },
    "zellige border, lobed medallions": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "zellige" },
        sprigs: { motif: "medallion" },
      },
    },
    "Puebla border, pinwheels": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "talavera" },
        sprigs: { motif: "pinwheel" },
      },
    },
    "Timurid border": {
      patch: { grid: { cols: 4, rows: 2 }, panel: { border: "timurid" } },
    },
    "peacock-eye border": {
      patch: { grid: { cols: 4, rows: 2 }, panel: { border: "peacock" } },
    },
    "palmette border": {
      patch: { grid: { cols: 4, rows: 2 }, panel: { border: "palmette" } },
    },
    "sailing ships on blank tiles and the wall": {
      patch: { grid: { cols: 4, rows: 2 }, centre: { motif: "ship" }, wall: { centres: true } },
    },
    "centre rosettes on blank tiles": {
      patch: { grid: { cols: 4, rows: 2 }, centre: { motif: "rosette" } },
    },
    "centre motifs and corner motifs on the wall": {
      patch: {
        grid: { cols: 4, rows: 2 },
        panel: { border: "sawtooth" },
        sprigs: { motif: "trellis" },
        centre: { motif: "khatam", size: 0.4 },
        wall: { sprigs: true, centres: true },
      },
    },
    "density 1x": { patch: { export: { density: 1 } } },
    "density 3x": { patch: { export: { density: 3 } } },
    "side walls fill the width": {
      patch: { image: { width: 1200 }, wall: { left: 700, right: 700 } },
    },
    "fade from 0.6 to 0.9": { patch: { wall: { fadeStart: 0.6, fadeEnd: 0.9 } } },
    "hard fade edge": { patch: { wall: { fadeStart: 0.5, fadeEnd: 0.5 } } },
    "shadow, faint wall with sprigs": {
      patch: { panel: { shadow: 0.4 }, wall: { opacity: 0.4, sprigs: true } },
    },
    texture: { patch: {}, texture: true },
    "texture at density 3x": { patch: { export: { density: 3 } }, texture: true },
    "6x2 blank tile spans 4x1": {
      patch: {
        grid: { cols: 6, rows: 2 },
        tiles: tilesWith((i) => (i === 1 ? { label: "", logo: "", spanCols: 4 } : {})),
      },
    },
    "4x3 image tile spans 2x2": {
      patch: {
        grid: { cols: 4, rows: 3 },
        tiles: tilesWith((i) => (i === 0 ? { spanCols: 2, spanRows: 2 } : {})),
      },
    },
    "span cut at the grid edge": {
      patch: {
        grid: { cols: 4, rows: 2 },
        tiles: tilesWith((i) => (i === 2 ? { spanCols: 5, spanRows: 3 } : {})),
      },
    },
    "overlapping spans, the earlier one wins": {
      patch: {
        grid: { cols: 4, rows: 3 },
        tiles: tilesWith((i) => (i === 1 ? { spanRows: 2 } : i === 4 ? { spanCols: 3 } : {})),
      },
    },
    "height sets the tile, side walls take the rest": {
      patch: { grid: { cols: 6, rows: 2 }, image: { height: 700 } },
    },
    "width sets the tile, uneven walls above and below take the rest": {
      patch: { image: { height: 900 }, wall: { top: 40, bottom: 120 } },
    },
    "height without walls above and below": {
      patch: { image: { height: 700 }, wall: { top: 0, bottom: 0 } },
    },
    "span with joined corners and a centre motif": {
      patch: {
        grid: { cols: 4, rows: 2 },
        sprigs: { motif: "ox" },
        centre: { motif: "tulip" },
        tiles: tilesWith((i) => (i === 5 ? { label: "", logo: "", spanCols: 3 } : {})),
      },
    },
  };

  async function draw(patch, texture) {
    const { settings, assets } = caseOf(patch);
    const { density } = settings.export;
    const canvas = texture
      ? await app().renderTexture(settings, density)
      : await app().render(settings, density, assets);
    return { canvas, settings };
  }

  // The full-size render with `patch` applied.
  const render = async (patch, texture = false) => (await draw(patch, texture)).canvas;

  async function hashOf(canvas) {
    const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${canvas.width}x${canvas.height}:${hex.slice(0, 16)}`;
  }

  // A hash of the pixels of one render. Equal hashes mean equal images.
  const hash = async (patch, texture = false) => hashOf(await render(patch, texture));

  // The hashes of every case, rendered one after another.
  async function hashAll() {
    const hashes = {};
    for (const [name, { patch, texture }] of Object.entries(CASES)) {
      hashes[name] = await hash(patch, texture);
    }
    return hashes;
  }

  // A JPEG data URL of the render on the background colour. `area` is [x, y, width, height] in
  // pixels of the full-size image. Without it the whole image comes back 1600 px wide.
  async function shot(patch, area, texture = false) {
    const { canvas, settings } = await draw(patch, texture);
    const [x, y, w, h] = area ?? [0, 0, canvas.width, canvas.height];
    const out = document.createElement("canvas");
    out.width = area ? w : 1600;
    out.height = Math.round((out.width * h) / w);
    const ctx = out.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = settings.image.background;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, x, y, w, h, 0, 0, out.width, out.height);
    return out.toDataURL("image/jpeg", 0.92);
  }

  window.probe = { CASES, render, hash, hashAll, shot };
})();
