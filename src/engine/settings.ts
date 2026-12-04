import {
  BORDER_OPTIONS,
  CENTRE_OPTIONS,
  MOTIF_OPTIONS,
  type BorderId,
  type CentreId,
  type MotifId,
} from "./ornaments";

export type Hex = `#${string}`;
export const COLOR_MODES = ["mono", "tonal", "accent", "original"] as const;
export type ColorMode = (typeof COLOR_MODES)[number];
export const FONTS = [
  "Quicksand",
  "Outfit",
  "Nunito",
  "Martian Mono",
  "Encode Sans Expanded",
  "Playfair Display",
] as const;
export type EdgeProfile = "facet" | "round";

// `width` is in CSS pixels.
// A height of 0 leaves the height of the image to the panel and the walls.
export type ImageSettings = {
  width: number;
  height: number;
  background: Hex;
  transparent: boolean;
};

// The exports have `density` image pixels for each CSS pixel.
export type ExportSettings = { density: number };

export type GridSettings = { cols: number; rows: number; tileRatio: number; seed: number };

// The wall sizes are in CSS pixels. The fade runs over a share of the wall on each side.
export type WallSettings = {
  top: number;
  right: number;
  bottom: number;
  left: number;
  fadeStart: number;
  fadeEnd: number;
  opacity: number;
  sprigs: boolean;
  centres: boolean;
};

// `frameSize` is a percent of the frame size that fits the grid width, or of the preset width
// of a tiled border.
export type PanelSettings = { border: BorderId; frameSize: number; shadow: number };

export type TextureSettings = {
  size: number;
  tone: number;
  relief: number;
  grain: number;
  wrinkles: number;
};

export type GlazeSettings = {
  color: Hex;
  tone: number;
  hue: number;
  wash: number;
  gloss: number;
  specks: number;
  speckDepth: number;
};

export type ShapeSettings = {
  profile: EdgeProfile;
  bevel: number;
  corner: number;
  wobble: number;
  edgeFine: number;
  tilt: number;
  shift: number;
  rotate: number;
  chips: number;
};

export type GroutSettings = {
  color: Hex;
  width: number;
  jitter: number;
  shadow: number;
  shadowLength: number;
  shadowSoftness: number;
  edgeShade: number;
  edgeShadeReach: number;
  mottle: number;
};

export type WearSettings = { amount: number; width: number; edgeDark: number };

export type GrimeSettings = {
  amount: number;
  color: Hex;
  patch: number;
  crossings: number;
  reach: number;
  spread: number;
  variation: number;
  creep: number;
  opacity: number;
};

export type SurfaceSettings = {
  crackle: number;
  crackCells: number;
  crackWidth: number;
  undulation: number;
  ripple: number;
  rippleScale: number;
  rippleLines: number;
  rippleWidth: number;
  peel: number;
};

export type DepthSettings = {
  relief: number;
  paintRelief: number;
  waves: number;
  richTone: number;
  joint: number;
  dome: number;
  slant: number;
  sheen: number;
};

export type PaletteSettings = {
  paintLight: Hex;
  paintDark: Hex;
  accentLight: Hex;
  accentDark: Hex;
  outline: Hex;
  warm: Hex;
  cream: Hex;
  biscuit: Hex;
};

export type PaintingSettings = {
  ornamentTone: number;
  logoTone: number;
  edgeBlur: number;
  innerBlur: number;
  lightBlur: number;
  darkBlur: number;
  yellowEdgeBlur: number;
  yellowInnerBlur: number;
  navyBlur: number;
  darkWeight: number;
  lightWeight: number;
  rimWeight: number;
  mottle: number;
  mottleScale: number;
  highlight: number;
  shadow: number;
  yellowRim: number;
  navyOpacity: number;
  streakStep: number;
  streakGrain: number;
  streakLength: number;
  streakContrast: number;
  inkWobble: number;
  frameJitter: number;
  inkDensity: number;
  inkOpacity: number;
  wornSpecks: number;
  grain: number;
  seed: number;
};

