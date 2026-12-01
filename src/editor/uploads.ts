import { imageUrl, loadImage } from "../images";
import type { ImageFile } from "./settings-io";

export const IMAGE_EXTENSIONS = [".svg", ".png", ".jpg", ".jpeg", ".webp"];

function dataUrlOf(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("the file reader returned no data URL"));
    };
    reader.onerror = () => reject(reader.error ?? new Error("the file cannot be read"));
    reader.readAsDataURL(blob);
  });
}

// An uploaded image file. An SVG is kept as its text, and other images as data URLs.
export async function readImageFile(file: File): Promise<ImageFile> {
  const source = file.type === "image/svg+xml" ? await file.text() : await dataUrlOf(file);
  try {
    await loadImage(imageUrl(source));
  } catch (error) {
    throw new Error(`${file.name} cannot be decoded`, { cause: error });
  }
  return { name: file.name, source };
}
