import { bandPaint, sampleBand, type Band } from "./frame";
import type { Layout, Tile } from "./geometry";
import { clamp, mix, rgb, smoothstep, type Rgb } from "./math";
import { fbm, fitLattice, hash, noise, seedOf, voronoi } from "./noise";
import type { Settings } from "./settings";
import type { Steps } from "./steps";

export type CellScene = {
  settings: Settings;
  layout: Layout;
  // The paint of the frame, needed only by frame tiles.
  band: Band | null;
  colors: { glaze: Rgb; grout: Rgb; grime: Rgb; warm: Rgb; cream: Rgb; biscuit: Rgb };
};

export const sceneColors = ({ glaze, grout, grime, palette }: Settings) => ({
  glaze: rgb(glaze.color),
  grout: rgb(grout.color),
  grime: rgb(grime.color),
  warm: rgb(palette.warm),
  cream: rgb(palette.cream),
  biscuit: rgb(palette.biscuit),
});

const CORNERS = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
] as const;

type Lattice = [number, number];

// Noise lattices of the grime and grout that run across tiles: each is a length and a period.
// Lengths in source pixels are divided into `su` and `sv`, others into image pixels.
export function worldLattices(s: Settings, cell: number, px: number, period: number) {
  return {
    dirt: fitLattice(cell * s.grime.patch, period),
    dirtFine: fitLattice(9 * px, period),
    crossing: fitLattice(5, period / px),
    creep: fitLattice(cell * 0.09, period),
    grout: fitLattice(8, period / px),
  } satisfies Record<string, Lattice>;
}

// Grime in the seams lies in patches: some seams are clean, others dark. `gx` and `gy` are
// image pixels.
function dirtAt(
  s: Settings,
  [patch, patchPeriod]: Lattice,
  [fine, finePeriod]: Lattice,
  gx: number,
  gy: number,
  seed: number,
) {
  const { amount } = s.grime;
  if (amount <= 0) return 0;
  const f = fbm(gx / patch, gy / patch, seed + 101, patchPeriod);
  const edge = 1 - amount * 0.45;
  return (
    smoothstep(edge - 0.12, edge + 0.08, f) *
    (0.75 + 0.25 * noise(gx / fine, gy / fine, seed + 103, finePeriod))
  );
}

// A noise frequency of the glaze in waves per tile, and the period to pass with it.
type Wave = { f: number; period: number };

// The noise frequencies of the glaze. On a texture that repeats every `cells` tiles, each
// frequency is rounded to a whole number of waves per repeat. `cells` is 0 on a tile.
function glazeWaves(s: Settings, cells: number) {
  const wave = (f: number): Wave => {
    if (cells <= 0) return { f, period: 0 };
    const period = Math.max(1, Math.round(f * cells));
    return { f: period / cells, period };
  };
  return {
    crack: wave(s.surface.crackCells),
    crackWarp: wave(4),
    crackSeen: wave(2.5),
    undulation: wave(2.5),
    rippleWarp: wave(5),
    ripple: wave(s.surface.rippleScale),
    rippleSeen: wave(3),
    peel: wave(70),
    wavesWarp: wave(2),
    waves: wave(1.6),
    wash: wave(1.6),
    warm: wave(1.3),
    glossU: wave(1.3),
    glossV: wave(0.9),
  };
}

// The glaze of one tile, or of a whole texture with one seed. `u` and `v` count tiles.
type GlazeField = {
  settings: Settings;
  seed: number;
  cell: number;
  px: number;
  waves: ReturnType<typeof glazeWaves>;
};

export const glazeField = (
  settings: Settings,
  seed: number,
  cell: number,
  px: number,
  cells: number,
): GlazeField => ({ settings, seed, cell, px, waves: glazeWaves(settings, cells) });

