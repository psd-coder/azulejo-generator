import { atom, computed, onSet } from "nanostores";
import { assets, type Assets } from "../assets";
import { DEFAULTS, type Settings } from "../engine/settings";
import { parseSettings } from "./settings-io";

export const STORAGE_KEY = "azulejo-procedural-v1";

export type Upload = { name: string; source: string };

type Saved = { settings: Settings; problem: string };

function readSaved(): Saved {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === null) return { settings: structuredClone(DEFAULTS), problem: "" };
    const parsed = parseSettings(saved);
    if (!parsed.ok) return { settings: structuredClone(DEFAULTS), problem: parsed.error };
    const problem = parsed.rejected.length
      ? `Saved values reset to defaults: ${parsed.rejected.join("; ")}`
      : "";
    return { settings: parsed.settings, problem };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      settings: structuredClone(DEFAULTS),
      problem: `Saved settings cannot be read: ${reason}`,
    };
  }
}

const saved = readSaved();

export const $settings = atom<Settings>(saved.settings);

// What went wrong while reading the saved settings, or "".
export const savedSettingsProblem = saved.problem;

onSet($settings, ({ newValue }) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newValue));
  } catch (error) {
    console.warn("Settings cannot be saved", error);
  }
});

// The label size that the tiles without their own style show in the latest preview. The labels
// share the size that fits the longest one, so it can be below the label size setting.
export const $sharedLabelSize = atom<number | null>(null);

// Logo files picked in this session, by logo id. They are gone after a reload.
export const $uploads = atom<Record<string, Upload>>({});

export const $assets = computed($uploads, (uploads): Assets => ({
  ...assets,
  logos: {
    ...assets.logos,
    ...Object.fromEntries(Object.entries(uploads).map(([id, upload]) => [id, upload.source])),
  },
}));
