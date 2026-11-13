import type { Hex, PaletteSettings, Settings } from "../engine/settings";

type SchemeColors = Omit<PaletteSettings, "cream" | "biscuit"> & { glaze: Hex };

// Colour schemes after historical tile palettes: cobalt blue, copper green, manganese purple,
// Naples yellow and iron orange. A scheme sets the paint and glaze colours, and leaves the
// paint white point and the bare biscuit as they are.
export const COLOR_SCHEMES = {
  "Blue and yellow": {
    paintLight: "#96b6ec",
    paintDark: "#0e2e84",
    accentLight: "#fcd656",
    accentDark: "#d6760e",
    outline: "#1c2642",
    warm: "#e8cc9c",
    glaze: "#f8ebd3",
  },
  "Lisbon blue and white": {
    paintLight: "#8fb0e6",
    paintDark: "#0d2a73",
    accentLight: "#7d9fdc",
    accentDark: "#1f4fa8",
    outline: "#172340",
    warm: "#e6dcc4",
    glaze: "#f3f1ea",
  },
  Manganese: {
    paintLight: "#b496b2",
    paintDark: "#3a2140",
    accentLight: "#e8c45a",
    accentDark: "#b0761e",
    outline: "#2a1a2a",
    warm: "#e6d3b5",
    glaze: "#f4efe6",
  },
  "Polychrome with green": {
    paintLight: "#93b0e3",
    paintDark: "#16357d",
    accentLight: "#8cc183",
    accentDark: "#2f6b3a",
    outline: "#1f2a3d",
    warm: "#e8d6b0",
    glaze: "#f5f0e4",
  },
  "Delft blue": {
    paintLight: "#9bb3dd",
    paintDark: "#142a5c",
    accentLight: "#7f9dd0",
    accentDark: "#2a4f9c",
    outline: "#0f1d3d",
    warm: "#dfe0d4",
    glaze: "#eef1ee",
  },
  "Seville cuerda seca": {
    paintLight: "#8fbf8f",
    paintDark: "#1f4a2a",
    accentLight: "#e0a94a",
    accentDark: "#9a5f16",
    outline: "#2b2220",
    warm: "#e7d3ac",
    glaze: "#f3ecdc",
  },
  Pombaline: {
    paintLight: "#a6bfe8",
    paintDark: "#163a80",
    accentLight: "#ecc75a",
    accentDark: "#5f8a40",
    outline: "#1d2a44",
    warm: "#e8d8b4",
    glaze: "#f5f1e6",
  },
  "Art Nouveau": {
    paintLight: "#a9c7a2",
    paintDark: "#2f4f30",
    accentLight: "#dcb45a",
    accentDark: "#7a4a68",
    outline: "#2a2a24",
    warm: "#e6d6b2",
    glaze: "#f4eedf",
  },
} satisfies Record<string, SchemeColors>;

export type SchemeName = keyof typeof COLOR_SCHEMES;

export const CUSTOM_SCHEME = "Custom";

export const isSchemeName = (name: string): name is SchemeName => name in COLOR_SCHEMES;

const SCHEME_NAMES = Object.keys(COLOR_SCHEMES).filter(isSchemeName);

const COLOR_KEYS = [
  "paintLight",
  "paintDark",
  "accentLight",
  "accentDark",
  "outline",
  "warm",
  "glaze",
] as const satisfies readonly (keyof SchemeColors)[];

const colorsOf = ({ palette, glaze }: Settings): SchemeColors => ({
  paintLight: palette.paintLight,
  paintDark: palette.paintDark,
  accentLight: palette.accentLight,
  accentDark: palette.accentDark,
  outline: palette.outline,
  warm: palette.warm,
  glaze: glaze.color,
});

// The scheme whose colours the settings have, or "Custom" after the user tuned a colour.
export function schemeOf(settings: Settings): SchemeName | typeof CUSTOM_SCHEME {
  const current = colorsOf(settings);
  const same = (scheme: SchemeColors) =>
    COLOR_KEYS.every((key) => current[key].toLowerCase() === scheme[key].toLowerCase());
  return SCHEME_NAMES.find((name) => same(COLOR_SCHEMES[name])) ?? CUSTOM_SCHEME;
}

export function applyScheme(settings: Settings, name: SchemeName): void {
  const { glaze, ...palette } = COLOR_SCHEMES[name];
  Object.assign(settings.palette, palette);
  settings.glaze.color = glaze;
}

export const SCHEME_OPTIONS = Object.fromEntries(
  [CUSTOM_SCHEME, ...SCHEME_NAMES].map((name) => [name, name]),
);