// `size` is the width of the centre motif, as a share of the tile. `x` and `y` move it from the
// middle of the tile, as shares of the tile width and height.
export type CentreSettings = { motif: CentreId; size: number; x: number; y: number };

export type SprigSettings = {
  motif: MotifId;
  size: number;
  sizeJitter: number;
  rotate: number;
  inset: number;
  insetJitter: number;
};

export type TileImageStyle = {
  size: number;
  x: number;
  y: number;
};

export type LabelStyle = {
  font: string;
  weight: number;
  italic: boolean;
  size: number;
  lineHeight: number;
  tracking: number;
  y: number;
  color: Hex;
  maxWidth: number;
  wrapHyphen: boolean;
};

export type TileStyle = {
  colorMode: ColorMode;
  logoSize: number;
  logoX: number;
  logoY: number;
  font: string;
  labelSize: number;
  tracking: number;
  labelY: number;
};

export type TileSettings = {
  logo: string;
  label: string;
  colorMode: ColorMode;
  override: boolean;
  // The cells that the tile covers to the right and down from its own cell, itself included.
  spanCols: number;
  spanRows: number;
  style: TileStyle;
};

export type Settings = {
  image: ImageSettings;
  grid: GridSettings;
  wall: WallSettings;
  panel: PanelSettings;
  export: ExportSettings;
  texture: TextureSettings;
  glaze: GlazeSettings;
  shape: ShapeSettings;
  grout: GroutSettings;
  wear: WearSettings;
  grime: GrimeSettings;
  surface: SurfaceSettings;
  depth: DepthSettings;
  palette: PaletteSettings;
  painting: PaintingSettings;
  sprigs: SprigSettings;
  centre: CentreSettings;
  logo: TileImageStyle;
  label: LabelStyle;
  tiles: TileSettings[];
};

const IMAGE_STYLE: TileImageStyle = { size: 0.5, x: 0, y: 0.43 };
const LABEL: LabelStyle = {
  font: "Quicksand",
  weight: 600,
  italic: false,
  size: 0.12,
  lineHeight: 1.16,
  tracking: 0,
  y: 0.78,
  color: "#172951",
  maxWidth: 0.84,
  wrapHyphen: true,
};

export function globalTileStyle(
  image: TileImageStyle,
  label: LabelStyle,
  colorMode: ColorMode,
): TileStyle {
  return {
    colorMode,
    logoSize: image.size,
    logoX: image.x,
    logoY: image.y,
    font: label.font,
    labelSize: label.size,
    tracking: label.tracking,
    labelY: label.y,
  };
}

const DEFAULT_COLOR_MODE: ColorMode = "accent";

const tile = (
  image: string,
  label: string,
  imageStyle = IMAGE_STYLE,
  labelStyle = LABEL,
): TileSettings => ({
  logo: image,
  label,
  colorMode: DEFAULT_COLOR_MODE,
  override: false,
  spanCols: 1,
  spanRows: 1,
  style: globalTileStyle(imageStyle, labelStyle, DEFAULT_COLOR_MODE),
});

export const blankTile = (settings: Settings): TileSettings =>
  tile("", "", settings.logo, settings.label);

