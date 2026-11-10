"use strict";
(() => {
  const { render, renderTexture, fontSpec, heroGeometry, OUT_W, OUT_H } = window.Azulejo;
  // Width of the site's text column on wide screens. The preview sizes the texture from it.
  const PAGE_COLUMN = 1216;
  const STORAGE_KEY = "azulejo-border-config-v1";
  const UPLOAD = "__upload";
  const MODES = {
    mono: "One colour",
    tonal: "Tonal blue",
    accent: "Blue and yellow",
    original: "Original colours",
  };
  const FONTS = [
    "Quicksand",
    "Outfit",
    "Nunito",
    "Martian Mono",
    "Encode Sans Expanded",
    "Playfair Display",
  ];
  const tile = (logo, label, mode) => ({ logo, label, mode, scale: 1, dx: 0, dy: 0 });

  const DEFAULTS = {
    output: {
      layout: "hero",
      cropY: 50,
      panelWidth: 72,
      panelY: 85,
      shadow: 0.25,
      pageColor: "#f2ecde",
      fade: 0,
      fadeStrength: 0.9,
      format: "jpeg",
      quality: 0.9,
    },
    hero: {
      side: 13,
      top: 9.75,
      gap: 4.25,
      tileRatio: 100,
      frameOut: 0,
      below: 15,
      fadeSide: 100,
      fadeBottom: 100,
      fadeTop: 100,
      outerOpacity: 1,
      outerCorners: false,
      shadow: 0,
      transparent: true,
    },
    texture: { size: 384, strength: 1 },
    grid: { cols: 5, rows: 2, frame: true, corners: true },
    content: {
      logoBox: 50,
      logoY: 44,
      labelY: 76,
      labelSize: 12,
      font: "Quicksand",
      weight: 600,
      italic: false,
      tracking: 0,
    },
    paint: {
      logo: "#13356e",
      logoLight: "#97acd4",
      accent: "#eca10b",
      label: "#172951",
      opacity: 0.94,
      wobble: 0.6,
      wash: 0.35,
      rim: 0.35,
      wear: 0.12,
      gloss: 0.5,
      grain: 0.12,
      seed: 7,
    },
    tiles: [
      tile("nanotags", "nanotags", "mono"),
      tile("typed-channel", "typed-channel", "tonal"),
      tile("datavolve", "datavolve", "accent"),
      tile("nanostores-devtools", "nanostores-devtools", "mono"),
      tile("astro-pigment", "astro-pigment", "accent"),
      tile("nano-stores", "Nano Stores", "mono"),
      tile("httpie", "HTTPie", "mono"),
      tile("aptos", "Aptos Network", "mono"),
      tile("harmonizer", "Harmonizer", "accent"),
      tile("oklch-color-picker", "OKLCH", "accent"),
    ],
    customLogos: {},
  };

  const range = (path, label, min, max, step, when) => ({ path, label, min, max, step, when });
  const isLayout = (name) => (c) => c.output.layout === name;
  const isHero = isLayout("hero");
  const notHero = (c) => !isHero(c);
  const usesTexture = (c) => isHero(c) && c.hero.transparent;
  const HERO_PRESETS = {
    "Wide fade on page colour": {
      side: 27.5,
      top: 40,
      below: 15,
      fadeSide: 100,
      fadeBottom: 100,
      fadeTop: 0,
      outerOpacity: 1,
      shadow: 0,
      transparent: false,
    },
    "Short fade on a texture": {
      side: 13,
      top: 9.75,
      below: 15,
      fadeSide: 100,
      fadeBottom: 100,
      fadeTop: 100,
      outerOpacity: 1,
      shadow: 0,
      transparent: true,
    },
    "Panel alone on a texture": {
      side: 6,
      top: 6,
      below: 7,
      outerOpacity: 0,
      shadow: 0.3,
      transparent: true,
    },
  };
  const isPng = (c) => usesTexture(c) || c.output.format === "png";
  const percent = (value) => `${Number(value.toFixed(2))}%`;
  const frontmatter = (c) =>
    [
      "is_bg_full_size: false",
      "bg_offset:",
      `  top: ${percent(c.hero.top)}`,
      `  right: ${percent(c.hero.side)}`,
      `  left: ${percent(c.hero.side)}`,
      "  bottom: 0%",
      ...(usesTexture(c) ? [`bg_texture_size: ${c.texture.size}`] : []),
    ].join("\n");
  const SECTIONS = [
    {
      title: "Output",
      fields: [
        {
          path: "output.layout",
          label: "Layout",
          options: {
            hero: "Author page hero",
            stretch: "Full bleed, stretched",
            crop: "Full bleed, cropped",
            panel: "Panel on page colour",
          },
        },
        range("output.cropY", "Crop position", 0, 100, 1, isLayout("crop")),
        range("output.panelWidth", "Panel width, %", 30, 110, 1, isLayout("panel")),
        range("output.panelY", "Panel position", 0, 100, 1, isLayout("panel")),
        range("output.shadow", "Panel shadow", 0, 0.6, 0.01, isLayout("panel")),
        { buttons: HERO_PRESETS, when: isHero },
        range("hero.side", "Side offset, %", 0, 60, 0.5, isHero),
        range("hero.top", "Top offset, %", 0, 80, 0.25, isHero),
        range("hero.gap", "Gap above frame, %", 0, 20, 0.25, isHero),
        range("hero.below", "Space below frame, %", 0, 60, 0.25, isHero),
        range("hero.frameOut", "Frame outside column, %", 0, 100, 1, isHero),
        range("hero.tileRatio", "Tile height, %", 60, 140, 1, isHero),
        range("hero.fadeSide", "Side fade, %", 0, 100, 1, isHero),
        range("hero.fadeBottom", "Bottom fade, %", 0, 100, 1, isHero),
        range("hero.fadeTop", "Top fade, %", 0, 100, 1, isHero),
        range("hero.outerOpacity", "Outer tiles opacity", 0, 1, 0.01, isHero),
        { path: "hero.outerCorners", label: "Outer tile ornaments", check: true, when: isHero },
        range("hero.shadow", "Panel shadow", 0, 0.6, 0.01, isHero),
        { path: "hero.transparent", label: "Texture below", check: true, when: isHero },
        range("texture.size", "Texture tile, px", 128, 512, 16, usesTexture),
        range("texture.strength", "Texture strength", 0, 4, 0.05, usesTexture),
        { path: "output.pageColor", label: "Page colour", color: true },
        range("output.fade", "Top fade height, %", 0, 100, 1, notHero),
        range("output.fadeStrength", "Top fade strength", 0, 1, 0.01, notHero),
        {
          path: "output.format",
          label: "Export format",
          options: { jpeg: "JPEG", png: "PNG" },
          when: (c) => !usesTexture(c),
        },
        range("output.quality", "JPEG quality", 0.5, 1, 0.01, (c) => !isPng(c)),
        { note: frontmatter, when: isHero },
      ],
      hint: "In the hero layout the offsets, the gap and the space below are shares of the text column width. At 0 the frame ends at the column edge. At 100 the tiles fill the column and the frame sticks out of it. Copy the block above into the author's frontmatter, and keep the page colour equal to theme.background. With Texture below, the image is a PNG that is transparent around the tiles, and Export texture saves the square the site repeats below it.",
    },
    {
      title: "Grid",
      fields: [
        range("grid.cols", "Columns", 1, 8, 1),
        range("grid.rows", "Rows", 1, 5, 1),
        { path: "grid.frame", label: "Ornamental frame", check: true, when: notHero },
        { path: "grid.corners", label: "Corner ornaments", check: true },
      ],
      hint: "The hero layout always draws the frame. At 5 columns and 2 rows it is the frame of the source image. With another grid the frame gets blank tiles along the columns and rows, and the ornament is painted across them. A side border is squeezed to 75% of its length at most. A shorter side shows the two scrolls without the flower, and an even shorter side shows the flower alone. In the other layouts the grid covers the whole image when the frame is off.",
    },
    { title: "Tiles", build: buildTiles },
    {
      title: "Logo and label",
      fields: [
        range("content.logoBox", "Logo size, %", 20, 90, 1),
        range("content.logoY", "Logo position", 20, 70, 0.5),
        range("content.labelY", "Label position", 50, 95, 0.5),
        range("content.labelSize", "Label size, %", 4, 24, 0.25),
        { path: "content.font", label: "Font", list: FONTS },
        {
          path: "content.weight",
          label: "Weight",
          options: { 400: "400", 500: "500", 600: "600", 700: "700", 800: "800" },
        },
        { path: "content.italic", label: "Italic", check: true },
        range("content.tracking", "Letter spacing", -5, 20, 0.5),
      ],
      hint: "The font field takes any installed font name. A | in a label starts a new line.",
    },
    {
      title: "Paint",
      fields: [
        { path: "paint.logo", label: "Logo blue", color: true },
        { path: "paint.logoLight", label: "Light blue", color: true },
        { path: "paint.accent", label: "Yellow", color: true },
        { path: "paint.label", label: "Label", color: true },
        range("paint.opacity", "Ink opacity", 0.3, 1, 0.01),
        range("paint.wobble", "Edge wobble", 0, 3, 0.05),
        range("paint.wash", "Uneven wash", 0, 1, 0.01),
        range("paint.rim", "Dark edges", 0, 1, 0.01),
        range("paint.wear", "Worn specks", 0, 1, 0.01),
        range("paint.gloss", "Glaze highlights", 0, 1, 0.01),
        range("paint.grain", "Grain", 0, 0.6, 0.01),
        range("paint.seed", "Seed", 1, 99, 1),
      ],
    },
    {
      title: "Config",
      build: buildConfig,
      hint: "Every change is saved in this browser and comes back after a reload. Copy gives a backup that Apply loads again, also in another browser.",
    },
  ];

  const $ = (id) => document.getElementById(id);
  const status = $("status");
  const preview = $("preview");
  const viewport = $("viewport");
  const openSections = new Set(["Output", "Tiles"]);
  const images = new Map();
  // Why the browser did not keep the settings, for the status line. Empty while saving works.
  let storageProblem = "";
  let cfg = load();
  let atlas;
  let uploadTarget = -1;
  let configBox;

  function h(tag, props = {}, ...children) {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  }

  function normalize(raw) {
    const out = structuredClone(DEFAULTS);
    if (!raw || typeof raw !== "object") return out;
    for (const key of ["output", "hero", "texture", "grid", "content", "paint"]) {
      Object.assign(out[key], raw[key]);
    }
    if (Array.isArray(raw.tiles)) out.tiles = raw.tiles.map((t) => ({ ...tile("", "", "mono"), ...t }));
    if (raw.customLogos && typeof raw.customLogos === "object") out.customLogos = raw.customLogos;
    return out;
  }

  function load() {
    let saved = null;
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      storageProblem = error.message;
    }
    try {
      return normalize(JSON.parse(saved));
    } catch {
      return normalize(null);
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
      storageProblem = "";
    } catch (error) {
      storageProblem =
        error.name === "QuotaExceededError"
          ? "the uploaded logos are too large for the browser storage"
          : error.message;
    }
  }

  const get = (path) => path.split(".").reduce((o, key) => o[key], cfg);
  function set(path, value) {
    const keys = path.split(".");
    const last = keys.pop();
    keys.reduce((o, key) => o[key], cfg)[last] = value;
  }

  function loadImage(url) {
    if (!images.has(url)) {
      images.set(
        url,
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error("Image failed to load"));
          img.src = url;
        }),
      );
    }
    return images.get(url);
  }

  const allLogos = () => ({ ...window.AZ_ASSETS.logos, ...cfg.customLogos });

  async function loadLogos() {
    const logos = {};
    const failed = [];
    await Promise.all(
      Object.entries(allLogos()).map(async ([id, logo]) => {
        try {
          logos[id] = await loadImage(logo.url);
        } catch {
          failed.push(logo.name);
        }
      }),
    );
    return { logos, failed };
  }

  async function loadFont() {
    const timeout = new Promise((resolve) => setTimeout(resolve, 1500));
    try {
      await Promise.race([document.fonts.load(fontSpec(cfg.content, 40), "Aa"), timeout]);
    } catch {
      // A font that fails to load falls back to the next family in the stack.
    }
  }

  async function renderAt(scale) {
    await loadFont();
    const { logos, failed } = await loadLogos();
    return { canvas: render(cfg, scale, { atlas, logos }), failed };
  }

  let pending = false;
  let running = false;
  async function drawLoop() {
    running = true;
    while (pending) {
      pending = false;
      await new Promise(requestAnimationFrame);
      const started = performance.now();
      try {
        const { canvas, failed } = await renderAt($("zoom").checked ? 1 : 0.5);
        preview.width = canvas.width;
        preview.height = canvas.height;
        const ctx = preview.getContext("2d");
        if (usesTexture(cfg)) drawBackdrop(ctx);
        ctx.drawImage(canvas, 0, 0);
        if ($("guides").checked && cfg.output.layout === "hero") drawGuides(ctx);
        const time = Math.round(performance.now() - started);
        const problems = [];
        if (failed.length) problems.push(`Logo failed to load: ${failed.join(", ")}`);
        const stretch = sideStretch();
        if (stretch) problems.push(`The side borders are drawn at ${stretch}% of their height`);
        if (storageProblem) {
          problems.push(`The settings are not saved: ${storageProblem}. Copy the config to keep it`);
        }
        status.textContent = [`Preview ${canvas.width}×${canvas.height}, ${time} ms`, ...problems].join(". ");
      } catch (error) {
        status.textContent = `Render failed: ${error.message}`;
      }
    }
    running = false;
  }

  // How much the grid squeezes or stretches the side strips of the frame, when it shows.
  function sideStretch() {
    if (!isHero(cfg)) return 0;
    const percent = Math.round(heroGeometry(cfg).sideStretch * 100);
    return Math.abs(percent - 100) > 25 ? percent : 0;
  }

  const exportSize = () => [OUT_W, isHero(cfg) ? heroGeometry(cfg).imageH : OUT_H];

  // Fills the preview with the texture at the size it has on the page next to the image.
  function drawBackdrop(ctx) {
    const texture = renderTexture(cfg, { atlas });
    const columnOnCanvas = (heroGeometry(cfg).w * ctx.canvas.width) / OUT_W;
    const side = (cfg.texture.size * columnOnCanvas) / PAGE_COLUMN;
    const pattern = ctx.createPattern(texture, "repeat");
    pattern.setTransform(new DOMMatrix().scale(side / texture.width));
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }

  // Marks the text column and the lower edge of the name, avatar and links in the preview.
  // The export does not include these lines.
  function drawGuides(ctx) {
    const scale = ctx.canvas.width / OUT_W;
    const g = heroGeometry(cfg);
    const left = g.x * scale;
    const right = (g.x + g.w) * scale;
    const text = g.textBottom * scale;
    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#d6336c";
    ctx.fillStyle = "#d6336c";
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    for (const x of [left, right]) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ctx.canvas.height);
    }
    ctx.moveTo(left, text);
    ctx.lineTo(right, text);
    ctx.stroke();
    ctx.font = `${28 * scale}px system-ui, sans-serif`;
    ctx.textBaseline = "bottom";
    ctx.fillText("Name, avatar and links end here", left + 16 * scale, text - 10 * scale);
    ctx.textBaseline = "top";
    ctx.fillText("Text column", left + 16 * scale, 16 * scale);
    ctx.restore();
  }

  function changed() {
    save();
    if (configBox && document.activeElement !== configBox) {
      configBox.value = JSON.stringify(cfg, null, 2);
    }
    const used = cfg.grid.cols * cfg.grid.rows;
    document.querySelectorAll(".tile").forEach((el, i) => el.classList.toggle("unused", i >= used));
    document.querySelectorAll("[data-when]").forEach((el) => {
      el.hidden = !el.when(cfg);
    });
    document.querySelectorAll("[data-note]").forEach((el) => {
      el.textContent = el.note(cfg);
    });
    $("export").textContent = `Export ${exportSize().join("×")}`;
    $("export-texture").hidden = !usesTexture(cfg);
    pending = true;
    if (!running && atlas) drawLoop();
  }

  function rangeInput(value, min, max, step, onInput) {
    const output = h("output", { textContent: value });
    const input = h("input", { type: "range", min, max, step, value });
    input.addEventListener("input", () => {
      output.textContent = input.value;
      onInput(Number(input.value));
    });
    return [input, output];
  }

  function buildField(field) {
    if (field.buttons) {
      const row = h("div", { className: "buttons", when: field.when });
      row.dataset.when = "";
      for (const [text, values] of Object.entries(field.buttons)) {
        const button = h("button", { textContent: text });
        button.addEventListener("click", () => {
          Object.assign(cfg.hero, values);
          buildControls();
          changed();
        });
        row.append(button);
      }
      return row;
    }
    if (field.note) {
      const note = h("pre", { className: "note", note: field.note, when: field.when });
      note.dataset.note = "";
      note.dataset.when = "";
      return note;
    }
    const value = get(field.path);
    const row = h("div", { className: "field" }, h("label", { textContent: field.label }));
    const commit = (next) => {
      set(field.path, next);
      changed();
    };
    if (field.options) {
      const select = h("select");
      for (const [key, text] of Object.entries(field.options)) select.append(new Option(text, key));
      select.value = String(value);
      const numeric = typeof value === "number";
      select.addEventListener("change", () => commit(numeric ? Number(select.value) : select.value));
      row.append(select);
    } else if (field.check) {
      const input = h("input", { type: "checkbox", checked: value });
      input.addEventListener("change", () => commit(input.checked));
      row.append(h("span", {}, input));
    } else if (field.color) {
      const input = h("input", { type: "color", value });
      input.addEventListener("input", () => commit(input.value));
      row.append(h("span", {}, input));
    } else if (field.list) {
      const id = `list-${field.path}`;
      const list = h("datalist", { id });
      for (const name of field.list) list.append(new Option(name));
      const input = h("input", { type: "text", value });
      input.setAttribute("list", id);
      input.addEventListener("change", () => commit(input.value.trim() || DEFAULTS.content.font));
      row.append(h("span", {}, input, list));
    } else {
      row.append(...rangeInput(value, field.min, field.max, field.step, commit));
    }
    if (field.when) {
      row.dataset.when = "";
      row.when = field.when;
    }
    return row;
  }

  function logoSelect(item, index) {
    const select = h("select");
    select.append(new Option("No logo", ""));
    for (const [id, logo] of Object.entries(allLogos())) select.append(new Option(logo.name, id));
    select.append(new Option("Upload a file…", UPLOAD));
    select.value = item.logo in allLogos() ? item.logo : "";
    select.addEventListener("change", () => {
      if (select.value === UPLOAD) {
        select.value = item.logo;
        uploadTarget = index;
        $("upload").click();
        return;
      }
      item.logo = select.value;
      changed();
    });
    return select;
  }

  function buildTiles(root) {
    const move = (from, to) => {
      if (to < 0 || to >= cfg.tiles.length) return;
      cfg.tiles.splice(to, 0, ...cfg.tiles.splice(from, 1));
      rebuildTiles();
    };
    cfg.tiles.forEach((item, i) => {
      const label = h("input", { type: "text", value: item.label, placeholder: "Label" });
      label.addEventListener("input", () => {
        item.label = label.value;
        changed();
      });
      const mode = h("select");
      for (const [key, text] of Object.entries(MODES)) mode.append(new Option(text, key));
      mode.value = item.mode;
      mode.addEventListener("change", () => {
        item.mode = mode.value;
        changed();
      });
      const button = (text, title, onClick) => {
        const el = h("button", { textContent: text, title });
        el.addEventListener("click", onClick);
        return el;
      };
      const actions = h(
        "div",
        { className: "tile-actions" },
        button("↑", "Move up", () => move(i, i - 1)),
        button("↓", "Move down", () => move(i, i + 1)),
        button("×", "Remove", () => {
          cfg.tiles.splice(i, 1);
          rebuildTiles();
        }),
      );
      const tune = h("details", {}, h("summary", { textContent: "Size and offset" }));
      const tuneField = (key, text, min, max, step) => {
        const [input, output] = rangeInput(item[key], min, max, step, (next) => {
          item[key] = next;
          changed();
        });
        tune.append(h("div", { className: "field" }, h("label", { textContent: text }), input, output));
      };
      tuneField("scale", "Logo scale", 0.4, 1.8, 0.02);
      tuneField("dx", "Logo offset X", -30, 30, 0.5);
      tuneField("dy", "Logo offset Y", -30, 30, 0.5);
      root.append(
        h(
          "div",
          { className: "tile" },
          h("div", { className: "tile-head" }, h("b", { textContent: i + 1 }), label, actions),
          h("div", { className: "tile-row" }, logoSelect(item, i), mode),
          tune,
        ),
      );
    });
    const add = h("button", { textContent: "Add a tile" });
    add.addEventListener("click", () => {
      cfg.tiles.push(tile("", "New tile", "mono"));
      rebuildTiles();
    });
    root.append(
      h("div", { className: "buttons" }, add),
      h("p", {
        className: "hint",
        textContent: "Tiles fill the grid row by row. Faded tiles are outside the grid.",
      }),
    );
  }

  function rebuildTiles() {
    const root = $("tiles-root");
    root.replaceChildren();
    buildTiles(root);
    changed();
  }

  function buildConfig(root) {
    configBox = h("textarea", { spellcheck: false });
    const button = (text, onClick) => {
      const el = h("button", { textContent: text });
      el.addEventListener("click", onClick);
      return el;
    };
    const apply = (raw) => {
      cfg = normalize(raw);
      buildControls();
      changed();
    };
    root.append(
      configBox,
      h(
        "div",
        { className: "buttons" },
        button("Copy", async () => {
          try {
            await navigator.clipboard.writeText(configBox.value);
            status.textContent = "Config copied";
          } catch {
            configBox.select();
            status.textContent = "Copy is blocked here. The config is selected, press Cmd+C";
          }
        }),
        button("Apply", () => {
          try {
            apply(JSON.parse(configBox.value));
          } catch (error) {
            status.textContent = `Config is not valid JSON: ${error.message}`;
          }
        }),
        button("Reset to defaults", () => apply(null)),
      ),
    );
  }

  function buildControls() {
    const root = $("controls");
    root.replaceChildren();
    for (const section of SECTIONS) {
      const body = h("div", { id: section.build === buildTiles ? "tiles-root" : "" });
      if (section.build) section.build(body);
      else body.append(...section.fields.map(buildField));
      if (section.hint) body.append(h("p", { className: "hint", textContent: section.hint }));
      const details = h(
        "details",
        { open: openSections.has(section.title) },
        h("summary", { textContent: section.title }),
        body,
      );
      details.addEventListener("toggle", () => {
        if (details.open) openSections.add(section.title);
        else openSections.delete(section.title);
      });
      root.append(details);
    }
  }

  // A canvas draws an SVG at the size its width and height give, so an uploaded SVG gets
  // a large explicit size. `currentColor` has no page to take a colour from and becomes black.
  function normalizeSvg(text) {
    const doc = new DOMParser().parseFromString(text, "image/svg+xml");
    const svg = doc.documentElement;
    if (svg.nodeName !== "svg") throw new Error("it is not a valid SVG");
    const viewBox = (svg.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
    let width = parseFloat(svg.getAttribute("width"));
    let height = parseFloat(svg.getAttribute("height"));
    if (viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0) {
      [, , width, height] = viewBox;
    } else if (width > 0 && height > 0) {
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    } else {
      throw new Error("the SVG has no viewBox and no size");
    }
    const scale = 1024 / Math.max(width, height);
    svg.setAttribute("width", Math.round(width * scale));
    svg.setAttribute("height", Math.round(height * scale));
    return new XMLSerializer().serializeToString(doc).replaceAll("currentColor", "#000");
  }

  async function readLogo(file) {
    if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) {
      const svg = normalizeSvg(await file.text());
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("the file could not be read"));
      reader.readAsDataURL(file);
    });
  }

  async function download(canvas, name, png) {
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, png ? "image/png" : "image/jpeg", cfg.output.quality),
    );
    if (!blob) throw new Error("the browser returned no image data");
    const link = h("a", { href: URL.createObjectURL(blob), download: `${name}.${png ? "png" : "jpg"}` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 20000);
    const size = (blob.size / 1048576).toFixed(2);
    status.textContent = `Exported ${link.download}: ${canvas.width}×${canvas.height}, ${size} MB`;
    return blob;
  }

  async function exportImage() {
    status.textContent = "Rendering the full-size image…";
    await new Promise((resolve) => setTimeout(resolve, 30));
    try {
      const { canvas } = await renderAt(1);
      return await download(canvas, "bg", isPng(cfg));
    } catch (error) {
      status.textContent = `Export failed: ${error.message}`;
      return null;
    }
  }

  async function exportTexture() {
    try {
      return await download(renderTexture(cfg, { atlas }), "bg-texture", false);
    } catch (error) {
      status.textContent = `Export failed: ${error.message}`;
      return null;
    }
  }

  $("export").addEventListener("click", exportImage);
  $("export-texture").addEventListener("click", exportTexture);
  $("guides").addEventListener("change", changed);
  $("zoom").addEventListener("change", () => {
    viewport.classList.toggle("zoomed", $("zoom").checked);
    changed();
  });
  const compare = $("compare");
  compare.addEventListener("pointerdown", () => viewport.classList.add("comparing"));
  for (const type of ["pointerup", "pointerleave", "pointercancel"]) {
    compare.addEventListener(type, () => viewport.classList.remove("comparing"));
  }
  $("upload").addEventListener("change", (event) => {
    const [file] = event.target.files;
    const target = cfg.tiles[uploadTarget];
    event.target.value = "";
    if (!file || !target) return;
    readLogo(file).then(
      (url) => {
        const id = `custom-${Date.now()}`;
        cfg.customLogos[id] = { name: file.name, url };
        target.logo = id;
        rebuildTiles();
      },
      (error) => {
        status.textContent = `Could not use ${file.name}: ${error.message}`;
      },
    );
  });

  window.azulejoApp = {
    config: () => cfg,
    exportImage,
    exportTexture,
    renderAt,
    texture: () => renderTexture(cfg, { atlas }),
  };

  buildControls();
  changed();
  $("source").src = window.AZ_ASSETS.source;
  Promise.all(["clean", "bare", "frame"].map((name) => loadImage(window.AZ_ASSETS.atlas[name])))
    .then(([clean, bare, frame]) => {
      atlas = { clean, bare, frame };
      changed();
    })
    .catch(() => {
      status.textContent = "The tile textures failed to load. Run `pnpm build` again.";
    });
})();
