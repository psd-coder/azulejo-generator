import * as v from "valibot";
import { atom, computed, onSet } from "nanostores";
import { assets, type Assets } from "../assets";
import { DEFAULTS, type Settings } from "../engine/settings";
import { ImagesSchema, repairSettings, type Images } from "./settings-io";

export const STORAGE_KEY = "azulejo-settings-v2";
// Tile images are kept apart from the settings, so a slider change does not write them again.
// The key keeps its older name, so the saved images stay.
export const IMAGES_KEY = "azulejo-logos-v2";

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

type Saved<TValue> = { value: TValue; problem: string };

function readSettings(): Saved<Settings> {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === null) return { value: structuredClone(DEFAULTS), problem: "" };
    const { settings, rejected } = repairSettings(JSON.parse(saved));
    return { value: settings, problem: rejected && `Saved values reset to defaults: ${rejected}` };
  } catch (error) {
    return {
      value: structuredClone(DEFAULTS),
      problem: `Saved settings cannot be read: ${reason(error)}`,
    };
  }
}

function readImages(): Saved<Images> {
  try {
    const saved = localStorage.getItem(IMAGES_KEY);
    if (saved === null) return { value: {}, problem: "" };
    const parsed = v.safeParse(ImagesSchema, JSON.parse(saved));
    if (parsed.success) return { value: parsed.output, problem: "" };
    return { value: {}, problem: "Saved images are broken, so the tiles are blank" };
  } catch (error) {
    return { value: {}, problem: `Saved images cannot be read: ${reason(error)}` };
  }
}

const savedSettings = readSettings();
const savedImages = readImages();

export const $settings = atom<Settings>(savedSettings.value);
export const $images = atom<Images>(savedImages.value);

// What went wrong while reading the saved settings and images.
export const savedProblems = [savedSettings.problem, savedImages.problem].filter(Boolean);

type Stored = "settings" | "images";

// What went wrong while saving the settings and the images.
export const $saveProblems = atom<Record<Stored, string>>({ settings: "", images: "" });

function save(key: string, value: unknown, what: Stored) {
  let problem = "";
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    problem = `The ${what} cannot be saved in this browser: ${reason(error)}`;
  }
  $saveProblems.set({ ...$saveProblems.get(), [what]: problem });
}

onSet($settings, ({ newValue }) => save(STORAGE_KEY, newValue, "settings"));
onSet($images, ({ newValue }) => save(IMAGES_KEY, newValue, "images"));

// The label size that the tiles without their own style show in the latest preview. The labels
// share the size that fits the longest one, so it can be below the label size setting.
export const $sharedLabelSize = atom<number | null>(null);

export const $assets = computed($images, (images): Assets => ({
  ...assets,
  images: Object.fromEntries(Object.entries(images).map(([id, image]) => [id, image.source])),
}));
