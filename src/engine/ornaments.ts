// The border presets. The Baroque frame is the traced frame.svg. Every other border is built
// from tiles, as real cercaduras and frisos are: `border-<id>-edge` is one tile of the top strip
// with its outer edge at the top, and `border-<id>-corner` is the top left corner tile.
// `width` is the border width in tile widths at a frame size of 100%.
export const BORDERS = {
  frame: { label: "Baroque frame", width: 0 },
  lilies: { label: "Fleur-de-lis band", width: 0.5 },
  wanli: { label: "Wan-Li panels", width: 0.55 },
  checker: { label: "Checker band", width: 0.25 },
  acanthus: { label: "Acanthus scroll", width: 0.8 },
  fringe: { label: "Altar-cloth fringe", width: 0.6 },
  nouveau: { label: "Art Nouveau floral", width: 0.45 },
  rope: { label: "Twisted rope", width: 0.25 },
  strap: { label: "Strapwork", width: 0.55 },
  key: { label: "Greek key", width: 0.3 },
  sawtooth: { label: "Wolf's-tooth band", width: 0.25 },
  diamond: { label: "Diamond point", width: 0.5 },
  stars: { label: "Arista star band", width: 0.45 },
  chintamani: { label: "Chintamani", width: 0.5 },
  guilloche: { label: "Guilloche", width: 0.3 },
  kufic: { label: "Square kufic", width: 0.4 },
  deco: { label: "Art Deco steps", width: 0.35 },
  sicily: { label: "Sicilian quatrefoil", width: 0.55 },
  merlon: { label: "Reciprocal merlons", width: 0.3 },
  eggdart: { label: "Egg-and-dart", width: 0.3 },
  festoon: { label: "Scalloped festoon", width: 0.35 },
  zellige: { label: "Zellige star band", width: 0.5 },
  talavera: { label: "Puebla rosette", width: 0.4 },
  timurid: { label: "Timurid rosettes", width: 0.4 },
  peacock: { label: "Peacock-feather eyes", width: 0.35 },
  palmette: { label: "Antwerp palmettes", width: 0.5 },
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
  carnation: { label: "Carnation", joined: true },
  fret: { label: "Mock fret", joined: true },
  leaf: { label: "Leaf", joined: false },
  star: { label: "Little star", joined: true },
  halfstar: { label: "Half star", joined: true },
  dot: { label: "Dot", joined: true },
  trellis: { label: "Trellis", joined: true },
  rosette: { label: "Quarter rosette", joined: true },
  khatam: { label: "Eight-point star", joined: true },
  camelia: { label: "Camellia knot", joined: true },
  sunflower: { label: "Lisbon sunburst", joined: true },
  rings: { label: "Linked rings", joined: true },
  trefoil: { label: "Gothic trefoil", joined: false },
  fan: { label: "Deco fan", joined: false },
  berries: { label: "Three berries", joined: false },
  laceria: { label: "Lacería star", joined: true },
  winged: { label: "Winged leaf", joined: false },
  medallion: { label: "Lobed medallion", joined: true },
  pinwheel: { label: "Pinwheel", joined: true },
} as const;

export type MotifId = keyof typeof MOTIFS;

// The centre motifs, drawn upright in the middle of a tile without an image or label. `file` is
// the ornament: a centre figure of its own, `centre-<id>`, or a joined corner motif, which is
// already one square drawing with the same look on every side.
export const CENTRES = {
  none: { label: "None", file: null },
  tulip: { label: "Dutch tulip", file: "centre-tulip" },
  pomegranate: { label: "Pomegranate", file: "centre-pomegranate" },
  vase: { label: "Flower vase", file: "centre-vase" },
  roundel: { label: "Star roundel", file: "centre-roundel" },
  compass: { label: "Compass rose", file: "centre-compass" },
  bird: { label: "Bird on a sprig", file: "centre-bird" },
  ship: { label: "Sailing ship", file: "centre-ship" },
  swallow: { label: "Swallow", file: "centre-swallow" },
  rooster: { label: "Barcelos rooster", file: "centre-rooster" },
  sardine: { label: "Sardine", file: "centre-sardine" },
  windmill: { label: "Windmill", file: "centre-windmill" },
  anchor: { label: "Anchor", file: "centre-anchor" },
  shell: { label: "Scallop shell", file: "centre-shell" },
  grapes: { label: "Grapes", file: "centre-grapes" },
  lemons: { label: "Lemon branch", file: "centre-lemons" },
  cypress: { label: "Cypress", file: "centre-cypress" },
  spray: { label: "Carnation spray", file: "centre-spray" },
  sun: { label: "Sun", file: "centre-sun" },
  armillary: { label: "Armillary sphere", file: "centre-armillary" },
  crown: { label: "Crown", file: "centre-crown" },
  heart: { label: "Talavera heart", file: "centre-heart" },
  rosette: { label: "Rosette", file: "corner-rosette" },
  khatam: { label: "Eight-point star", file: "corner-khatam" },
  halfstar: { label: "Large star", file: "corner-halfstar" },
  camelia: { label: "Camellia knot", file: "corner-camelia" },
  medallion: { label: "Lobed medallion", file: "corner-medallion" },
  laceria: { label: "Lacería star", file: "corner-laceria" },
  sunflower: { label: "Lisbon sunburst", file: "corner-sunflower" },
  lily: { label: "Four lilies", file: "corner-lily" },
  carnation: { label: "Four carnations", file: "corner-carnation" },
} as const satisfies Record<string, { label: string; file: string | null }>;

export type CentreId = keyof typeof CENTRES;

export const BORDER_IDS = Object.keys(BORDERS).filter((id): id is BorderId => id in BORDERS);
export const MOTIF_IDS = Object.keys(MOTIFS).filter((id): id is MotifId => id in MOTIFS);
export const CENTRE_IDS = Object.keys(CENTRES).filter((id): id is CentreId => id in CENTRES);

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
export const CENTRE_OPTIONS = optionsOf(CENTRES, CENTRE_IDS);
