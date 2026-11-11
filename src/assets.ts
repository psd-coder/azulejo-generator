// The image sources: SVG texts, or data URLs for raster images.
export type Assets = {
  frame: string;
  sprigs: string[];
  logos: Record<string, string>;
};

const ornaments = import.meta.glob<string>("/source/ornaments/*.svg", {
  query: "?raw",
  import: "default",
  eager: true,
});
const logoFiles = import.meta.glob<string>("/source/logos/*.svg", {
  query: "?raw",
  import: "default",
  eager: true,
});

const basename = (path: string) => path.slice(path.lastIndexOf("/") + 1, path.lastIndexOf("."));

const frame = ornaments["/source/ornaments/frame.svg"];
if (!frame) throw new Error("source/ornaments/frame.svg is missing");

const sprigNumber = (path: string) => Number(basename(path).replace("sprig-", ""));

export const assets: Assets = {
  frame,
  sprigs: Object.keys(ornaments)
    .filter((path) => basename(path).startsWith("sprig-"))
    .sort((a, b) => sprigNumber(a) - sprigNumber(b))
    .map((path) => ornaments[path] ?? ""),
  logos: Object.fromEntries(
    Object.entries(logoFiles).map(([path, text]) => [basename(path), text]),
  ),
};
