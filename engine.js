"use strict";
// Rendering engine. All geometry is in the units of the source image (1536x1024).
// The texture atlases are 1.875x upscales of it, and `k` converts source units to canvas pixels.
(() => {
  const SRC_W = 1536;
  const SRC_H = 1024;
  const OUT_W = 2880;
  const OUT_H = 1844;
  const ATLAS_SCALE = 1.875;
  // Tile seams measured in the source image.
  const XS = [0, 86, 367, 634, 904, 1171, 1445, 1536];
  const YS = [0, 189, 528, 836, 1024];
  const INNER = { x: XS[1], y: YS[1], w: XS[6] - XS[1], h: YS[3] - YS[1] };
  // Thickness of the ornamental frame around the inner tiles.
  const FRAME = { left: XS[1], right: SRC_W - XS[6], top: YS[1], bottom: SRC_H - YS[3] };
  // Every corner ornament fits in a square of this size at its tile corner.
  const CORNER = 100;
  // The shading at the edge of a bare tile ends within this distance from the edge.
  const EDGE = 36;
  // The ornament of a side border narrows to a thin stem at these distances from its top,
  // above and below the flower in the middle.
  const SIDE_NECKS = [244, 403];
  // A side border is squeezed to this share of its length at most. A shorter side shows a
  // part of the ornament.
  const MIN_SIDE_SCALE = 0.75;
  // Unpainted glaze colour. Paint colours are stored as the share of this colour they let through.
  const CREAM = [250, 233, 205];

  const SOURCE_TILES = [];
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 5; c++) {
      SOURCE_TILES.push({
        x: XS[c + 1],
        y: YS[r + 1],
        w: XS[c + 2] - XS[c + 1],
        h: YS[r + 2] - YS[r + 1],
      });
    }
  }

  // The hero layout sizes the corner ornaments and the paint effects from this width.
  const TILE_W = INNER.w / 5;

  const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
  const smoothstep = (a, b, v) => {
    const t = clamp((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const hexToRgb = (hex) => {
    const n = parseInt(hex.replace("#", ""), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };

  function makeCanvas(w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w));
    canvas.height = Math.max(1, Math.round(h));
    return canvas;
  }

  function hash2(x, y, seed) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function valueNoise(x, y, seed) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = hash2(xi, yi, seed);
    const b = hash2(xi + 1, yi, seed);
    const c = hash2(xi, yi + 1, seed);
    const d = hash2(xi + 1, yi + 1, seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  function cellRects(cfg) {
    const { cols, rows, frame } = cfg.grid;
    if (frame && cols === 5 && rows === 2) return SOURCE_TILES.map((t) => ({ ...t, native: true }));
    const area = frame ? INNER : { x: 0, y: 0, w: SRC_W, h: SRC_H };
    const cells = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x0 = area.x + (area.w * c) / cols;
        const y0 = area.y + (area.h * r) / rows;
        cells.push({ x: x0, y: y0, w: area.w / cols, h: area.h / rows, native: false });
      }
    }
    return cells;
  }

  const toPixels = (cell, k, ky) => {
    const x0 = Math.round(cell.x * k);
    const y0 = Math.round(cell.y * ky);
    const x1 = Math.round((cell.x + cell.w) * k);
    const y1 = Math.round((cell.y + cell.h) * ky);
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  };

  // Draws a source tile into a cell of another size. The corners keep their shape,
  // and the plain glaze between them stretches. A `plain` tile has no corner ornaments, so
  // only the shading at its edge keeps its size, also in a cell much smaller than the tile.
  function nineSlice(ctx, img, s, d, k, plain = false) {
    const a = ATLAS_SCALE;
    const f = plain ? 1 : Math.min(d.w / (s.w * k), d.h / (s.h * k));
    const corner = plain ? Math.min(EDGE, d.w / (3 * k), d.h / (3 * k)) : CORNER;
    const dc = Math.round(corner * f * k);
    const sxs = [s.x, s.x + corner, s.x + s.w - corner, s.x + s.w];
    const sys = [s.y, s.y + corner, s.y + s.h - corner, s.y + s.h];
    const dxs = [d.x0, d.x0 + dc, d.x1 - dc, d.x1];
    const dys = [d.y0, d.y0 + dc, d.y1 - dc, d.y1];
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 3; i++) {
        const dw = dxs[i + 1] - dxs[i];
        const dh = dys[j + 1] - dys[j];
        if (dw <= 0 || dh <= 0) continue;
        ctx.drawImage(
          img,
          sxs[i] * a,
          sys[j] * a,
          (sxs[i + 1] - sxs[i]) * a,
          (sys[j + 1] - sys[j]) * a,
          dxs[i],
          dys[j],
          dw,
          dh,
        );
      }
    }
  }

  // What a side border shows on a side `length` source units long: the pieces of its ornament,
  // counted from its top, and their scale along the side. A side close to the source length
  // gets the whole ornament. A shorter side loses the flower, and the two scrolls meet at
  // their stems. An even shorter side shows the flower alone at its own size.
  function sideLayout(length) {
    const [above, below] = SIDE_NECKS;
    const scrolls = INNER.h - (below - above);
    if (length >= INNER.h * MIN_SIDE_SCALE) {
      return { part: "whole", pieces: [[0, INNER.h]], scale: length / INNER.h };
    }
    if (length >= scrolls * MIN_SIDE_SCALE) {
      return {
        part: "scrolls",
        pieces: [
          [0, above],
          [below, INNER.h],
        ],
        scale: length / scrolls,
      };
    }
    return {
      part: "flower",
      pieces: [[above, below]],
      scale: Math.min(1, length / (below - above)),
    };
  }

  // Draws the paint of one side border between `y0` and `y1`. `sx` and `sw` select the side
  // strip in the paint layer, and `unit` is the number of pixels for one source unit.
  function drawSide(ctx, layer, side, sx, sw, dx, dw, y0, y1, unit) {
    const a = ATLAS_SCALE;
    const step = side.scale * unit;
    const total = side.pieces.reduce((sum, [from, to]) => sum + (to - from) * step, 0);
    const start = y0 + (y1 - y0 - total) / 2;
    let at = start;
    for (const [from, to] of side.pieces) {
      const next = at + (to - from) * step;
      const top = Math.round(at);
      ctx.drawImage(
        layer,
        sx * a,
        (YS[1] + from) * a,
        sw * a,
        (to - from) * a,
        dx,
        top,
        dw,
        Math.round(next) - top,
      );
      at = next;
    }
    if (side.part !== "flower") return;
    // The stems of a lone flower end in the open, so they thin out.
    const fade = 14 * step;
    for (const [edge, direction] of [
      [Math.round(start), 1],
      [Math.round(at), -1],
    ]) {
      const gradient = ctx.createLinearGradient(0, edge, 0, edge + direction * fade);
      gradient.addColorStop(0, "#fff");
      gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(dx, Math.min(edge, edge + direction * fade), dw, fade);
    }
  }

  // The tiles of the frame between `outer` and `inner`. A corner and the piece of the top or
  // bottom strip next to it are one tile, so every seam of these strips continues a seam
  // between two columns. The side strips have one tile for each row.
  function frameCells(outer, inner, colSeams, rowSeams) {
    const xs = [outer.x0, ...colSeams, outer.x1];
    const ys = [inner.y0, ...rowSeams, inner.y1];
    const cells = [];
    for (let i = 0; i < xs.length - 1; i++) {
      cells.push([xs[i], outer.y0, xs[i + 1], inner.y0], [xs[i], inner.y1, xs[i + 1], outer.y1]);
    }
    for (let j = 0; j < ys.length - 1; j++) {
      cells.push([outer.x0, ys[j], inner.x0, ys[j + 1]], [inner.x1, ys[j], outer.x1, ys[j + 1]]);
    }
    return cells;
  }

  // Draws the frame of the source image between the `outer` and `inner` rectangles. The
  // source has five columns and two rows, so this only fits that grid: every frame tile maps
  // to its own piece between the seams of the grid.
  function drawSourceFrame(ctx, img, outer, inner, colSeams, rowSeams) {
    const a = ATLAS_SCALE;
    const dx = [outer.x0, inner.x0, ...colSeams, inner.x1, outer.x1];
    const dy = [outer.y0, inner.y0, ...rowSeams, inner.y1, outer.y1];
    for (let j = 0; j < YS.length - 1; j++) {
      for (let i = 0; i < XS.length - 1; i++) {
        const tileArea = i > 0 && i < XS.length - 2 && j > 0 && j < YS.length - 2;
        if (tileArea) continue;
        ctx.drawImage(
          img,
          XS[i] * a,
          YS[j] * a,
          (XS[i + 1] - XS[i]) * a,
          (YS[j + 1] - YS[j]) * a,
          dx[i],
          dy[j],
          dx[i + 1] - dx[i],
          dy[j + 1] - dy[j],
        );
      }
    }
  }

  // Draws the frame for a grid the source frame does not fit: blank tiles first, then the
  // paint of the source frame. The paint is a layer of its own without tile seams, so the
  // tiles below it follow the columns and rows of the grid. Paint is thin at the edge of a
  // tile, so a pale line crosses the ornament at every seam. The top and bottom borders keep
  // their size, and `sideLayout` fits the side borders to the height of the grid.
  function drawGridFrame(ctx, atlas, outer, inner, colSeams, rowSeams, k, seed) {
    const a = ATLAS_SCALE;
    const cells = frameCells(outer, inner, colSeams, rowSeams);
    cells.forEach(([x0, y0, x1, y1], i) => {
      const pick = Math.floor(hash2(i, seed, 211) * SOURCE_TILES.length);
      const d = { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
      nineSlice(ctx, atlas.bare, SOURCE_TILES[pick], d, k, true);
    });

    const paint = makeCanvas(outer.x1 - outer.x0, outer.y1 - outer.y0);
    const paintCtx = paint.getContext("2d");
    paintCtx.imageSmoothingQuality = "high";
    paintCtx.fillStyle = "#fff";
    paintCtx.fillRect(0, 0, paint.width, paint.height);
    paintCtx.translate(-outer.x0, -outer.y0);
    const sx = [XS[0], XS[1], XS[6], XS[7]];
    const sy = [YS[0], YS[1], YS[3], YS[4]];
    const dx = [outer.x0, inner.x0, inner.x1, outer.x1];
    const dy = [outer.y0, inner.y0, inner.y1, outer.y1];
    for (const j of [0, 2]) {
      for (let i = 0; i < 3; i++) {
        paintCtx.drawImage(
          atlas.frame,
          sx[i] * a,
          sy[j] * a,
          (sx[i + 1] - sx[i]) * a,
          (sy[j + 1] - sy[j]) * a,
          dx[i],
          dy[j],
          dx[i + 1] - dx[i],
          dy[j + 1] - dy[j],
        );
      }
    }
    const unit = (inner.x0 - outer.x0) / FRAME.left;
    const side = sideLayout((inner.y1 - inner.y0) / unit);
    for (const i of [0, 2]) {
      const sw = sx[i + 1] - sx[i];
      drawSide(paintCtx, atlas.frame, side, sx[i], sw, dx[i], dx[i + 1] - dx[i], dy[1], dy[2], unit);
    }
    paintCtx.strokeStyle = "rgba(255, 255, 255, 0.8)";
    paintCtx.lineWidth = Math.max(1, 1.5 * k);
    paintCtx.beginPath();
    for (const [x0, y0, x1, y1] of cells) paintCtx.rect(x0, y0, x1 - x0, y1 - y0);
    paintCtx.stroke();
    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(paint, outer.x0, outer.y0);
    ctx.globalCompositeOperation = "source-over";
  }

  function drawBase(ctx, k, ky, cfg, atlas, cells) {
    const a = ATLAS_SCALE;
    const tileAtlas = cfg.grid.corners ? atlas.clean : atlas.bare;
    const rects = cells.map((cell) => toPixels(cell, k, ky));
    cells.forEach((cell, i) => {
      const d = rects[i];
      if (cell.native) {
        ctx.drawImage(tileAtlas, cell.x * a, cell.y * a, cell.w * a, cell.h * a, d.x0, d.y0, d.w, d.h);
        return;
      }
      const pick = Math.floor(hash2(i, cfg.paint.seed, 77) * SOURCE_TILES.length);
      nineSlice(ctx, tileAtlas, SOURCE_TILES[pick], d, k);
    });
    if (!cfg.grid.frame) return rects;
    const { cols, rows } = cfg.grid;
    const outer = { x0: 0, y0: 0, x1: ctx.canvas.width, y1: ctx.canvas.height };
    const inner = toPixels(INNER, k, ky);
    const colSeams = rects.slice(1, cols).map((d) => d.x0);
    const rowSeams = [];
    for (let r = 1; r < rows; r++) rowSeams.push(rects[r * cols].y0);
    if (cols === 5 && rows === 2) {
      drawSourceFrame(ctx, atlas.clean, outer, inner, colSeams, rowSeams);
    } else {
      drawGridFrame(ctx, atlas, outer, inner, colSeams, rowSeams, k, cfg.paint.seed);
    }
    return rects;
  }

  const trims = new WeakMap();
  // Finds the painted area of a logo, so transparent padding in the file does not shrink it.
  function trimBox(img) {
    if (trims.has(img)) return trims.get(img);
    const ratio = img.naturalWidth / img.naturalHeight || 1;
    const w = ratio >= 1 ? 256 : Math.round(256 * ratio);
    const h = ratio >= 1 ? Math.round(256 / ratio) : 256;
    const canvas = makeCanvas(w, h);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    let x0 = w;
    let y0 = h;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] < 8) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    const box =
      x1 < 0
        ? { x: 0, y: 0, w: 1, h: 1 }
        : { x: x0 / w, y: y0 / h, w: (x1 + 1 - x0) / w, h: (y1 + 1 - y0) / h };
    trims.set(img, box);
    return box;
  }

  // Repaints a logo in the tile palette. `mono` uses one colour, `tonal` maps brightness
  // to dark and light blue, `accent` also turns warm hues yellow, `original` keeps the logo as is.
  function tintLogo(img, w, h, mode, paint) {
    const canvas = makeCanvas(w, h);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const box = trimBox(img);
    const iw = img.naturalWidth || 1024;
    const ih = img.naturalHeight || 1024;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, box.x * iw, box.y * ih, box.w * iw, box.h * ih, 0, 0, canvas.width, canvas.height);
    if (mode === "original") return canvas;
    const dark = hexToRgb(paint.logo);
    const light = hexToRgb(paint.logoLight);
    const accent = hexToRgb(paint.accent);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = image.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const chroma = (max - min) / 255;
      // White parts of a logo stand for paper, so the glaze shows through them.
      const white = smoothstep(0.86, 0.97, lum) * (1 - smoothstep(0.08, 0.2, chroma));
      d[i + 3] *= 1 - white;
      let out = dark;
      let t = 0;
      if (mode !== "mono") {
        t = clamp(Math.pow(max / 255, 0.9) * 1.05);
        if (mode === "accent" && chroma > 0.22) {
          let hue = 0;
          if (max === r) hue = ((g - b) / (max - min)) * 60;
          else if (max === g) hue = ((b - r) / (max - min)) * 60 + 120;
          else hue = ((r - g) / (max - min)) * 60 + 240;
          if (hue < 0) hue += 360;
          if (hue < 78 || hue > 345) {
            out = accent;
            t = -1;
          }
        }
      }
      if (t < 0) {
        const shade = 0.82 + 0.18 * lum;
        d[i] = out[0] * shade;
        d[i + 1] = out[1] * shade;
        d[i + 2] = out[2] * shade;
      } else {
        d[i] = dark[0] + (light[0] - dark[0]) * t;
        d[i + 1] = dark[1] + (light[1] - dark[1]) * t;
        d[i + 2] = dark[2] + (light[2] - dark[2]) * t;
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }

  function wrapLabel(ctx, text, maxW) {
    const lines = [];
    for (const part of text.split("|")) {
      const single = part.trim();
      if (!single) continue;
      const width = ctx.measureText(single).width;
      // A label that is only a little too wide shrinks later. A much wider label wraps.
      if (width * 0.8 <= maxW) {
        lines.push(single);
        continue;
      }
      let line = "";
      for (const word of single.split(/(?<=[\s-])/)) {
        if (line && ctx.measureText((line + word).trimEnd()).width > maxW) {
          lines.push(line.trimEnd());
          line = word;
        } else {
          line += word;
        }
      }
      if (line.trim()) lines.push(line.trimEnd());
    }
    return lines;
  }

  function fontSpec(content, size) {
    const style = content.italic ? "italic " : "";
    return `${style}${content.weight} ${size}px "${content.font}", "Avenir Next", system-ui, sans-serif`;
  }

  function drawTileInk(ctx, d, tile, cfg, logos, k) {
    const { content, paint } = cfg;
    const img = logos[tile.logo];
    if (img) {
      const trim = trimBox(img);
      const ratio = (img.naturalWidth * trim.w) / (img.naturalHeight * trim.h) || 1;
      const box = (content.logoBox / 100) * Math.min(d.w, d.h) * (tile.scale ?? 1);
      // Wide and tall logos get the same area as a square one, so tiles look equally filled.
      let w = box * Math.sqrt(ratio);
      let h = box / Math.sqrt(ratio);
      const fit = Math.min(1, (d.w * 0.8 * (tile.scale ?? 1)) / w);
      w *= fit;
      h *= fit;
      const cx = d.x0 + d.w * (0.5 + (tile.dx ?? 0) / 100);
      const cy = d.y0 + d.h * ((content.logoY + (tile.dy ?? 0)) / 100);
      const tinted = tintLogo(img, w, h, tile.mode ?? "mono", paint);
      ctx.drawImage(tinted, Math.round(cx - w / 2), Math.round(cy - h / 2));
    }
    if (tile.label) {
      let size = (content.labelSize / 100) * Math.min(d.w, d.h);
      ctx.font = fontSpec(content, size);
      if ("letterSpacing" in ctx) ctx.letterSpacing = `${(content.tracking ?? 0) * size * 0.01}px`;
      const maxW = d.w * 0.84;
      const lines = wrapLabel(ctx, tile.label, maxW);
      const widest = Math.max(...lines.map((line) => ctx.measureText(line).width), 1);
      if (widest > maxW) {
        size *= maxW / widest;
        ctx.font = fontSpec(content, size);
      }
      ctx.fillStyle = paint.label;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const lineHeight = size * 1.16;
      const cy = d.y0 + d.h * (content.labelY / 100) - ((lines.length - 1) * lineHeight) / 2;
      lines.forEach((line, i) => ctx.fillText(line, d.x0 + d.w / 2, cy + i * lineHeight));
    }
  }

  function blurAlpha(data, w, h, radius) {
    let a = new Float32Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = data[i * 4 + 3] / 255;
    let b = new Float32Array(w * h);
    const span = 2 * radius + 1;
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < h; y++) {
        let sum = 0;
        const row = y * w;
        for (let x = -radius; x <= radius; x++) sum += a[row + clamp(x, 0, w - 1)];
        for (let x = 0; x < w; x++) {
          b[row + x] = sum / span;
          sum += a[row + Math.min(x + radius + 1, w - 1)] - a[row + Math.max(x - radius, 0)];
        }
      }
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let y = -radius; y <= radius; y++) sum += b[clamp(y, 0, h - 1) * w + x];
        for (let y = 0; y < h; y++) {
          a[y * w + x] = sum / span;
          sum += b[Math.min(y + radius + 1, h - 1) * w + x] - b[Math.max(y - radius, 0) * w + x];
        }
      }
    }
    return a;
  }

  // Turns flat vector ink into hand-painted glaze: wobbly edges, uneven wash,
  // pigment that pools at the edge of a stroke, worn specks and glaze highlights.
  function paintFilter(inkCtx, baseCtx, d, cfg, k, index) {
    const { w, h } = d;
    if (w <= 0 || h <= 0) return;
    const src = inkCtx.getImageData(d.x0, d.y0, w, h).data;
    const base = baseCtx.getImageData(d.x0, d.y0, w, h).data;
    const out = new ImageData(w, h);
    const o = out.data;
    const p = cfg.paint;
    const seed = Math.round(p.seed) * 1013 + index * 7919;
    const soft = blurAlpha(src, w, h, Math.max(1, Math.round(2.4 * k)));
    const amp = p.wobble * k * 1.7;
    const fWobble = 1 / (20 * k);
    const fFine = 1 / (6 * k);
    const fWash = 1 / (80 * k);
    const fWear = 1 / (4.5 * k);
    const wearEdge = 1 - p.wear * 0.5;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = d.x0 + x;
        const v = d.y0 + y;
        const ox =
          (valueNoise(u * fWobble, v * fWobble, seed) - 0.5) * 2 * amp +
          (valueNoise(u * fFine, v * fFine, seed + 11) - 0.5) * 0.7 * amp;
        const oy =
          (valueNoise(u * fWobble, v * fWobble, seed + 31) - 0.5) * 2 * amp +
          (valueNoise(u * fFine, v * fFine, seed + 43) - 0.5) * 0.7 * amp;
        const sx = clamp(x + ox, 0, w - 1.001);
        const sy = clamp(y + oy, 0, h - 1.001);
        const x0 = Math.floor(sx);
        const y0 = Math.floor(sy);
        const tx = sx - x0;
        const ty = sy - y0;
        const i00 = (y0 * w + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + w * 4;
        const i11 = i01 + 4;
        const w00 = (1 - tx) * (1 - ty) * src[i00 + 3];
        const w10 = tx * (1 - ty) * src[i10 + 3];
        const w01 = (1 - tx) * ty * src[i01 + 3];
        const w11 = tx * ty * src[i11 + 3];
        const total = w00 + w10 + w01 + w11;
        if (total < 1) continue;
        let alpha = total / 255;
        const r = (src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11) / total;
        const g =
          (src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11) /
          total;
        const b =
          (src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11) /
          total;

        let density = 1 + p.wash * (valueNoise(u * fWash, v * fWash, seed + 57) - 0.5) * 1.8;
        const inside = soft[Math.round(sy) * w + Math.round(sx)];
        density *= 1 - 0.18 * p.rim + p.rim * 1.5 * Math.max(0, 1 - inside);
        if (p.wear > 0) {
          const speck = valueNoise(u * fWear, v * fWear, seed + 91);
          alpha *= 1 - smoothstep(wearEdge, wearEdge + 0.07, speck) * 0.8;
        }
        if (p.grain > 0) alpha *= 1 - p.grain * hash2(u, v, seed + 5);
        if (p.gloss > 0) {
          const j = (y * w + x) * 4;
          const lum = 0.299 * base[j] + 0.587 * base[j + 1] + 0.114 * base[j + 2];
          alpha *= 1 - p.gloss * clamp((lum - 236) / 14);
        }
        const q = (y * w + x) * 4;
        o[q] = 255 * Math.pow(clamp(r / CREAM[0], 0.02, 1), density);
        o[q + 1] = 255 * Math.pow(clamp(g / CREAM[1], 0.02, 1), density);
        o[q + 2] = 255 * Math.pow(clamp(b / CREAM[2], 0.02, 1), density);
        o[q + 3] = 255 * clamp(alpha * p.opacity);
      }
    }
    inkCtx.putImageData(out, d.x0, d.y0);
  }

  function compose(panel, cfg, scale) {
    const W = Math.round(OUT_W * scale);
    const H = Math.round(OUT_H * scale);
    const out = makeCanvas(W, H);
    const ctx = out.getContext("2d");
    const o = cfg.output;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = o.pageColor;
    ctx.fillRect(0, 0, W, H);
    if (o.layout === "stretch") {
      ctx.drawImage(panel, 0, 0);
    } else if (o.layout === "crop") {
      const ph = (W * SRC_H) / SRC_W;
      ctx.drawImage(panel, 0, ((H - ph) * o.cropY) / 100, W, ph);
    } else {
      const pw = (W * o.panelWidth) / 100;
      const ph = (pw * SRC_H) / SRC_W;
      const x = (W - pw) / 2;
      const y = ((H - ph) * o.panelY) / 100;
      if (o.shadow > 0) {
        ctx.save();
        ctx.shadowColor = `rgba(70, 45, 10, ${o.shadow})`;
        ctx.shadowBlur = 70 * scale;
        ctx.shadowOffsetY = 24 * scale;
        ctx.fillRect(x, y, pw, ph);
        ctx.restore();
      }
      ctx.drawImage(panel, x, y, pw, ph);
    }
    if (o.fade > 0 && o.fadeStrength > 0) {
      const [r, g, b] = hexToRgb(o.pageColor);
      const end = (H * o.fade) / 100;
      const gradient = ctx.createLinearGradient(0, 0, 0, end);
      gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${o.fadeStrength})`);
      gradient.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${o.fadeStrength * 0.85})`);
      gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, W, end);
    }
    return out;
  }

  // Paints the logos and labels of the config tiles onto `rects`, one tile for each rect.
  function paintTiles(baseCtx, rects, cfg, logos, k) {
    const ink = makeCanvas(baseCtx.canvas.width, baseCtx.canvas.height);
    const inkCtx = ink.getContext("2d", { willReadFrequently: true });
    inkCtx.imageSmoothingQuality = "high";
    rects.forEach((d, i) => {
      const tile = cfg.tiles[i];
      if (!tile || (!tile.label && !logos[tile.logo])) return;
      inkCtx.save();
      inkCtx.beginPath();
      inkCtx.rect(d.x0, d.y0, d.w, d.h);
      inkCtx.clip();
      drawTileInk(inkCtx, d, tile, cfg, logos, k);
      inkCtx.restore();
      paintFilter(inkCtx, baseCtx, d, cfg, k, i);
    });
    baseCtx.globalCompositeOperation = "multiply";
    baseCtx.drawImage(ink, 0, 0);
    baseCtx.globalCompositeOperation = "source-over";
  }

  // The site draws a hero background wider than the text column. `side` percent of the column
  // width sticks out on each side, and `top` percent of it lies behind the name, avatar and
  // links. Every percentage here is a share of the column width, as in the `bg_offset` CSS.
  // The result is in pixels of the 2880 wide export: `x` and `w` are the text column, `panel` is
  // the frame with the tiles inside it, and `grid` is the tiles alone.
  // `frameOut` moves the frame out of the column. At 0 the outer edge of the frame lies on the
  // column edge. At 100 the tiles fill the column and the whole frame sticks out.
  function heroGeometry(cfg) {
    const { side, top, gap, tileRatio, below, frameOut } = cfg.hero;
    const { cols, rows } = cfg.grid;
    const w = OUT_W / (1 + (2 * side) / 100);
    const x = (OUT_W - w) / 2;
    const out = frameOut / 100;
    // Export pixels for one unit of the source frame. The frame keeps its proportions to the
    // width of the grid, whatever the number of columns is.
    const s = w / (INNER.w + (1 - out) * (FRAME.left + FRAME.right));
    const cellW = (INNER.w * s) / cols;
    const cellH = (cellW * tileRatio) / 100;
    const border = sideLayout((cellH * rows) / s);
    const panel = {
      x: x - out * FRAME.left * s,
      y: (w * (top + gap)) / 100,
      w: SRC_W * s,
      h: (FRAME.top + FRAME.bottom) * s + cellH * rows,
    };
    return {
      x,
      w,
      panel,
      grid: { x: panel.x + FRAME.left * s, y: panel.y + FRAME.top * s, w: INNER.w * s, h: cellH * rows },
      cellW,
      cellH,
      sideStretch: border.scale,
      // The frame of the source image fits five columns and two rows, while its side borders
      // keep most of their length.
      sourceFrame: cols === 5 && rows === 2 && border.part === "whole",
      textBottom: (w * top) / 100,
      imageH: Math.round(panel.y + panel.h + (w * below) / 100),
    };
  }

  // Erases everything outside `keep`. Each side fades out over its own length with an eased
  // curve, so the tiles dissolve into the layer below without a visible edge.
  function fadeAround(ctx, keep, fade) {
    const { width, height } = ctx.canvas;
    const sides = [
      [keep.x0, -1, fade.side, true],
      [keep.x1, 1, fade.side, true],
      [keep.y0, -1, fade.top, false],
      [keep.y1, 1, fade.bottom, false],
    ];
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    for (const [edge, direction, length, horizontal] of sides) {
      const far = edge + direction * length;
      const border = direction < 0 ? 0 : horizontal ? width : height;
      const fill = (a, b) => {
        const from = Math.min(a, b);
        const size = Math.abs(a - b);
        if (horizontal) ctx.fillRect(from, 0, size, height);
        else ctx.fillRect(0, from, width, size);
      };
      ctx.fillStyle = "#000";
      if ((border - far) * direction > 0) fill(far, border);
      if (length <= 0) continue;
      const gradient = horizontal
        ? ctx.createLinearGradient(far, 0, edge, 0)
        : ctx.createLinearGradient(0, far, 0, edge);
      for (let i = 0; i <= 10; i++) {
        gradient.addColorStop(i / 10, `rgba(0, 0, 0, ${1 - smoothstep(0, 1, i / 10)})`);
      }
      ctx.fillStyle = gradient;
      fill(far, edge);
    }
    ctx.restore();
  }

  // Seam positions of the wall along one axis. `panelSeams` are the seams of the panel, from
  // its first edge to its last. Blank tiles continue on both sides at `pitch` up to the image
  // edge. Returns the positions and the index of the first panel seam.
  function wallSeams(panelSeams, pitch, limit) {
    const before = [];
    for (let v = panelSeams[0] - pitch; v > -pitch; v -= pitch) before.unshift(v);
    const after = [];
    for (let v = panelSeams.at(-1) + pitch; v < limit + pitch; v += pitch) after.push(v);
    return { list: [...before, ...panelSeams, ...after], first: before.length };
  }

  // A wall of tiles with a framed panel in it. The panel is the ornamental frame of the
  // source image with the logo tiles inside. The tiles around the panel are blank, continue
  // the seams of the frame and fade out. They fade into the page colour, or into transparency
  // when the site draws a texture below the image.
  function renderHero(cfg, scale, assets) {
    const g = heroGeometry(cfg);
    const W = Math.round(OUT_W * scale);
    const H = Math.round(g.imageH * scale);
    const { cols, rows } = cfg.grid;
    const k = (g.cellW * scale) / TILE_W;
    const px = (v) => Math.round(v * scale);
    const box = (r) => ({ x0: px(r.x), y0: px(r.y), x1: px(r.x + r.w), y1: px(r.y + r.h) });
    const keep = box(g.panel);
    const grid = box(g.grid);
    const colSeams = [];
    for (let c = 1; c < cols; c++) colSeams.push(px(g.grid.x + c * g.cellW));
    const rowSeams = [];
    for (let r = 1; r < rows; r++) rowSeams.push(px(g.grid.y + r * g.cellH));
    const share = (length, percent) => Math.max(0, Math.round((length * percent) / 100));
    const fade = {
      side: share(Math.min(keep.x0, W - keep.x1), cfg.hero.fadeSide),
      top: share(keep.y0, cfg.hero.fadeTop),
      bottom: share(H - keep.y1, cfg.hero.fadeBottom),
    };

    const wall = makeCanvas(W, H);
    const wallCtx = wall.getContext("2d", { willReadFrequently: true });
    wallCtx.imageSmoothingQuality = "high";
    const tileAtlas = cfg.grid.corners ? assets.atlas.clean : assets.atlas.bare;
    const outerAtlas = cfg.hero.outerCorners ? tileAtlas : assets.atlas.bare;
    const blank = (img, x0, y0, x1, y1, i, j) => {
      const pick = Math.floor(hash2(i, j, cfg.paint.seed) * SOURCE_TILES.length);
      const d = { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
      nineSlice(wallCtx, img, SOURCE_TILES[pick], d, k, img === assets.atlas.bare);
      return d;
    };
    // The corner tiles of the frame are as wide as the side strip and the first column
    // together, so the wall above and below the panel has no seam at the edge of the grid.
    const xs = wallSeams([keep.x0, ...colSeams, keep.x1], g.cellW * scale, W);
    const ys = wallSeams([keep.y0, grid.y0, ...rowSeams, grid.y1, keep.y1], g.cellH * scale, H);
    for (let j = 0; j < ys.list.length - 1; j++) {
      for (let i = 0; i < xs.list.length - 1; i++) {
        const inPanel =
          i >= xs.first && i < xs.first + cols && j >= ys.first && j < ys.first + rows + 2;
        if (inPanel) continue;
        const [x0, x1] = [xs.list[i], xs.list[i + 1]].map(Math.round);
        const [y0, y1] = [ys.list[j], ys.list[j + 1]].map(Math.round);
        blank(outerAtlas, x0, y0, x1, y1, i - xs.first, j - ys.first);
      }
    }
    const gridXs = [grid.x0, ...colSeams, grid.x1];
    const gridYs = [grid.y0, ...rowSeams, grid.y1];
    const rects = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const d = [gridXs[c], gridYs[r], gridXs[c + 1], gridYs[r + 1]];
        rects.push(blank(tileAtlas, ...d, c + 101, r + 101));
      }
    }
    if (g.sourceFrame) {
      drawSourceFrame(wallCtx, assets.atlas.clean, keep, grid, colSeams, rowSeams);
    } else {
      drawGridFrame(wallCtx, assets.atlas, keep, grid, colSeams, rowSeams, k, cfg.paint.seed);
    }
    paintTiles(wallCtx, rects, cfg, assets.logos, k);

    const panel = makeCanvas(keep.x1 - keep.x0, keep.y1 - keep.y0);
    panel.getContext("2d").drawImage(wall, -keep.x0, -keep.y0);
    fadeAround(wallCtx, keep, fade);

    const out = makeCanvas(W, H);
    const ctx = out.getContext("2d");
    if (!cfg.hero.transparent) {
      ctx.fillStyle = cfg.output.pageColor;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalAlpha = cfg.hero.outerOpacity;
    ctx.drawImage(wall, 0, 0);
    ctx.globalAlpha = 1;
    if (cfg.hero.shadow > 0) {
      const column = g.w * scale;
      ctx.save();
      ctx.shadowColor = `rgba(70, 45, 10, ${cfg.hero.shadow})`;
      ctx.shadowBlur = column * 0.03;
      ctx.shadowOffsetY = column * 0.01;
      ctx.fillRect(keep.x0, keep.y0, panel.width, panel.height);
      ctx.restore();
    }
    ctx.drawImage(panel, keep.x0, keep.y0);
    return out;
  }

  const reliefs = new WeakMap();
  // The fine relief of every bare source tile: how much lighter or darker a pixel is than
  // the glaze around it. The bevel at the tile edge stays out of the sample.
  function glazeRelief(bare) {
    if (reliefs.has(bare)) return reliefs.get(bare);
    const a = ATLAS_SCALE;
    const inset = 34;
    const blurStep = 24;
    const list = SOURCE_TILES.map((t) => {
      const w = Math.floor((t.w - 2 * inset) * a);
      const h = Math.floor((t.h - 2 * inset) * a);
      const sharp = makeCanvas(w, h);
      const sharpCtx = sharp.getContext("2d", { willReadFrequently: true });
      sharpCtx.drawImage(bare, (t.x + inset) * a, (t.y + inset) * a, w, h, 0, 0, w, h);
      const small = makeCanvas(w / blurStep, h / blurStep);
      const smallCtx = small.getContext("2d");
      smallCtx.imageSmoothingQuality = "high";
      smallCtx.drawImage(sharp, 0, 0, small.width, small.height);
      const soft = makeCanvas(w, h);
      const softCtx = soft.getContext("2d", { willReadFrequently: true });
      softCtx.imageSmoothingQuality = "high";
      softCtx.drawImage(small, 0, 0, w, h);
      const p = sharpCtx.getImageData(0, 0, w, h).data;
      const q = softCtx.getImageData(0, 0, w, h).data;
      const relief = new Float32Array(w * h);
      for (let i = 0; i < relief.length; i++) {
        const j = i * 4;
        const light = 0.299 * p[j] + 0.587 * p[j + 1] + 0.114 * p[j + 2];
        const around = 0.299 * q[j] + 0.587 * q[j + 1] + 0.114 * q[j + 2];
        relief[i] = light / Math.max(1, around) - 1;
      }
      return { w, h, relief };
    });
    reliefs.set(bare, list);
    return list;
  }

  // A square of bare glaze in the page colour that repeats without a seam. The site draws it
  // below the hero image. `texture.size` is its side on the page, and the file is twice that.
  // Patches of glaze from random tiles lie on a grid that wraps around the square, and each
  // patch overlaps its neighbours with a soft edge.
  function renderTexture(cfg, assets) {
    const list = glazeRelief(assets.atlas.bare);
    const N = Math.round(cfg.texture.size) * 2;
    const overlap = 1.25;
    const maxPatch = Math.min(...list.map((t) => Math.min(t.w, t.h)));
    const n = Math.max(2, Math.ceil((N * overlap) / maxPatch));
    const cell = N / n;
    const patch = Math.min(maxPatch, Math.floor(cell * overlap));
    const ramp = (patch - cell) / patch;
    const edge = (t) => smoothstep(0, ramp, t) * smoothstep(0, ramp, 1 - t);
    const sum = new Float32Array(N * N);
    const norm = new Float32Array(N * N);
    const seed = cfg.paint.seed;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const src = list[Math.floor(hash2(i, j, seed + 11) * list.length)];
        const sx = Math.floor(hash2(i, j, seed + 23) * (src.w - patch));
        const sy = Math.floor(hash2(i, j, seed + 37) * (src.h - patch));
        const ox = Math.round(i * cell - (patch - cell) / 2);
        const oy = Math.round(j * cell - (patch - cell) / 2);
        for (let v = 0; v < patch; v++) {
          const wy = edge((v + 0.5) / patch);
          const y = (((oy + v) % N) + N) % N;
          for (let u = 0; u < patch; u++) {
            const weight = wy * edge((u + 0.5) / patch);
            const at = y * N + ((((ox + u) % N) + N) % N);
            sum[at] += weight * src.relief[(sy + v) * src.w + sx + u];
            norm[at] += weight * weight;
          }
        }
      }
    }
    const out = makeCanvas(N, N);
    const ctx = out.getContext("2d");
    const image = ctx.createImageData(N, N);
    const rgb = hexToRgb(cfg.output.pageColor);
    let mean = 0;
    for (let i = 0; i < sum.length; i++) {
      // Dividing by the root of the squared weights keeps the contrast where two patches mix.
      sum[i] /= Math.sqrt(norm[i] || 1);
      mean += sum[i] / sum.length;
    }
    for (let i = 0; i < sum.length; i++) {
      // The relief is centred, so the square averages to the page colour.
      const light = 1 + cfg.texture.strength * (sum[i] - mean);
      for (let c = 0; c < 3; c++) image.data[i * 4 + c] = clamp(rgb[c] * light, 0, 255);
      image.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    return out;
  }

  // `scale` 1 renders the export, 0.5 renders the preview.
  function render(cfg, scale, assets) {
    if (cfg.output.layout === "hero") return renderHero(cfg, scale, assets);
    const k = ATLAS_SCALE * scale;
    const stretched = cfg.output.layout === "stretch";
    const ky = stretched ? (OUT_H * scale) / SRC_H : k;
    const base = makeCanvas(SRC_W * k, SRC_H * ky);
    const baseCtx = base.getContext("2d", { willReadFrequently: true });
    baseCtx.imageSmoothingQuality = "high";
    const cells = cellRects(cfg);
    if (!cfg.grid.frame) baseCtx.drawImage(assets.atlas.bare, 0, 0, base.width, base.height);
    const rects = drawBase(baseCtx, k, ky, cfg, assets.atlas, cells);
    paintTiles(baseCtx, rects, cfg, assets.logos, k);
    return compose(base, cfg, scale);
  }

  window.Azulejo = { render, renderTexture, fontSpec, heroGeometry, OUT_W, OUT_H };
})();