export const DEFAULTS: Settings = {
  image: { width: 1200, height: 0, background: "#f2ecde", transparent: true },
  grid: { cols: 3, rows: 3, tileRatio: 100, seed: 1 },
  wall: {
    top: 120,
    right: 120,
    bottom: 120,
    left: 120,
    fadeStart: 0,
    fadeEnd: 1,
    opacity: 1,
    sprigs: false,
    centres: false,
  },
  panel: { border: "frame", frameSize: 100, shadow: 0 },
  export: { density: 2 },
  texture: { size: 384, tone: 0, relief: 2, grain: 0.2, wrinkles: 0.3 },
  glaze: {
    color: "#f8ebd3",
    tone: 0.0245,
    hue: 0.0092,
    wash: 0.05,
    gloss: 0.235,
    specks: 0.225,
    speckDepth: 0.22,
  },
  shape: {
    profile: "facet",
    bevel: 0.0231,
    corner: 0.023,
    wobble: 0.0046,
    edgeFine: 0.00295,
    tilt: 0.0046,
    shift: 0.0049,
    rotate: 0.425,
    chips: 0.45,
  },
  grout: {
    color: "#d2c2a8",
    width: 0.0129,
    jitter: 0.0036,
    shadow: 0.45,
    shadowLength: 0.02,
    shadowSoftness: 0.8,
    edgeShade: 0.12,
    edgeShadeReach: 0.004,
    mottle: 0.1,
  },
  wear: { amount: 0.525, width: 0.023, edgeDark: 0.072 },
  grime: {
    amount: 0.345,
    color: "#8d785d",
    patch: 0.28,
    crossings: 2.2,
    reach: 0.04,
    spread: 0.5,
    variation: 0.7,
    creep: 0.45,
    opacity: 0.5,
  },
  surface: {
    crackle: 0.08,
    crackCells: 9,
    crackWidth: 0.05,
    undulation: 0.43,
    ripple: 0.15,
    rippleScale: 10,
    rippleLines: 2,
    rippleWidth: 0.1,
    peel: 0.059,
  },
  depth: {
    relief: 0.8,
    paintRelief: 1.2,
    waves: 0.4,
    richTone: 0.35,
    joint: 0,
    dome: 0,
    slant: 0,
    sheen: 0,
  },
  palette: {
    paintLight: "#96b6ec",
    paintDark: "#0e2e84",
    accentLight: "#fcd656",
    accentDark: "#d6760e",
    outline: "#1c2642",
    warm: "#e8cc9c",
    cream: "#fae9cd",
    biscuit: "#ccaa80",
  },
  painting: {
    ornamentTone: 0.55,
    logoTone: 0.85,
    edgeBlur: 0.35,
    innerBlur: 4,
    lightBlur: 2.6,
    darkBlur: 2,
    yellowEdgeBlur: 0.35,
    yellowInnerBlur: 7,
    navyBlur: 0.5,
    darkWeight: 0.4,
    lightWeight: 0.3,
    rimWeight: 0.4,
    mottle: 0.25,
    mottleScale: 34,
    highlight: 0.45,
    shadow: 0.1,
    yellowRim: 0.85,
    navyOpacity: 0.95,
    streakStep: 2,
    streakGrain: 2.6,
    streakLength: 8,
    streakContrast: 3,
    inkWobble: 0.86,
    frameJitter: 3,
    inkDensity: 0.6,
    inkOpacity: 1,
    wornSpecks: 0,
    grain: 0,
    seed: 0,
  },
  sprigs: {
    motif: "sprigs",
    size: 0.27,
    sizeJitter: 0.03,
    rotate: 0.04,
    inset: 0.035,
    insetJitter: 0.012,
  },
  centre: { motif: "none", size: 0.5, x: 0, y: 0 },
  logo: IMAGE_STYLE,
  label: LABEL,
  tiles: Array.from({ length: 9 }, () => tile("", "")),
};

export type RangeField = { label: string; min: number; max: number; step: number; hint?: string };
export type OptionsField<TValue> = { label: string; options: Record<string, TValue> };
export type InputField = { label: string };
export type FieldFor<TValue> = [TValue] extends [number]
  ? RangeField | OptionsField<TValue>
  : [TValue] extends [boolean]
    ? InputField
    : InputField | OptionsField<TValue>;

export type FolderSchema<TFolder> = {
  title: string;
  expanded: boolean;
  fields: { [TKey in keyof TFolder]: FieldFor<TFolder[TKey]> };
};

type ObjectFolder = Exclude<keyof Settings, "tiles">;

