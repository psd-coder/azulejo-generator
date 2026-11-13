import type { Band } from "./frame";
import { FRAME, type Layout, type Tile } from "./geometry";
import { runPasses, WAVE_NAMES, type DataTexture, type Uniforms } from "./gpu";
import { rgb, smoothstep, type Rgb } from "./math";
import { fitLattice, hash, noise, seedOf } from "./noise";
import type { Settings } from "./settings";

// What `renderCell` reads: the settings folders, and the paint settings for a tile with paint,
// and the layout fields. `tileKeys` in render.ts keys each tile by these lists, and the scene
// holds only them, so reading anything else fails the type check.
export const CELL_FOLDERS = [
  "grid",
  "glaze",
  "shape",
  "grout",
  "wear",
  "grime",
  "depth",
  "surface",
  "palette",
] as const;
export const CELL_LAYOUT = [
  "cell",
  "px",
  "panel",
  "frameScale",
  "frameTop",
  "frameSide",
  "sideStretch",
  "topStretch",
] as const;

export type CellScene = {
  settings: Pick<Settings, (typeof CELL_FOLDERS)[number] | "painting">;
  layout: Pick<Layout, (typeof CELL_LAYOUT)[number]>;
  // The paint of the frame, needed only by frame tiles.
  band: Band | null;
  colors: { glaze: Rgb; grout: Rgb; grime: Rgb; warm: Rgb; cream: Rgb; biscuit: Rgb };
};