// The height of the glaze surface in source pixels, added to `start`. `dome` is the height
// of a domed tile face at this point.
export function glazeHeight(
  field: GlazeField,
  u: number,
  v: number,
  start: number,
  dome: number,
): number {
  const { settings, seed, cell, px, waves: w } = field;
  const { surface, depth } = settings;
  let h0 = start;
  if (surface.crackle > 0) {
    const { f: warp, period: warpPeriod } = w.crackWarp;
    const { f: cells, period: cellPeriod } = w.crack;
    const wu = u * cells + (noise(u * warp, v * warp, seed + 3, warpPeriod) - 0.5) * 0.9;
    const wv = v * cells + (noise(u * warp, v * warp, seed + 4, warpPeriod) - 0.5) * 0.9;
    const { f: seenF, period: seenPeriod } = w.crackSeen;
    const seen = smoothstep(0.45, 0.8, noise(u * seenF, v * seenF, seed + 8, seenPeriod));
    const crack = 1 - smoothstep(0, surface.crackWidth, voronoi(wu, wv, seed, cellPeriod));
    h0 -= surface.crackle * seen * crack * 1.4;
  }
  // The glaze is mostly flat. Where it flowed it left thin ridges that wander across the
  // tile: contour lines of a warped noise field, shown only in patches.
  const { f: undulation, period: undulationPeriod } = w.undulation;
  h0 +=
    (noise(u * undulation, v * undulation, seed + 5, undulationPeriod) - 0.5) * surface.undulation;
  h0 += dome;
  if (surface.ripple > 0) {
    const { f: warp, period: warpPeriod } = w.rippleWarp;
    const { f: scale, period: scalePeriod } = w.ripple;
    const qu = u * scale + (fbm(u * warp, v * warp, seed + 21, warpPeriod) - 0.5) * 2;
    const qv = v * scale + (fbm(u * warp + 7, v * warp, seed + 22, warpPeriod) - 0.5) * 2;
    const level = (fbm(qu, qv, seed + 23, scalePeriod) * surface.rippleLines) % 1;
    const ridge = 1 - smoothstep(0, surface.rippleWidth, Math.min(level, 1 - level));
    const { f: seenF, period: seenPeriod } = w.rippleSeen;
    const seen =
      0.35 + 0.65 * smoothstep(0.25, 0.75, noise(u * seenF, v * seenF, seed + 24, seenPeriod));
    h0 += surface.ripple * ridge * seen;
  }
  const { f: peel, period: peelPeriod } = w.peel;
  h0 += (noise(u * peel, v * peel, seed + 6, peelPeriod) - 0.5) * surface.peel;
  // Uneven glaze: large soft waves across the face, thicker in some places.
  if (depth.waves > 0) {
    const { f: warp, period: warpPeriod } = w.wavesWarp;
    const { f: wave, period: wavePeriod } = w.waves;
    const wu = u * wave + (noise(u * warp, v * warp, seed + 41, warpPeriod) - 0.5) * 0.8;
    const wv = v * wave + (noise(u * warp + 3, v * warp, seed + 42, warpPeriod) - 0.5) * 0.8;
    h0 += ((depth.waves * cell * 0.05) / px) * (fbm(wu, wv, seed + 43, wavePeriod) - 0.5);
  }
  return h0;
}

// The uneven wash of the glaze, around 1.
export function glazeWash({ settings, seed, waves }: GlazeField, u: number, v: number): number {
  const { f, period } = waves.wash;
  return 1 + settings.glaze.wash * (fbm(u * f, v * f, seed + 17, period) - 0.5) * 2;
}

// Patches where the glaze is warmer, from 0 to 1.
export function warmPatch({ seed, waves }: GlazeField, u: number, v: number): number {
  const { f, period } = waves.warm;
  return smoothstep(0.35, 0.85, fbm(u * f, v * f, seed + 51, period));
}

// Glossy patches that catch the light.
export function glazeGloss({ settings, seed, waves }: GlazeField, u: number, v: number): number {
  const { f: fu, period: periodU } = waves.glossU;
  const { f: fv, period: periodV } = waves.glossV;
  return (
    settings.glaze.gloss *
    smoothstep(0.62, 0.95, noise(u * fu + 0.3, v * fv, seed + 37, periodU, periodV))
  );
}

