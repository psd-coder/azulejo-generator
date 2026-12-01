import {
  BORDER_IDS,
  CENTRE_IDS,
  CENTRES,
  isTiledBorder,
  MOTIF_IDS,
  type BorderId,
  type CentreId,
  type MotifId,
} from "./engine/ornaments";

// The image sources: SVG texts, or data URLs for raster images. The ornaments come with the app,
// and the tile images come from the config.
export type Assets = {
  frame: string;
  borders: Partial<Record<BorderId, { edge: string; corner: string }>>;
  motifs: Partial<Record<MotifId, string[]>>;
  centres: Partial<Record<CentreId, string>>;
  images: Record<string, string>;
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
const basename = (path: string) => path.slice(path.lastIndexOf("/") + 1, path.lastIndexOf("."));

const byName = (files: Record<string, string>) =>
  Object.fromEntries(Object.entries(files).map(([path, source]) => [basename(path), source]));

const ornaments = byName(ornamentFiles);

const frame = ornaments["frame"];
if (!frame) throw new Error("source/ornaments/ has no frame image");

const sprigNumber = (name: string) => Number(name.replace("sprig-", ""));

const sprigs = Object.keys(ornaments)
  .filter((name) => name.startsWith("sprig-"))
  .sort((a, b) => sprigNumber(a) - sprigNumber(b))
  .map((name) => ornaments[name] ?? "");

function ornament(name: string): string {
  const source = ornaments[name];
  if (!source) throw new Error(`source/ornaments/ has no ${name} image`);
  return source;
}

export const assets: Assets = {
  frame,
  borders: Object.fromEntries(
    BORDER_IDS.filter(isTiledBorder).map((id) => [
      id,
      { edge: ornament(`border-${id}-edge`), corner: ornament(`border-${id}-corner`) },
    ]),
  ),
  motifs: Object.fromEntries(
    MOTIF_IDS.map((id) => [id, id === "sprigs" ? sprigs : [ornament(`corner-${id}`)]]),
  ),
  centres: Object.fromEntries(
    CENTRE_IDS.flatMap((id) => {
      const file = CENTRES[id].file;
      return file ? [[id, ornament(file)]] : [];
    }),
  ),
  images: {},
};
