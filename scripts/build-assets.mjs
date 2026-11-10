// Packs the texture atlases, the source image and the logos into assets.js as data URLs.
// The generator runs from file://, where a canvas only stays exportable with inlined images.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(join(root, file));
const webp = (name) => `data:image/webp;base64,${read(`work/${name}.webp`).toString("base64")}`;

const LOGOS = [
  ["nanotags", "nanotags"],
  ["typed-channel", "typed-channel"],
  ["datavolve", "datavolve (placeholder mark)"],
  ["nanostores-devtools", "nanostores-devtools"],
  ["astro-pigment", "astro-pigment"],
  ["nano-stores", "Nano Stores"],
  ["httpie", "HTTPie"],
  ["aptos", "Aptos"],
  ["harmonizer", "Harmonizer"],
  ["oklch-color-picker", "OKLCH"],
];

// An SVG drawn through <img> takes its bitmap size from width/height, so each logo gets
// a large explicit size. Dark-mode rules and currentColor would change the logo's colours
// with the viewer's system theme, so both are fixed to the light version.
function normalizeSvg(svg) {
  const cleaned = svg
    .replace(/@media \(prefers-color-scheme: dark\)\s*{[^{}]*{[^{}]*}\s*}/g, "")
    .replace(/currentColor/g, "#000");
  const open = cleaned.match(/<svg[^>]*>/)[0];
  const viewBox = open.match(/viewBox="([^"]+)"/);
  let width;
  let height;
  if (viewBox) {
    [, , width, height] = viewBox[1].trim().split(/[\s,]+/).map(Number);
  } else {
    width = Number(open.match(/\swidth="([\d.]+)/)[1]);
    height = Number(open.match(/\sheight="([\d.]+)/)[1]);
  }
  const scale = 1024 / Math.max(width, height);
  let tag = open.replace(/\s(width|height|class)="[^"]*"/g, "");
  if (!viewBox) tag = tag.replace("<svg", `<svg viewBox="0 0 ${width} ${height}"`);
  tag = tag.replace(
    "<svg",
    `<svg width="${Math.round(width * scale)}" height="${Math.round(height * scale)}"`,
  );
  return cleaned.replace(open, tag);
}

const logos = {};
for (const [id, name] of LOGOS) {
  const svg = normalizeSvg(read(`source/logos/${id}.svg`).toString("utf8"));
  logos[id] = {
    name,
    url: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
  };
}

const assets = {
  atlas: { clean: webp("clean"), bare: webp("bare"), frame: webp("frame") },
  source: webp("source"),
  logos,
};

const out = join(root, "assets.js");
writeFileSync(out, `window.AZ_ASSETS = ${JSON.stringify(assets)};\n`);
console.log(`assets.js: ${(readFileSync(out).length / 1024 / 1024).toFixed(2)} MB`);