export const sceneColors = ({
  glaze,
  grout,
  grime,
  palette,
}: Pick<Settings, "glaze" | "grout" | "grime" | "palette">) => ({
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
export function worldLattices(
  s: Pick<Settings, "grime">,
  cell: number,
  px: number,
  period: number,
) {
  return {
    dirt: fitLattice(cell * s.grime.patch, period),
    dirtFine: fitLattice(9 * px, period),
    crossing: fitLattice(5, period / px),
    creep: fitLattice(cell * 0.09, period),
    grout: fitLattice(8, period / px),
  } satisfies Record<string, Lattice>;
}

// A noise frequency of the glaze in waves per tile, and the period to pass with it.
type Wave = { f: number; period: number };

// The noise frequencies of the glaze. On a texture that repeats every `cells` tiles, each
// frequency is rounded to a whole number of waves per repeat. `cells` is 0 on a tile.
function glazeWaves(s: Pick<Settings, "surface">, cells: number) {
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
    rippleBreak: wave(15),
    peelWarp: wave(35),
  };
}

// The glaze of one tile, or of a whole texture with one seed.
type GlazeField = {
  seed: number;
  cell: number;
  px: number;
  waves: ReturnType<typeof glazeWaves>;
};

export const glazeField = (
  settings: Pick<Settings, "surface">,
  seed: number,
  cell: number,
  px: number,
  cells: number,
): GlazeField => ({ seed, cell, px, waves: glazeWaves(settings, cells) });

const WHITE: DataTexture = {
  format: "rgba8",
  w: 1,
  h: 1,
  data: new Uint8Array([255, 255, 255, 255]),
};
const bandIds = new WeakMap<Band, number>();
let nextBandId = 0;

function bandKey(band: Band): string {
  let id = bandIds.get(band);
  if (id === undefined) {
    id = nextBandId++;
    bandIds.set(band, id);
  }
  return String(id);
}

export const glazeUniforms = (
  s: Pick<Settings, "surface" | "depth" | "glaze">,
  field: GlazeField,
): Uniforms => ({
  uCell: field.cell,
  uPx: field.px,
  uSeed: field.seed >>> 0,
  uWaves: WAVE_NAMES.flatMap((name) => [field.waves[name].f, field.waves[name].period]),
  uCrackle: s.surface.crackle,
  uCrackWidth: s.surface.crackWidth,
  uUndulation: s.surface.undulation,
  uRipple: s.surface.ripple,
  uRippleLines: s.surface.rippleLines,
  uRippleWidth: s.surface.rippleWidth,
  uPeel: s.surface.peel,
  uDepthWaves: s.depth.waves,
  uWash: s.glaze.wash,
  uGloss: s.glaze.gloss,
});

// One tile with its share of the grout around it, written into `image`. `ink` is the paint
// of a logo tile, or the sprigs of a wall tile, the same size as the tile. The shapes of the
// tile edges come from here, and the shaders tile-height.frag and tile-color.frag draw the
// pixels.
export function renderCell(
  image: ImageData,
  tile: Tile,
  scene: CellScene,
  ink: Uint8ClampedArray | null,
): void {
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
  // Each tile sits a little off the lattice and turns a little, as if laid by hand. It also
  // sits at a slight slope, so its light falls from its own direction, and its face can be
  // domed: flat in the middle, curving down towards the edges.
  const ox = (r(4) - 0.5) * 2 * shape.shift * cell;
  const oy = (r(5) - 0.5) * 2 * shape.shift * cell;
  const angle = (((r(6) - 0.5) * 2 * shape.rotate) / 180) * Math.PI;
  const slope = r(7) * Math.PI * 2;
  const slopeX = Math.cos(slope) * depth.slant * (0.4 + 0.6 * r(8));
  const slopeY = Math.sin(slope) * depth.slant * (0.4 + 0.6 * r(8));
  const domeHeight = (depth.dome * cell * 0.04) / px;
  const field = glazeField(s, seed, cell, px, 0);

  const gap = (n: number) =>
    (groutLook.width * cell) / 2 + (r(n) - 0.5) * 2 * groutLook.jitter * cell;
  const span = Math.max(w, h);
  const edgeData = new Float32Array(span * 8);
  const edge = (n: number, side: number, length: number) => {
    const base = gap(n);
    const tilt = (r(n + 10) - 0.5) * 2 * shape.tilt * cell;
    for (let t = 0; t < length; t++) {
      const along = t / cell;
      edgeData[side * span + t] =
        base +
        tilt * (t / length - 0.5) +
        (noise(along * 3, n, seed) - 0.5) * 2 * shape.wobble * cell +
        (noise(along * 16, n, seed + 1) - 0.5) * 2 * shape.edgeFine * cell +
        Math.max(0, noise(along * 55, n, seed + 2) - 0.6) * 2.5 * shape.edgeFine * cell;
      edgeData[(side + 4) * span + t] =
        wear.amount > 0
          ? smoothstep(1 - wear.amount, 1.15 - wear.amount, noise(along * 6, n + 50, seed))
          : 0;
    }
  };
  edge(20, 0, h);
  edge(21, 1, h);
  edge(22, 2, w);
  edge(23, 3, w);
  const inset = (side: number) => edgeData[side * span]!;
  const chips: number[] = [];
  const count = Math.min(8, Math.floor(shape.chips * r(30) * 2.2));
  for (let k = 0; k < count; k++) {
    const side = Math.floor(r(31 + k) * 4);
    const along = 0.1 + r(41 + k) * 0.8;
    const radius = cell * (0.006 + r(51 + k) * 0.014);
    if (side === 0) chips.push(inset(0), along * h, radius);
    else if (side === 1) chips.push(w - inset(1), along * h, radius);
    else if (side === 2) chips.push(along * w, inset(2), radius);
    else chips.push(along * w, h - inset(3), radius);
  }

  // Heights are in source pixels, and slopes are taken per source pixel, so the light falls
  // the same way at any output size.
  const round = shape.profile === "round";
  const bevel = shape.bevel * cell;
  const paintMode = ink ? 1 : kind === "wall" ? 0 : 2;
  if (paintMode === 2 && !scene.band) throw new Error("a frame tile needs the frame paint");
  const band = scene.band;
  const world = worldLattices(s, cell, px, 0);
  const crossAmount = CORNERS.flatMap(([ci, cj]) => {
    const i = ci ? tile.i1 : tile.i0;
    const j = cj ? tile.j1 : tile.j0;
    return [0.35 + 0.65 * hash(i, j, worldSeed + 111), 0.5 + hash(i, j, worldSeed + 113)];
  });
  const glazeValues = glazeUniforms(s, field);
  const pixels = runPasses(
    [
      {
        program: "tileHeight",
        outputs: [
          { name: "uSurface", format: "rgba32f" },
          { name: "uPaint", format: "rgba32f" },
        ],
        w: w + 2,
        h: h + 2,
        uniforms: {
          ...glazeValues,
          uSize: [w, h],
          uOrigin: [x0, y0],
          uShift: [ox, oy],
          uTurn: [Math.cos(angle), Math.sin(angle)],
          uCorner: shape.corner * cell,
          uBevel: bevel,
          uBevelWidth: round ? bevel * 1.6 : bevel,
          uRound: round,
          uDomeHeight: domeHeight,
          uChips: [...chips, ...new Array(24 - chips.length).fill(0)],
          uChipCount: count,
          uPaintMode: paintMode,
          uPanel: [lay.panel.x, lay.panel.y, lay.panel.w, lay.panel.h],
          uFrameScale: lay.frameScale,
          uFrameTop: lay.frameTop,
          uFrameSide: lay.frameSide,
          uSideStretch: lay.sideStretch,
          uTopStretch: lay.topStretch,
          uTopMid: FRAME.topMid,
          // A folded top strip meets the corner at the first column seam.
          uTopCorner: Math.min(lay.frameSide + lay.cell, lay.panel.w / 2),
          // A side that does not join its corner shifts the strip, so the flower is in the
          // middle of the side tiles.
          uFrameSource: [FRAME.top, FRAME.side, FRAME.sideMid, FRAME.side / 2 - FRAME.flower],
          uPaintSeed: (seed + painting.seed * 7919) >>> 0,
          uInkWobble: painting.inkWobble * px,
          uJitter: [
            (r(70) - 0.5) * painting.frameJitter * px,
            (r(71) - 0.5) * painting.frameJitter * px,
          ],
          uInkOpacity: painting.inkOpacity,
          uInkDensity: painting.inkDensity,
          uDensityShare: 0.92 + r(80) * 0.16,
          uWornSpecks: painting.wornSpecks,
          uGrain: painting.grain,
          uPaintRelief: depth.paintRelief,
          uCream: colors.cream,
        },
      },
      {
        program: "tileColor",
        outputs: [{ name: "uColor", format: "rgba8" }],
        w,
        h,
        uniforms: {
          ...glazeValues,
          uSize: [w, h],
          uOrigin: [x0, y0],
          uWorldSeed: worldSeed >>> 0,
          uTint: tint,
          uSlope: [slopeX, slopeY],
          uBevel: bevel,
          uCrossAmount: crossAmount,
          uGroutHalf: (groutLook.width * cell) / 2,
          uGrimeOpacity: grimeLook.crossings * grimeLook.opacity,
          uLattices: [world.dirt, world.dirtFine, world.crossing, world.creep, world.grout].flat(),
          uGrimeAmount: grimeLook.amount,
          uGrimeCrossings: grimeLook.crossings,
          uGrimeReach: grimeLook.reach,
          uGrimeCreep: grimeLook.creep,
          uMottle: groutLook.mottle,
          uGroutShadow: groutLook.shadow,
          uJoint: depth.joint,
          uRelief: depth.relief,
          uSheen: depth.sheen,
          uRichTone: depth.richTone,
          uEdgeDark: wear.edgeDark,
          uWearWidth: wear.width,
          uSpecks: glaze.specks,
          uSpeckDepth: glaze.speckDepth,
          uGroutColor: colors.grout,
          uGrimeColor: colors.grime,
          uWarm: colors.warm,
          uBiscuit: colors.biscuit,
        },
      },
    ],
    {
      data: {
        uEdges: { format: "r32f", w: span, h: 8, data: edgeData },
        uInk: ink ? { format: "rgba8", w, h, data: ink } : WHITE,
      },
      kept: {
        uBand: band
          ? { key: bandKey(band), texture: () => ({ format: "rgba8", ...band }) }
          : { key: "white", texture: () => WHITE },
      },
    },
  );

  const data = image.data;
  const fromX = Math.max(0, -x0);
  const toX = Math.min(w, image.width - x0);
  for (let y = Math.max(0, -y0); y < Math.min(h, image.height - y0); y++) {
    const row = pixels.subarray((y * w + fromX) * 4, (y * w + toX) * 4);
    data.set(row, ((y0 + y) * image.width + x0 + fromX) * 4);
  }
}
