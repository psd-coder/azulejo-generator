import type { Hex, PaletteSettings, Settings } from "../engine/settings";

type SchemeColors = Omit<PaletteSettings, "cream" | "biscuit"> & { glaze: Hex };

// Colour schemes after historical tile palettes, from Portugal, Spain, the Netherlands, Italy,
// the Ottoman world, Persia, Central Asia, Morocco, Victorian Britain and Art Deco. A scheme
// holds two paint hues and an outline, so a tradition with more hues keeps its two main ones.
// A scheme sets the paint and glaze colours, and leaves the paint white point and the bare
// biscuit as they are.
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
  Iznik: {
    paintLight: "#a1bbde",
    paintDark: "#1c3f8c",
    accentLight: "#eba08a",
    accentDark: "#c0412b",
    outline: "#2a3a36",
    warm: "#ebe0c8",
    glaze: "#f4f2ea",
  },
  Kütahya: {
    paintLight: "#9fd8c8",
    paintDark: "#1f8f7c",
    accentLight: "#e3a587",
    accentDark: "#b0461e",
    outline: "#2b1d10",
    warm: "#efe0c2",
    glaze: "#f6eddc",
  },
  Samarkand: {
    paintLight: "#a8d8d8",
    paintDark: "#2a9aa6",
    accentLight: "#8f93cc",
    accentDark: "#2b2e86",
    outline: "#1f2160",
    warm: "#eadfc8",
    glaze: "#f2efe8",
  },
  Safavid: {
    paintLight: "#a9d4dc",
    paintDark: "#2f7f93",
    accentLight: "#ecd98a",
    accentDark: "#c2a02e",
    outline: "#1c1c18",
    warm: "#eadbb8",
    glaze: "#f3ecdc",
  },
  "Hispano-Moresque": {
    paintLight: "#ddb098",
    paintDark: "#9a4f2e",
    accentLight: "#9fb0cf",
    accentDark: "#233a6e",
    outline: "#3a2414",
    warm: "#e9d3b0",
    glaze: "#f2ead8",
  },
  Zellige: {
    paintLight: "#8fcab4",
    paintDark: "#1f7a5a",
    accentLight: "#e2a0aa",
    accentDark: "#8a2f3e",
    outline: "#1c1a2c",
    warm: "#e9dfc9",
    glaze: "#f3f1ea",
  },
  Encaustic: {
    paintLight: "#d6aa86",
    paintDark: "#6a3618",
    accentLight: "#e8c87e",
    accentDark: "#b8862e",
    outline: "#2a1d16",
    warm: "#dcc39a",
    glaze: "#eadcbc",
  },
  "De Morgan": {
    paintLight: "#9fcbe6",
    paintDark: "#2457b0",
    accentLight: "#b8c98a",
    accentDark: "#4f6a2a",
    outline: "#2a3418",
    warm: "#eedcb4",
    glaze: "#f3ecdc",
  },
  "Art Deco": {
    paintLight: "#a3c9b6",
    paintDark: "#1f5a55",
    accentLight: "#ecd394",
    accentDark: "#b8913f",
    outline: "#1e1f1f",
    warm: "#ece0c6",
    glaze: "#f3efe4",
  },
  "Lisbon 1960s": {
    paintLight: "#bfdbe6",
    paintDark: "#3f74a3",
    accentLight: "#9fd3dc",
    accentDark: "#0a6a86",
    outline: "#2c3e5c",
    warm: "#e6e2d0",
    glaze: "#f0efe8",
  },
  Damascus: {
    paintLight: "#a9b8dc",
    paintDark: "#2e4a96",
    accentLight: "#c3c8a8",
    accentDark: "#5b6447",
    outline: "#22282a",
    warm: "#e8dcc0",
    glaze: "#f2ecdc",
  },
  Deruta: {
    paintLight: "#a6d0c4",
    paintDark: "#2a6a62",
    accentLight: "#f0e08a",
    accentDark: "#c9a62a",
    outline: "#1f3566",
    warm: "#ead8b0",
    glaze: "#f2ead6",
  },
  Paterna: {
    paintLight: "#a9d2c2",
    paintDark: "#2a7a68",
    accentLight: "#c9b2ae",
    accentDark: "#5a3c3c",
    outline: "#2a1b1d",
    warm: "#e8dabd",
    glaze: "#efeadf",
  },
} satisfies Record<string, SchemeColors>;

export type SchemeName = keyof typeof COLOR_SCHEMES;

export const CUSTOM_SCHEME = "Custom";

export const isSchemeName = (name: string): name is SchemeName => name in COLOR_SCHEMES;

export const SCHEME_NAMES = Object.keys(COLOR_SCHEMES).filter(isSchemeName);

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
