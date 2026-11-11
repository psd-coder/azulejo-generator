import { loadImage } from "../images";
import type { Upload } from "./state";

const UPLOAD_ID = "upload-";

export function isUploadId(id: string): boolean {
  return id.startsWith(UPLOAD_ID);
}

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
// that ends in `#<file name>`. The engine takes data URLs, which keep working after the blob
// URL is revoked.
export async function pickTileLogo(
  image: HTMLImageElement,
): Promise<{ id: string; upload: Upload }> {
  const hash = image.src.indexOf("#");
  const url = hash < 0 ? image.src : image.src.slice(0, hash);
  const name = hash < 0 ? "logo" : decodeURIComponent(image.src.slice(hash + 1));
  const response = await fetch(url);
  const source = await dataUrlOf(await response.blob());
  URL.revokeObjectURL(url);
  await loadImage(source);
  return { id: `${UPLOAD_ID}${Date.now().toString(36)}`, upload: { name, source } };
}
