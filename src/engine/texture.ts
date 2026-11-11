import { context2d, createCanvas } from "./canvas";
import type { Layout } from "./geometry";
import { runPasses } from "./gpu";
import { rgb, smoothstep } from "./math";
import { fitLattice } from "./noise";
import type { Settings } from "./settings";
import { glazeField, glazeUniforms, worldLattices } from "./tile";

// The width of the text column on wide screens, in CSS pixels. The site draws the texture
// `texture.size` CSS pixels wide and the hero image as wide as the column, so the glaze of
// both has the same grain at this column width.
export const PAGE_COLUMN = 1216;

// The texture gets a seed of its own, so its glaze does not repeat the glaze of the hero.
const TEXTURE_SEED = 7919;

// The average amount of grime at a crossing of four tiles, `0.35 + 0.65 * hash` in a tile.
const CROSSING_AMOUNT = 0.675;

// The stains that creep into a wall tile from its four corners, spread evenly over the tile:
// the mean of the strongest stain at each point, at the average amount and reach.
function meanCreep(creep: number): number {
  if (creep <= 0) return 0;
  const steps = 32;
  let sum = 0;
  for (let j = 0; j < steps; j++) {
    for (let i = 0; i < steps; i++) {
      const x = (i + 0.5) / steps;
      const y = (j + 0.5) / steps;
      let most = 0;
      for (const [cx, cy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const) {
        most = Math.max(most, 1 - smoothstep(0, creep, Math.hypot(x - cx, y - cy)));
      }
      sum += most;
    }
  }
  return (CROSSING_AMOUNT * sum) / (steps * steps);
}

// What `renderTexture` reads. The texture cache of the worker keys a texture by these lists,
// and the texture gets only them, so reading anything else fails the type check.
export const TEXTURE_FOLDERS = [
  "grid",
  "texture",
  "glaze",
  "grime",
  "surface",
  "depth",
  "palette",
] as const;
export const TEXTURE_LAYOUT = ["cell", "px", "column"] as const;

// The glaze of the wall without its tiles, with no grout, bevels or tile edges. It repeats
// without a seam, and the site repeats it under the hero image. A layout at scale 1 gives the
// export.
export function renderTexture(
  settings: Pick<Settings, (typeof TEXTURE_FOLDERS)[number]>,
  lay: Pick<Layout, (typeof TEXTURE_LAYOUT)[number]>,
): OffscreenCanvas {
  const { cell, px } = lay;
  const side = Math.round((settings.texture.size * lay.column) / PAGE_COLUMN);
  const seed = settings.grid.seed + TEXTURE_SEED;
  const field = glazeField(settings, seed, cell, px, side / cell);
  const { glaze, grime, depth } = settings;
  // The texture looks like plaster: fine grain and wrinkles on an even tone. The broad waves
  // of the tile glaze would show as folds across the page, so the texture leaves them out.
  const glazeValues = {
    ...glazeUniforms(settings, field),
    uUndulation: 0,
    uDepthWaves: 0,
    uPeel: settings.texture.grain,
    uRipple: settings.texture.wrinkles,
  };
  const pixels = runPasses(
    [
      {
        program: "textureHeight",
        outputs: [{ name: "uSurface", format: "rgba32f" }],
        w: side,
        h: side,
        uniforms: glazeValues,
      },
      {
        program: "textureColor",
        outputs: [{ name: "uColor", format: "rgba8" }],
        w: side,
        h: side,
        uniforms: {
          ...glazeValues,
          uSide: side,
          uTextureSeed: seed >>> 0,
          uRelief: depth.relief * settings.texture.relief,
          uTone: settings.texture.tone,
          uSheen: depth.sheen,
          uRichTone: depth.richTone,
          uStain: grime.crossings * grime.opacity * 0.5 * meanCreep(grime.creep),
          uCreep: worldLattices(settings, cell, px, side).creep,
          uSpeckLattice: fitLattice(1.6 * px, side),
          uSpecks: glaze.specks,
          uSpeckDepth: glaze.speckDepth,
          uGlazeColor: rgb(glaze.color),
          uGrimeColor: rgb(grime.color),
          uWarm: rgb(settings.palette.warm),
        },
      },
    ],
    {},
  );
  const out = createCanvas(side, side);
  context2d(out).putImageData(
    new ImageData(new Uint8ClampedArray(pixels.buffer), side, side),
    0,
    0,
  );
  return out;
}
