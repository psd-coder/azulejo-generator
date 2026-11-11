import { workerFonts } from "../engine/canvas";

// The label fonts of the settings. A worker has no style sheets, so it adds the faces of this
// style sheet to its own font set.
const FONTS_CSS =
  "https://fonts.googleapis.com/css2?family=Encode+Sans+Expanded:wght@400;600;800&family=Martian+Mono:wght@400;600&family=Nunito:wght@400;600;800&family=Outfit:wght@400;500;600&family=Playfair+Display:ital,wght@0,400;0,600;0,700;1,400;1,600;1,700&family=Quicksand:wght@400;500;600;700&display=swap";

function descriptor(block: string, name: string): string | undefined {
  return block.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]?.trim();
}

// Each block of the style sheet is one face: a family in one style and weight range, for one
// range of characters.
async function addFaces(): Promise<void> {
  const response = await fetch(FONTS_CSS);
  if (!response.ok) throw new Error(`the label fonts did not load: HTTP ${response.status}`);
  const fonts = workerFonts();
  for (const [, block = ""] of (await response.text()).matchAll(/@font-face\s*{([^}]*)}/g)) {
    const family = descriptor(block, "font-family")?.replace(/^['"]|['"]$/g, "");
    const src = descriptor(block, "src");
    if (!family || !src) continue;
    const face = new FontFace(family, src, {
      style: descriptor(block, "font-style") ?? "normal",
      weight: descriptor(block, "font-weight") ?? "normal",
      unicodeRange: descriptor(block, "unicode-range") ?? "U+0-10FFFF",
    });
    fonts.add(face);
  }
}

// Without the faces the labels fall back to another font, and the render goes on.
export const fontFaces: Promise<void> = addFaces().catch((error: unknown) => {
  console.warn("The label fonts are missing", error);
});
