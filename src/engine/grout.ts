import type { Layout } from "./geometry";
import { runPasses } from "./gpu";
import { rgb } from "./math";
import { hash } from "./noise";
import type { Settings } from "./settings";

// The values of one junction for grout.frag, in its order. Each junction takes its random values
// from its place on the seam lattice, so the preview and the export agree.
function junctionValues(lay: Layout, settings: Settings): number[] {
  const { cell } = lay;
  const { reach, spread, variation } = settings.grime;
  const seed = settings.grid.seed;
  const vary = (n: number, i: number, j: number) =>
    1 - variation + variation * hash(i, j, seed + n);
  return lay.junctions.flatMap(({ x, y, i, j, arms }) => {
    const around = cell * reach * vary(131, i, j);
    const joints = arms.flatMap((span, a) => {
      if (span <= 0) return [0, 0];
      const length = Math.min(span * 0.9, cell * spread * vary(141 + a, i, j));
      return [length, vary(151 + a, i, j)];
    });
    const farthest = Math.max(around, ...joints.filter((_, k) => k % 2 === 0)) + cell * 0.05;
    return [x, y, around, vary(121, i, j), farthest, ...joints];
  });
}

// Shades the grout of the whole image, with grout.frag: the shadow that the tiles cast into the
// joints, the shade near every tile edge and the grime where joints meet. The alpha of `pixels`
// is the share of each pixel that a tile covers, so the grout is where it is below 1.
export function shadeGrout(pixels: Uint8ClampedArray, lay: Layout, settings: Settings) {
  const { cell } = lay;
  const { grout, grime } = settings;
  const junctions = junctionValues(lay, settings);
  const sized = { w: lay.width, h: lay.height };
  const out = runPasses(
    [
      {
        program: "grout",
        outputs: [{ name: "uColor", format: "rgba8" }],
        ...sized,
        uniforms: {
          uSize: [lay.width, lay.height],
          uWorldSeed: settings.grid.seed >>> 0,
          uCell: cell,
          uGroutHalf: Math.max(0.5, (grout.width * cell) / 2),
          uShadow: grout.shadow,
          uShadowLength: grout.shadowLength * cell,
          uShadowSoftness: grout.shadowSoftness,
          uEdgeShade: grout.edgeShade,
          uEdgeReach: grout.edgeShadeReach * cell,
          uJoint: settings.depth.joint,
          uJunctionCount: lay.junctions.length,
          uGrime: grime.crossings * grime.opacity,
          uGrimeColor: rgb(grime.color).map((c) => c / 255),
        },
      },
    ],
    {
      data: {
        uImage: { format: "rgba8", ...sized, data: pixels },
        uJunctions: {
          format: "r32f",
          w: Math.max(1, junctions.length),
          h: 1,
          data: new Float32Array(junctions.length > 0 ? junctions : [0]),
        },
      },
    },
  );
  pixels.set(out);
}
