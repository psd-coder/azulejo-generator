import { context2d, createCanvas } from "./canvas";
import { layout } from "./geometry";
import { clamp, mix, smoothstep } from "./math";
import { fbm, fitLattice, noise } from "./noise";
import type { Settings } from "./settings";
import { checkpoint } from "./steps";
import {
  glazeField,
  glazeGloss,
  glazeHeight,
  glazeWash,
  sceneColors,
  warmPatch,
  worldLattices,
} from "./tile";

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

// The glaze of the wall without its tiles: the same tone, wash, surface and stains, with no
// grout, bevels or tile edges. It repeats without a seam, and the site repeats it under the
// hero image. `scale` 1 gives the export.
export async function renderTexture(
  settings: Settings,
  scale: number,
  signal: AbortSignal,
): Promise<OffscreenCanvas> {
  const lay = layout(settings, scale);
  const { cell, px } = lay;
  const side = Math.round((settings.texture.size * lay.column) / PAGE_COLUMN);
  const seed = settings.grid.seed + TEXTURE_SEED;
  const field = glazeField(settings, seed, cell, px, side / cell);
  const height = new Float32Array(side * side);
  for (let y = 0; y < side; y++) {
    await checkpoint(signal);
    for (let x = 0; x < side; x++)
      height[y * side + x] = glazeHeight(field, x / cell, y / cell, 0, 0);
  }
  const heightAt = (x: number, y: number) =>
    height[((y + side) % side) * side + ((x + side) % side)]!;

  const { glaze, grime, depth } = settings;
  const colors = sceneColors(settings);
  const [creepLength, creepPeriod] = worldLattices(settings, cell, px, side).creep;
  const [speckLength, speckPeriod] = fitLattice(1.6 * px, side);
  const stain = grime.crossings * grime.opacity * 0.5 * meanCreep(grime.creep);
  const speckLimit = 1 - glaze.specks * 0.012;

  const out = createCanvas(side, side);
  const ctx = context2d(out);
  const image = ctx.createImageData(side, side);
  const data = image.data;
  for (let y = 0; y < side; y++) {
    await checkpoint(signal);
    for (let x = 0; x < side; x++) {
      const u = x / cell;
      const v = y / cell;
      const hx = ((heightAt(x + 1, y) - heightAt(x - 1, y)) / 2) * px;
      const hy = ((heightAt(x, y + 1) - heightAt(x, y - 1)) / 2) * px;
      const lit = depth.relief * (hx + hy) * 0.22;
      const shade = clamp(1 + lit, 0.6, 1.35);
      const sheen = depth.sheen * smoothstep(0.01, 0.1, lit);
      const wash = glazeWash(field, u, v);
      const warm = depth.richTone * warmPatch(field, u, v) * 0.35;
      const gloss = glazeGloss(field, u, v);
      const creep =
        stain *
        smoothstep(0.38, 0.72, fbm(x / creepLength, y / creepLength, seed + 107, creepPeriod));
      const speckNoise = noise(x / speckLength, y / speckLength, seed + 91, speckPeriod);
      const speck = glaze.specks > 0 && speckNoise > speckLimit ? 1 - glaze.speckDepth : 1;
      const o = (y * side + x) * 4;
      for (let c = 0; c < 3; c++) {
        let g = mix(colors.glaze[c]!, colors.warm[c]!, warm) * wash * speck;
        g = mix(g, colors.grime[c]!, creep * 0.35);
        g *= shade;
        g += (255 - g) * (gloss * 0.35 + sheen);
        data[o + c] = g;
      }
      data[o + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return out;
}
