// The border presets. The Baroque frame is the traced frame.svg. Every other border is built
// from tiles, as real cercaduras and frisos are: `border-<id>-edge` is one tile of the top strip
// with its outer edge at the top, and `border-<id>-corner` is the top left corner tile.
// `width` is the border width in tile widths at a frame size of 100%.
export const BORDERS = {
  frame: { label: "Baroque frame", width: 0 },
  lilies: { label: "Fleur-de-lis band", width: 0.5 },
  wanli: { label: "Wan-Li panels", width: 0.55 },
  checker: { label: "Checker band", width: 0.25 },
} as const;

export type BorderId = keyof typeof BORDERS;

export const isTiledBorder = (id: BorderId) => id !== "frame";

// The corner motifs. Mixed sprigs are sprig-1 to sprig-9, and each corner of a tile picks one.
// Every other motif is `corner-<id>`. An inset motif sits inside each corner with jitter, drawn
// for the top left corner. A joined motif is the whole motif centred on the corner where four
// tiles meet, so each tile shows one quarter of it.
export const MOTIFS = {
  sprigs: { label: "Mixed sprigs", joined: false },
  ox: { label: "Ox-head", joined: true },
  spider: { label: "Spider", joined: true },
  lily: { label: "Fleur-de-lis", joined: true },
} as const;

export type MotifId = keyof typeof MOTIFS;

export const BORDER_IDS = Object.keys(BORDERS).filter((id): id is BorderId => id in BORDERS);
export const MOTIF_IDS = Object.keys(MOTIFS).filter((id): id is MotifId => id in MOTIFS);

// The options of a preset list for a pane field, by label.
function optionsOf<TId extends string>(
  presets: Record<TId, { label: string }>,
  ids: readonly TId[],
): Record<string, TId> {
  const options: Record<string, TId> = {};
  for (const id of ids) options[presets[id].label] = id;
  return options;
}

export const BORDER_OPTIONS = optionsOf(BORDERS, BORDER_IDS);
export const MOTIF_OPTIONS = optionsOf(MOTIFS, MOTIF_IDS);
