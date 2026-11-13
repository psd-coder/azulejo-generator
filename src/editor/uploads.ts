import { imageUrl, loadImage } from "../images";
import type { LogoFile } from "./settings-io";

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

// A logo file that the image control picked. The control gives an image with a blob URL
// that ends in `#<file name>`. An SVG is kept as its text, and other images as data URLs.
export async function pickTileLogo(
  image: HTMLImageElement,
): Promise<{ id: string; logo: LogoFile }> {
  const hash = image.src.indexOf("#");
  const url = hash < 0 ? image.src : image.src.slice(0, hash);
  const name = hash < 0 ? "logo" : decodeURIComponent(image.src.slice(hash + 1));
  const response = await fetch(url);
  const blob = await response.blob();
  URL.revokeObjectURL(url);
  const source = blob.type === "image/svg+xml" ? await blob.text() : await dataUrlOf(blob);
  await loadImage(imageUrl(source));
  return { id: `logo-${Date.now().toString(36)}`, logo: { name, source } };
}
