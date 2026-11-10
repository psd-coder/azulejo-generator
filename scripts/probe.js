// Checks a change to the generator in a browser that an agent drives. Inject it into the
// open page: agent-browser eval "$(cat scripts/probe.js)". AGENTS.md has the procedure.
(() => {
  const app = window.azulejoApp;

  // One case for each path through the engine.
  const CASES = {
    "hero 5x2, source frame": { grid: { cols: 5, rows: 2 } },
    "hero 6x1, flower sides": { grid: { cols: 6, rows: 1 } },
    "hero 6x2, scroll sides": { grid: { cols: 6, rows: 2 } },
    "hero 4x3, stretched sides": { grid: { cols: 4, rows: 3 } },
    "hero 7x2 on page colour": { grid: { cols: 7, rows: 2 }, hero: { transparent: false } },
    "panel 7x4": { grid: { cols: 7, rows: 4 }, output: { layout: "panel" } },
    "crop 4x2": { grid: { cols: 4, rows: 2 }, output: { layout: "crop" } },
    "stretch 5x2 without frame": {
      grid: { cols: 5, rows: 2, frame: false },
      output: { layout: "stretch" },
    },
  };

  // Renders the full-size image with `patch` merged into the settings, one level deep:
  // { grid: { cols: 6 } }. A whole config from the Config section works as a patch too.
  // The settings of the page and the saved ones stay as they were.
  async function render(patch = {}) {
    const cfg = app.config();
    const saved = JSON.stringify(cfg);
    const merge = (from) => {
      for (const [key, value] of Object.entries(from)) {
        if (value && typeof value === "object" && !Array.isArray(value)) {
          Object.assign(cfg[key], value);
        } else {
          cfg[key] = value;
        }
      }
    };
    merge(patch);
    try {
      return (await app.renderAt(1)).canvas;
    } finally {
      merge(JSON.parse(saved));
    }
  }

  function hashOf(canvas) {
    const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    let hash = 2166136261;
    for (let i = 0; i < data.length; i++) hash = Math.imul(hash ^ data[i], 16777619);
    return `${canvas.width}x${canvas.height}:${(hash >>> 0).toString(16)}`;
  }

  // A hash of the pixels of one render. Equal hashes mean equal images.
  const hash = async (patch) => hashOf(await render(patch));

  // The hashes of every case and of the texture, one line each.
  async function hashAll() {
    const lines = [];
    for (const [name, patch] of Object.entries(CASES)) lines.push(`${name}  ${await hash(patch)}`);
    lines.push(`texture  ${hashOf(app.texture())}`);
    return lines.join("\n");
  }

  // A JPEG data URL of the render on the page colour. `area` is [x, y, width, height] in
  // pixels of the full-size image. Without it the whole image comes back 1600 px wide.
  async function shot(patch, area) {
    const canvas = await render(patch);
    const [x, y, w, h] = area ?? [0, 0, canvas.width, canvas.height];
    const out = document.createElement("canvas");
    out.width = area ? w : 1600;
    out.height = Math.round((out.width * h) / w);
    const ctx = out.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = app.config().output.pageColor;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, x, y, w, h, 0, 0, out.width, out.height);
    return out.toDataURL("image/jpeg", 0.92);
  }

  window.probe = { CASES, render, hash, hashAll, shot };
})();
