// The image sources: SVG texts, or data URLs for raster images.
export type Assets = {
  frame: string;
  sprigs: string[];
  logos: Record<string, string>;
};

const ornamentFiles = {
  ...import.meta.glob<string>("/source/ornaments/*.svg", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
  ...import.meta.glob<string>("/source/ornaments/*.{png,webp}", {
    query: "?inline",
    import: "default",
    eager: true,
  }),
};
const logoFiles = {
  ...import.meta.glob<string>("/source/logos/*.svg", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
  ...import.meta.glob<string>("/source/logos/*.{png,webp}", {
    query: "?inline",
    import: "default",
    eager: true,
  }),
};

const basename = (path: string) => path.slice(path.lastIndexOf("/") + 1, path.lastIndexOf("."));

const byName = (files: Record<string, string>) =>
  Object.fromEntries(Object.entries(files).map(([path, source]) => [basename(path), source]));

const ornaments = byName(ornamentFiles);
const logos = byName(logoFiles);

const frame = ornaments["frame"];
if (!frame) throw new Error("source/ornaments/ has no frame image");

const sprigNumber = (name: string) => Number(name.replace("sprig-", ""));

export const assets: Assets = {
  frame,
  sprigs: Object.keys(ornaments)
    .filter((name) => name.startsWith("sprig-"))
    .sort((a, b) => sprigNumber(a) - sprigNumber(b))
    .map((name) => ornaments[name] ?? ""),
  logos,
};