// One tile with its share of the grout around it, written into `image`. `ink` is the paint
// of a logo tile, or the sprigs of a wall tile, the same size as the tile.
export function* renderCell(
  image: ImageData,
  tile: Tile,
  scene: CellScene,
  ink: Uint8ClampedArray | null,
): Steps<void> {
  const { settings: s, layout: lay, colors } = scene;
  const { cell, px } = lay;
  const { x0, y0, w, h, kind } = tile;
  const { glaze, shape, grout: groutLook, wear, grime: grimeLook, depth } = s;
  const painting = s.painting;
  const worldSeed = s.grid.seed;
  const seed = seedOf(tile.i0, tile.j0, worldSeed);
  const r = (n: number) => hash(n, seed, 3);
  const tone = 1 + (r(1) - 0.5) * 2 * glaze.tone;
  const hue = [(r(2) - 0.5) * 2 * glaze.hue, 0, (r(3) - 0.5) * 2 * glaze.hue];
  const tint = colors.glaze.map((v, c) => v * tone * (1 + hue[c]!));

  // Each tile sits a little off the lattice and turns a little, as if laid by hand.
  const ox = (r(4) - 0.5) * 2 * shape.shift * cell;
  const oy = (r(5) - 0.5) * 2 * shape.shift * cell;
  const angle = (((r(6) - 0.5) * 2 * shape.rotate) / 180) * Math.PI;
  // The tile also sits at a slight slope, so its light falls from its own direction.
  const slope = r(7) * Math.PI * 2;
  const slopeX = Math.cos(slope) * depth.slant * (0.4 + 0.6 * r(8));
  const slopeY = Math.sin(slope) * depth.slant * (0.4 + 0.6 * r(8));
  // A domed face: flat in the middle, curving down towards the edges.
  const dome = (t: number) => 1 - Math.abs(2 * clamp(t) - 1) ** 2.5;
  const domeHeight = (depth.dome * cell * 0.04) / px;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const field = glazeField(s, seed, cell, px, 0);

  const gap = (n: number) =>
    (groutLook.width * cell) / 2 + (r(n) - 0.5) * 2 * groutLook.jitter * cell;
  const edge = (n: number, length: number) => {
    const base = gap(n);
    const tilt = (r(n + 10) - 0.5) * 2 * shape.tilt * cell;
    const list = new Float32Array(length);
    const worn = new Float32Array(length);
    for (let t = 0; t < length; t++) {
      const along = t / cell;
      list[t] =
        base +
        tilt * (t / length - 0.5) +
        (noise(along * 3, n, seed) - 0.5) * 2 * shape.wobble * cell +
        (noise(along * 16, n, seed + 1) - 0.5) * 2 * shape.edgeFine * cell +
        Math.max(0, noise(along * 55, n, seed + 2) - 0.6) * 2.5 * shape.edgeFine * cell;
      worn[t] =
        wear.amount > 0
          ? smoothstep(1 - wear.amount, 1.15 - wear.amount, noise(along * 6, n + 50, seed))
          : 0;
    }
    return { list, worn };
  };
  const edges = [edge(20, h), edge(21, h), edge(22, w), edge(23, w)] as const;
  const chips: [number, number, number][] = [];
  const count = Math.floor(shape.chips * r(30) * 2.2);
  for (let k = 0; k < count; k++) {
    const side = Math.floor(r(31 + k) * 4);
    const along = 0.1 + r(41 + k) * 0.8;
    const radius = cell * (0.006 + r(51 + k) * 0.014);
    if (side === 0) chips.push([edges[0].list[0]!, along * h, radius]);
    else if (side === 1) chips.push([w - edges[1].list[0]!, along * h, radius]);
    else if (side === 2) chips.push([along * w, edges[2].list[0]!, radius]);
    else chips.push([along * w, h - edges[3].list[0]!, radius]);
  }

  // Heights are in source pixels, and slopes are taken per source pixel, so the light falls
  // the same way at any output size.
  const round = shape.profile === "round";
  const bevel = shape.bevel * cell;
  const bevelWidth = round ? bevel * 1.6 : bevel;
  const rc = shape.corner * cell;
  const nw = w + 2;
  const nh = h + 2;
  const height = new Float32Array(nw * nh);
  const dist = new Float32Array(nw * nh);
  const wearAt = new Float32Array(nw * nh);
  const nearSide = new Uint8Array(nw * nh);
  const paintT = new Float32Array(nw * nh * 3).fill(1);
  const color: Rgb = [0, 0, 0];
  const ds = [0, 0, 0, 0];
  const paintSeed = seed + painting.seed * 7919;
  const inkWobble = painting.inkWobble * px;
  const jx = (r(70) - 0.5) * painting.frameJitter * px;
  const jy = (r(71) - 0.5) * painting.frameJitter * px;
  const inkBand = ink ? { w, h, data: ink } : null;
  // The second pass only draws the pixels inside the image, and it reads the heights of their
  // neighbours, so this pass skips the rest of the tile.
  const fromX = clamp(-x0, 0, w);
  const toX = clamp(image.width - x0, 0, w) + 2;
  const fromY = clamp(-y0, 0, h);
  const toY = clamp(image.height - y0, 0, h) + 2;
  for (let y = fromY; y < toY; y++) {
    yield;
    for (let x = fromX; x < toX; x++) {
      const cx = x - 0.5 - w / 2 - ox;
      const cy = y - 0.5 - h / 2 - oy;
      const lx = cx * cos + cy * sin + w / 2;
      const ly = -cx * sin + cy * cos + h / 2;
      const ex = clamp(Math.round(ly), 0, h - 1);
      const ey = clamp(Math.round(lx), 0, w - 1);
      ds[0] = lx - edges[0].list[ex]!;
      ds[1] = w - lx - edges[1].list[ex]!;
      ds[2] = ly - edges[2].list[ey]!;
      ds[3] = h - ly - edges[3].list[ey]!;
      let near = 0;
      for (let n = 1; n < 4; n++) if (ds[n]! < ds[near]!) near = n;
      const dx = Math.min(ds[0], ds[1]);
      const dy = Math.min(ds[2], ds[3]);
      let d = dx < rc && dy < rc ? rc - Math.hypot(rc - dx, rc - dy) : Math.min(dx, dy);
      for (const [hx, hy, hr] of chips) d = Math.min(d, Math.hypot(lx - hx, ly - hy) - hr);
      const u = lx / cell;
      const v = ly / cell;
      const rise = clamp(d / bevelWidth);
      const profile = round ? Math.sqrt(1 - (1 - rise) * (1 - rise)) * 1.6 : rise;
      const domed = domeHeight * dome(lx / w) * dome(ly / h);
      let h0 = glazeHeight(field, u, v, (profile * bevel * 0.35) / px, domed);
      const k = y * nw + x;
      if (kind !== "wall" || inkBand) {
        const pxl = clamp(x - 1, 0, w - 1);
        const pyl = clamp(y - 1, 0, h - 1);
        const nu = (x0 + pxl) / (9 * px);
        const nv = (y0 + pyl) / (9 * px);
        const wx = pxl + (noise(nu, nv, paintSeed + 61) - 0.5) * 2 * inkWobble;
        const wy = pyl + (noise(nu, nv, paintSeed + 67) - 0.5) * 2 * inkWobble;
        if (inkBand) {
          sampleBand(inkBand, clamp(wx, 0, w - 1.001), clamp(wy, 0, h - 1.001), color);
        } else {
          if (!scene.band) throw new Error("a frame tile needs the frame paint");
          const bx = x0 - lay.panel.x + wx + jx;
          bandPaint(scene.band, lay, bx, y0 - lay.panel.y + wy + jy, color);
        }
        const fade = smoothstep(bevelWidth, bevelWidth + 1.5 * px, d);
        const pu = pxl / cell;
        const pv = pyl / cell;
        const density =
          (1 + (fbm(pu * 3, pv * 3, paintSeed + 29) - 0.5) * painting.inkDensity) *
          (0.92 + r(80) * 0.16);
        const su = (x0 + pxl) / px;
        const sv = (y0 + pyl) / px;
        let opacity = painting.inkOpacity * fade;
        if (painting.wornSpecks > 0) {
          const speck = noise(su / 4.5, sv / 4.5, paintSeed + 91);
          const edge = 1 - painting.wornSpecks * 0.5;
          opacity *= 1 - smoothstep(edge, edge + 0.07, speck) * 0.8;
        }
        if (painting.grain > 0) opacity *= 1 - painting.grain * noise(su, sv, paintSeed + 5);
        let cover = 0;
        for (let c = 0; c < 3; c++) {
          const share = clamp(color[c]! / colors.cream[c]!, 0.02, 1);
          const tc = 1 - (1 - Math.pow(share, density)) * opacity;
          paintT[k * 3 + c] = tc;
          cover += (1 - tc) / 3;
        }
        // The glaze over a stroke stands a little higher, so stroke edges catch the light.
        h0 += depth.paintRelief * smoothstep(0.05, 0.5, cover) * 1.6;
      }
      height[k] = h0;
      dist[k] = d;
      nearSide[k] = near;
      wearAt[k] = edges[near]!.worn[near < 2 ? ex : ey]!;
    }
  }

  const data = image.data;
  const outW = image.width;
  const outH = image.height;
  const groutHalf = (groutLook.width * cell) / 2;
  const crossAmount = CORNERS.map(([ci, cj]) => {
    const i = ci ? tile.i1 : tile.i0;
    const j = cj ? tile.j1 : tile.j0;
    return [0.35 + 0.65 * hash(i, j, worldSeed + 111), 0.5 + hash(i, j, worldSeed + 113)] as const;
  });
  const grimeOpacity = grimeLook.crossings * grimeLook.opacity;
  const world = worldLattices(s, cell, px, 0);
  const t: Rgb = [1, 1, 1];
  const grout: Rgb = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    yield;
    const gy = y0 + y;
    if (gy < 0 || gy >= outH) continue;
    for (let x = 0; x < w; x++) {
      const gx = x0 + x;
      if (gx < 0 || gx >= outW) continue;
      const k = (y + 1) * nw + x + 1;
      const d = dist[k]!;
      const u = x / cell;
      const v = y / cell;
      const su = gx / px;
      const sv = gy / px;
      const o = (gy * outW + gx) * 4;
      // Grime gathers where four tiles meet. Each crossing gets its own amount. From each
      // crossing, stains also creep into the tiles towards their middle, in irregular patches
      // that reach further at some crossings than at others.
      let crossing = 0;
      let creep = 0;
      if (grimeLook.crossings > 0) {
        for (let n = 0; n < 4; n++) {
          const [ci, cj] = CORNERS[n]!;
          const [amount, reach] = crossAmount[n]!;
          const far = Math.hypot(x + 0.5 - ci * w, y + 0.5 - cj * h);
          const near = 1 - smoothstep(0, cell * grimeLook.reach * amount, far);
          crossing = Math.max(crossing, near * amount);
          const into = 1 - smoothstep(0, cell * grimeLook.creep * reach, far);
          creep = Math.max(creep, into * amount);
        }
        const [crossLength, crossPeriod] = world.crossing;
        crossing *=
          0.6 + 0.4 * noise(su / crossLength, sv / crossLength, worldSeed + 105, crossPeriod);
        const [creepLength, creepPeriod] = world.creep;
        creep *= smoothstep(
          0.38,
          0.72,
          fbm(gx / creepLength, gy / creepLength, worldSeed + 107, creepPeriod),
        );
      }
      const crossDirt = grimeOpacity * crossing;
      const creepDirt = grimeOpacity * creep * 0.5;
      const dirt = clamp(
        dirtAt(s, world.dirt, world.dirtFine, gx, gy, worldSeed) * (1 - grimeLook.crossings * 0.7) +
          crossDirt * 1.3,
      );

      // Grout: darker in the shadow below and right of a tile, with patches of grime.
      const [groutLength, groutPeriod] = world.grout;
      const groutNoise =
        1 +
        (noise(su / groutLength, sv / groutLength, worldSeed + 9, groutPeriod) - 0.5) *
          groutLook.mottle;
      const side = nearSide[k];
      const castsShadow = side === 1 || side === 3 ? 1 : 0.35;
      const lowEdge = 1 - smoothstep(-groutHalf, groutHalf * 2.5, -d);
      const shadow = 1 - groutLook.shadow * castsShadow * lowEdge;
      // Deeper joints: the grout lies lower, so it is darker and the shadow reaches further.
      const deepEdge = 1 - smoothstep(-groutHalf, groutHalf * 3, -d);
      const deep = 1 - depth.joint * (0.12 + 0.3 * castsShadow * deepEdge);
      const groutDirt = clamp(dirt * 0.6 + crossDirt * 0.4);
      for (let c = 0; c < 3; c++) {
        const stain = colors.grime[c]! * (1 - crossDirt * 0.25);
        grout[c] = mix(colors.grout[c]! * groutNoise, stain, groutDirt) * shadow * deep;
      }

      const hx = ((height[k + 1]! - height[k - 1]!) / 2) * px;
      const hy = ((height[k + nw]! - height[k - nw]!) / 2) * px;
      const lit = depth.relief * (hx + hy) * 0.22;
      const tilt = 1 + slopeX * (x / w - 0.5) + slopeY * (y / h - 0.5);
      const shade = clamp((1 + lit) * tilt, 0.6, 1.35);
      const sheen = depth.sheen * smoothstep(0.01, 0.1, lit);
      const wash = glazeWash(field, u, v);
      const thin = wear.edgeDark * (1 - smoothstep(0, bevel * 0.6, d));
      const crevice = 1 - smoothstep(-px, 3 * px, d);
      const breakup = 0.35 + 0.65 * smoothstep(0.3, 0.65, noise(su / 4, sv / 4, seed + 71));
      const worn = wearAt[k]! * breakup * (1 - smoothstep(0, Math.max(px, wear.width * cell), d));
      const grime = Math.max(
        dirt * (1 - smoothstep(0, 3.5 * px, d)),
        crossDirt * (1 - smoothstep(0, 9 * px, d)) * 0.9,
        creepDirt,
      );

      t[0] = paintT[k * 3]!;
      t[1] = paintT[k * 3 + 1]!;
      t[2] = paintT[k * 3 + 2]!;
      // Deeper joints: a bright rim where the top and left edges catch the light, a dark one
      // on the bottom and right edges.
      const rim = depth.joint * (1 - smoothstep(0, 2.5 * px, d));
      const rimLight = side === 0 || side === 2 ? rim * 0.3 : 0;
      const rimDark = side === 1 || side === 3 ? rim * 0.2 : 0;
      // Warm tone: warmer patches, and glaze that pools warmer towards the edges.
      const warm =
        depth.richTone * (warmPatch(field, u, v) * 0.35 + (1 - smoothstep(0, cell * 0.1, d)) * 0.3);

      let speck = 1;
      const speckLimit = 1 - glaze.specks * 0.012;
      if (glaze.specks > 0 && noise(su / 1.6, sv / 1.6, seed + 91) > speckLimit) {
        speck = 1 - glaze.speckDepth;
      }
      const gloss = glazeGloss(field, u, v);
      // A soft step from glaze to grout: the glaze rounds off into the joint.
      const alpha = smoothstep(-0.5 * px, 0.9 * px, d);
      for (let c = 0; c < 3; c++) {
        let g = mix(tint[c]!, colors.warm[c]!, warm) * wash * t[c]! * speck;
        g = mix(g, colors.biscuit[c]!, Math.max(thin, worn * 0.7));
        g = mix(g, colors.grime[c]!, grime * 0.35);
        g = mix(g, colors.biscuit[c]! * 0.9, crevice * 0.12);
        g *= shade;
        g += (255 - g) * (gloss * 0.35 + sheen + rimLight);
        g *= 1 - rimDark;
        data[o + c] = grout[c]! * (1 - alpha) + g * alpha;
      }
      data[o + 3] = 255;
    }
  }
}