export type Schema = { [TKey in ObjectFolder]: FolderSchema<Settings[TKey]> } & {
  tiles: FolderSchema<Omit<TileSettings, "style">> & {
    style: FolderSchema<TileStyle>;
  };
};

const range = (label: string, min: number, max: number, step: number): RangeField => ({
  label,
  min,
  max,
  step,
});

const COLOR_MODE_FIELD: OptionsField<ColorMode> = {
  label: "Image colours",
  options: {
    "One colour": "mono",
    "Tonal paint": "tonal",
    "Paint and accent": "accent",
    "Original colours": "original",
  },
};

const FONT_FIELD: OptionsField<string> = {
  label: "Font",
  options: Object.fromEntries(FONTS.map((font) => [font, font])),
};

// The units of the tile image and label fields.
const SHORTER_SIDE = "A share of the shorter side of the tile.";
const FROM_MIDDLE = "A share of the tile width, from the middle of the tile.";
const FROM_TOP = "A share of the tile height, from the top of the tile.";
const TILE_WIDTH = "A share of the tile width.";
const FROM_MIDDLE_DOWN = "A share of the tile height, from the middle of the tile.";
const PHOTO_PX = "In pixels of a tile photo 327 pixels wide, so it scales with the tile.";

export const SCHEMA: Schema = {
  image: {
    title: "Image",
    expanded: true,
    fields: {
      width: {
        ...range("Width, CSS px", 320, 4000, 1),
        hint: "The walls on the left and right stretch by a few pixels, so the image has this width exactly. Without side walls the image is as wide as the panel.",
      },
      height: {
        ...range("Height, CSS px", 0, 4000, 1),
        hint: "0 lets the grid set the height. Another height makes the panel fit it too, and the walls above and below stretch so the image has this height exactly. Without walls above and below the image is as tall as the panel.",
      },
      background: { label: "Background colour" },
      transparent: { label: "Transparent around the panel" },
    },
  },
  grid: {
    title: "Grid",
    expanded: true,
    fields: {
      cols: range("Columns", 2, 8, 1),
      rows: range("Rows", 1, 5, 1),
      tileRatio: range("Tile height, %", 60, 140, 1),
      seed: range("Seed", 1, 9999, 1),
    },
  },
  wall: {
    title: "Wall",
    expanded: true,
    fields: {
      top: range("Top, CSS px", 0, 1000, 1),
      right: range("Right, CSS px", 0, 1000, 1),
      bottom: range("Bottom, CSS px", 0, 1000, 1),
      left: range("Left, CSS px", 0, 1000, 1),
      fadeStart: {
        ...range("Fade start", 0, 1, 0.01),
        hint: "The wall starts to fade out at this share of the wall on each side, counted from the frame.",
      },
      fadeEnd: {
        ...range("Fade end", 0, 1, 0.01),
        hint: "The wall has faded out fully at this share of the wall on each side.",
      },
      opacity: range("Opacity", 0, 1, 0.01),
      sprigs: { label: "Corner motifs on wall tiles" },
      centres: { label: "Centre motifs on wall tiles" },
    },
  },
  panel: {
    title: "Panel",
    expanded: true,
    fields: {
      border: { label: "Border", options: BORDER_OPTIONS },
      frameSize: {
        ...range("Frame size, %", 50, 200, 1),
        hint: "At 100% the frame grows with the columns, as in the source. Within 25% of that the top and bottom strips stretch to fit, and further away they fold.",
      },
      shadow: range("Shadow", 0, 0.6, 0.01),
    },
  },
  export: {
    title: "Export",
    expanded: true,
    fields: {
      density: { label: "Density", options: { "1x": 1, "2x": 2, "3x": 3 } },
    },
  },
  tiles: {
    title: "Tiles",
    expanded: true,
    fields: {
      logo: { label: "Image" },
      label: { label: "Label" },
      colorMode: COLOR_MODE_FIELD,
      override: { label: "Override style" },
      spanCols: range("Columns spanned", 1, 8, 1),
      spanRows: range("Rows spanned", 1, 5, 1),
    },
    style: {
      title: "Style",
      expanded: true,
      fields: {
        colorMode: COLOR_MODE_FIELD,
        logoSize: range("Image size", 0.1, 0.9, 0.005),
        logoX: range("Image X offset", -0.3, 0.3, 0.005),
        logoY: range("Image Y", 0.1, 0.9, 0.005),
        font: FONT_FIELD,
        labelSize: range("Label size", 0.03, 0.25, 0.001),
        tracking: range("Tracking, em", -0.1, 0.3, 0.005),
        labelY: range("Label Y", 0.5, 0.98, 0.005),
      },
    },
  },
  logo: {
    title: "Tile image",
    expanded: false,
    fields: {
      size: { ...range("Size", 0.1, 0.9, 0.005), hint: SHORTER_SIDE },
      x: { ...range("X offset", -0.3, 0.3, 0.005), hint: FROM_MIDDLE },
      y: { ...range("Y", 0.1, 0.9, 0.005), hint: FROM_TOP },
    },
  },
  label: {
    title: "Label",
    expanded: false,
    fields: {
      font: FONT_FIELD,
      weight: range("Weight", 100, 900, 100),
      italic: { label: "Italic" },
      size: { ...range("Size", 0.03, 0.25, 0.001), hint: SHORTER_SIDE },
      lineHeight: range("Line height, em", 0.8, 2, 0.01),
      tracking: range("Tracking, em", -0.1, 0.3, 0.005),
      y: { ...range("Y", 0.5, 0.98, 0.005), hint: FROM_TOP },
      color: { label: "Colour" },
      maxWidth: { ...range("Max width", 0.3, 1, 0.01), hint: "A share of the tile width." },
      wrapHyphen: { label: "Wrap at hyphen" },
    },
  },
  texture: {
    title: "Texture",
    expanded: false,
    fields: {
      size: range("Repeat width, CSS px", 128, 1024, 8),
      tone: range("Tone patches", 0, 1, 0.01),
      relief: {
        ...range("Relief scale", 0, 4, 0.05),
        hint: "Multiplies Relief in the Depth folder. The texture also takes the sheen and warm tone of Depth, the specks of Glaze and the grime.",
      },
      grain: range("Grain", 0, 0.5, 0.005),
      wrinkles: range("Wrinkles", 0, 1, 0.01),
    },
  },
  glaze: {
    title: "Glaze",
    expanded: false,
    fields: {
      color: { label: "Glaze colour" },
      tone: range("Tone spread", 0, 0.1, 0.0005),
      hue: range("Hue spread", 0, 0.05, 0.0005),
      wash: range("Uneven wash", 0, 0.2, 0.005),
      gloss: range("Glaze highlights", 0, 1, 0.005),
      specks: range("Specks", 0, 1, 0.005),
      speckDepth: range("Speck darkness", 0, 1, 0.01),
    },
  },
  shape: {
    title: "Tile shape",
    expanded: false,
    fields: {
      profile: { label: "Edge profile", options: { Facet: "facet", Round: "round" } },
      bevel: { ...range("Bevel", 0, 0.08, 0.0005), hint: TILE_WIDTH },
      corner: { ...range("Corner radius", 0, 0.1, 0.0005), hint: TILE_WIDTH },
      wobble: range("Edge wobble", 0, 0.02, 0.0001),
      edgeFine: range("Fine edge wobble", 0, 0.01, 0.00005),
      tilt: range("Edge tilt", 0, 0.02, 0.0001),
      shift: { ...range("Offset from lattice", 0, 0.02, 0.0001), hint: TILE_WIDTH },
      rotate: range("Rotation, degrees", 0, 2, 0.005),
      chips: range("Chips", 0, 2, 0.01),
    },
  },
  grout: {
    title: "Grout",
    expanded: false,
    fields: {
      color: { label: "Grout colour" },
      width: { ...range("Width", 0, 0.05, 0.0001), hint: TILE_WIDTH },
      jitter: range("Width jitter", 0, 0.01, 0.0001),
      shadow: range("Shadow", 0, 1, 0.001),
      shadowLength: { ...range("Shadow length", 0, 0.08, 0.0005), hint: TILE_WIDTH },
      shadowSoftness: range("Shadow softness", 0, 1, 0.01),
      edgeShade: range("Shade along all edges", 0, 1, 0.005),
      edgeShadeReach: { ...range("Edge shade reach", 0, 0.05, 0.0005), hint: TILE_WIDTH },
      mottle: range("Grout mottle", 0, 0.5, 0.005),
    },
  },
  wear: {
    title: "Wear",
    expanded: false,
    fields: {
      amount: range("Worn edges", 0, 1, 0.005),
      width: { ...range("Worn width", 0, 0.1, 0.0005), hint: TILE_WIDTH },
      edgeDark: range("Thin glaze at edges", 0, 0.3, 0.001),
    },
  },
  grime: {
    title: "Grime",
    expanded: false,
    fields: {
      amount: range("Grime in seams", 0, 1, 0.005),
      color: { label: "Grime colour" },
      patch: { ...range("Patch size", 0.05, 1, 0.01), hint: TILE_WIDTH },
      crossings: range("Grime where joints meet", 0, 4, 0.05),
      reach: { ...range("Reach around a junction", 0, 0.5, 0.005), hint: TILE_WIDTH },
      spread: { ...range("Reach along the joints", 0, 1, 0.005), hint: TILE_WIDTH },
      variation: range("Variation between junctions", 0, 1, 0.01),
      creep: range("Creep into tiles", 0, 1, 0.005),
      opacity: range("Junction grime opacity", 0, 1, 0.01),
    },
  },
  surface: {
    title: "Surface",
    expanded: false,
    fields: {
      crackle: range("Crackle", 0, 0.5, 0.005),
      crackCells: range("Crackle cells", 2, 30, 1),
      crackWidth: range("Crack width", 0.01, 0.2, 0.005),
      undulation: range("Undulation", 0, 2, 0.01),
      ripple: range("Ripples", 0, 1, 0.005),
      rippleScale: range("Ripple scale", 2, 30, 0.5),
      rippleLines: range("Ripple lines", 1, 6, 0.5),
      rippleWidth: range("Ripple width", 0.01, 0.3, 0.005),
      peel: range("Orange peel", 0, 0.3, 0.001),
    },
  },
  depth: {
    title: "Depth",
    expanded: false,
    fields: {
      relief: range("Relief", 0, 2, 0.01),
      paintRelief: range("Paint relief", 0, 3, 0.05),
      waves: range("Uneven glaze", 0, 2, 0.05),
      richTone: range("Warm tone", 0, 1, 0.05),
      joint: range("Deeper joints", 0, 1, 0.05),
      dome: range("Dome", 0, 1, 0.05),
      slant: range("Slant", 0, 1, 0.05),
      sheen: range("Sheen", 0, 1, 0.05),
    },
  },
  palette: {
    title: "Palette",
    expanded: false,
    fields: {
      paintLight: { label: "Paint, light" },
      paintDark: { label: "Paint, dark" },
      accentLight: { label: "Accent, light" },
      accentDark: { label: "Accent, dark" },
      outline: { label: "Outline" },
      warm: { label: "Warm glaze" },
      cream: { label: "Paint white point" },
      biscuit: { label: "Bare biscuit" },
    },
  },
  painting: {
    title: "Painting",
    expanded: false,
    fields: {
      ornamentTone: {
        ...range("Ornament tone", 0, 1, 0.01),
        hint: "Where the paint of the frame, borders and motifs sits between Paint, light (0) and Paint, dark (1).",
      },
      logoTone: {
        ...range("Image tone", 0, 1, 0.01),
        hint: "Where the paint of the tile images sits between Paint, light (0) and Paint, dark (1).",
      },
      edgeBlur: { ...range("Paint edge blur", 0, 3, 0.05), hint: PHOTO_PX },
      innerBlur: { ...range("Paint rim blur", 0, 12, 0.1), hint: PHOTO_PX },
      lightBlur: { ...range("Light layer blur", 0, 8, 0.1), hint: PHOTO_PX },
      darkBlur: { ...range("Dark layer blur", 0, 8, 0.1), hint: PHOTO_PX },
      yellowEdgeBlur: { ...range("Accent edge blur", 0, 3, 0.05), hint: PHOTO_PX },
      yellowInnerBlur: { ...range("Accent rim blur", 0, 16, 0.1), hint: PHOTO_PX },
      navyBlur: { ...range("Outline blur", 0, 3, 0.05), hint: PHOTO_PX },
      darkWeight: range("Dark layer weight", 0, 1, 0.01),
      lightWeight: range("Light layer weight", 0, 1, 0.01),
      rimWeight: range("Dark edges", 0, 1, 0.01),
      mottle: range("Paint mottle", 0, 1, 0.01),
      mottleScale: { ...range("Paint mottle scale", 4, 100, 1), hint: PHOTO_PX },
      highlight: range("Streak highlight", 0, 1, 0.01),
      shadow: range("Streak shadow", 0, 1, 0.01),
      yellowRim: range("Accent rim weight", 0, 1, 0.01),
      navyOpacity: range("Outline opacity", 0, 1, 0.01),
      streakStep: { ...range("Streak step", 0.5, 6, 0.1), hint: PHOTO_PX },
      streakGrain: { ...range("Streak grain", 0.5, 8, 0.1), hint: PHOTO_PX },
      streakLength: range("Streak length, steps", 1, 16, 1),
      streakContrast: range("Streak contrast", 0, 6, 0.1),
      inkWobble: { ...range("Paint edge wobble", 0, 4, 0.01), hint: PHOTO_PX },
      frameJitter: { ...range("Frame paint offset", 0, 8, 0.1), hint: PHOTO_PX },
      inkDensity: range("Uneven paint", 0, 1, 0.01),
      inkOpacity: range("Ink opacity", 0.3, 1, 0.01),
      wornSpecks: range("Worn specks", 0, 1, 0.01),
      grain: range("Paint grain", 0, 0.6, 0.01),
      seed: range("Paint seed", 0, 99, 1),
    },
  },
  sprigs: {
    title: "Corner motifs",
    expanded: false,
    fields: {
      motif: { label: "Corner motif", options: MOTIF_OPTIONS },
      size: {
        ...range("Size", 0, 0.5, 0.005),
        hint: "A share of the shorter side of the tile. A joined motif reaches this far into each of the four tiles that meet at its corner. Jitter and inset only move mixed sprigs.",
      },
      sizeJitter: range("Size jitter", 0, 0.1, 0.005),
      rotate: range("Rotation jitter, rad", 0, 0.3, 0.005),
      inset: { ...range("Inset", 0, 0.15, 0.001), hint: SHORTER_SIDE },
      insetJitter: range("Inset jitter", 0, 0.05, 0.001),
    },
  },
  centre: {
    title: "Centre motif",
    expanded: false,
    fields: {
      motif: { label: "Centre motif", options: CENTRE_OPTIONS },
      size: {
        ...range("Size", 0.1, 0.9, 0.005),
        hint: "A share of the shorter side of the tile. The motif sits in the middle of every panel tile without an image or label.",
      },
      x: { ...range("Offset X", -0.3, 0.3, 0.005), hint: FROM_MIDDLE },
      y: { ...range("Offset Y", -0.3, 0.3, 0.005), hint: FROM_MIDDLE_DOWN },
    },
  },
};
