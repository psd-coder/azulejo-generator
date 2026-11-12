// Checks a change to the engine in a browser that an agent drives. Open the page, then inject
// this file: agent-browser eval "$(cat scripts/probe.js)". It adds `window.probe`:
//   await probe.hashAll()                 one hash for each case in CASES
//   await probe.hash({ grid: { cols: 4 } }) the hash of one render
//   await probe.shot(patch, [x, y, w, h])  a JPEG data URL of an area at full size
// A patch is deep merged into a copy of DEFAULTS, and an array in the patch replaces the
// array of DEFAULTS. A whole config works as a patch too. Saved settings stay as they are.
// Renders run in the render worker of the page, as the preview does, so the page stays
// responsive. hashAll takes about 15 seconds, so start it with setTimeout, keep the result on
// `window`, wait for it with `agent-browser wait --fn` and read it afterwards:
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

  const settingsFor = (patch = {}) => merge(structuredClone(app().DEFAULTS), patch);

  const overriddenTiles = () =>
    app().DEFAULTS.tiles.map((tile, i) =>
      i === 0
        ? {
            ...tile,
            override: true,
            style: { ...tile.style, logoSize: 0.6, logoX: 0.1, labelSize: 0.09, labelY: 0.85 },
          }
        : tile,
    );

  // One label too long for its tile. The other labels keep the floor size.
  const longLabelTiles = () =>
    app().DEFAULTS.tiles.map((tile, i) =>
      i === 1 ? { ...tile, label: "typed-channel-with-a-name-far-too-long-for-its-tile" } : tile,
    );

  const tilesWith = (change) => app().DEFAULTS.tiles.map((tile, i) => ({ ...tile, ...change(i) }));

  // One case for each path through the engine. `texture: true` renders the texture square.
  const CASES = {
    "6x1 defaults": { patch: {} },
    "4x1 large tiles": { patch: { grid: { cols: 4 } } },
    "8x1 small tiles": { patch: { grid: { cols: 8 } } },
    "5x2 squeezed sides": { patch: { grid: { cols: 5, rows: 2 } } },
    "6x3 stretched sides": { patch: { grid: { cols: 6, rows: 3 } } },
    "4x3 folded sides": { patch: { grid: { cols: 4, rows: 3 } } },
    "7x2 opaque fade": { patch: { grid: { cols: 7, rows: 2 }, hero: { transparent: false } } },
    "one colour": { patch: { tiles: tilesWith(() => ({ colorMode: "mono" })) } },
    "tonal colours": { patch: { tiles: tilesWith(() => ({ colorMode: "tonal" })) } },
    "original colours": { patch: { tiles: tilesWith(() => ({ colorMode: "original" })) } },
    "multiline label, italic serif": {
      patch: {
        label: { font: "Playfair Display", italic: true, lineHeight: 1.3 },
        tiles: tilesWith((i) => (i === 0 ? { label: "nano\ntags" } : {})),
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
    "texture, frame outside column": { patch: { hero: { frameOut: 100 } }, texture: true },
    "6x2 tall tiles": { patch: { grid: { cols: 6, rows: 2 }, hero: { tileRatio: 130 } } },
    "4x3 narrow wall": { patch: { grid: { cols: 4, rows: 3 }, hero: { band: 0.3 } } },
    "4x3 wall of one tile": { patch: { grid: { cols: 4, rows: 3 }, hero: { band: 1 } } },
    "wall above and left only": {
      patch: { grid: { cols: 4, rows: 2 }, hero: { wallRight: false, wallBottom: false } },
    },
    "no wall, frame outside column": {
      patch: {
        hero: {
          wallTop: false,
          wallRight: false,
          wallBottom: false,
          wallLeft: false,
          frameOut: 50,
        },
      },
    },
    "fade from 0.6 to 0.9": { patch: { hero: { fadeStart: 0.6, fadeEnd: 0.9 } } },
    "hard fade edge": { patch: { hero: { fadeStart: 0.5, fadeEnd: 0.5 } } },
    "shadow, faint wall with sprigs": {
      patch: { hero: { shadow: 0.4, outerOpacity: 0.4, outerCorners: true } },
    },
    texture: { patch: {}, texture: true },
  };

  async function draw(patch, texture) {
    const settings = settingsFor(patch);
    const canvas = texture
      ? await app().renderTexture(settings, 1)
      : await app().render(settings, 1, app().assets);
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

  // A JPEG data URL of the render on the page colour. `area` is [x, y, width, height] in
  // pixels of the full-size image. Without it the whole image comes back 1600 px wide.
  async function shot(patch, area, texture = false) {
    const { canvas, settings } = await draw(patch, texture);
    const [x, y, w, h] = area ?? [0, 0, canvas.width, canvas.height];
    const out = document.createElement("canvas");
    out.width = area ? w : 1600;
    out.height = Math.round((out.width * h) / w);
    const ctx = out.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = settings.hero.pageColor;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, x, y, w, h, 0, 0, out.width, out.height);
    return out.toDataURL("image/jpeg", 0.92);
  }

  window.probe = { CASES, render, hash, hashAll, shot };
})();
