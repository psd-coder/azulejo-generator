import type { PostMessageTarget } from "typed-channel/transports/postMessage";
import type { RasterRequest } from "../engine/render";
import type { Settings } from "../engine/settings";
import type { AssetManifest } from "../images";

// The page and the worker only send requests. A request is cancelled by aborting its signal.
export type NoMessages = Record<never, never>;

// The fast and the sharp preview keep their cached paint apart, and so do the probe renders.
export type PreviewSlot = "fast" | "sharp" | "probe";

export type ImageType = "image/png" | "image/jpeg";

// `assets` is the id of a manifest that the page set before. `generation` comes back with the
// result, so the page can drop the result of a preview that is out of date.
export type PreviewRequest = {
  settings: Settings;
  scale: number;
  assets: number;
  generation: number;
  slot: PreviewSlot;
  texture: boolean;
};

// The texture of the preview as a PNG. Equal keys mean equal textures.
export type PreviewTexture = { key: string; blob: Blob };

// `texture` is null when the request did not ask for it. `labelSize` is the label size that the
// tiles without their own style show, as a share of the tile.
export type Preview = {
  generation: number;
  image: ImageBitmap;
  texture: PreviewTexture | null;
  labelSize: number;
};

export type ExportedImage = { blob: Blob; width: number; height: number };

export type WorkerRequests = {
  setAssets: (params: { id: number; manifest: AssetManifest }) => void;
  renderPreview: (params: PreviewRequest) => Preview;
  renderImage: (params: { settings: Settings; assets: number }) => ExportedImage;
  renderTexture: (params: { settings: Settings; scale: number; type: ImageType }) => ExportedImage;
};

export type PageRequests = {
  rasterize: (request: RasterRequest) => ImageBitmap;
};

type Port = {
  postMessage: (message: unknown, options: { transfer: Transferable[] }) => void;
  addEventListener: (type: "message", listener: (event: MessageEvent) => void) => void;
  removeEventListener: (type: "message", listener: (event: MessageEvent) => void) => void;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

// The bitmaps in the payload of a message, or in the fields of its payload.
function bitmapsOf(message: unknown): ImageBitmap[] {
  if (!isRecord(message)) return [];
  const { payload } = message;
  if (payload instanceof ImageBitmap) return [payload];
  if (!isRecord(payload)) return [];
  return Object.values(payload).filter((value) => value instanceof ImageBitmap);
}

// A post message target that moves bitmaps to the other side instead of copying them.
export function transferring(port: Port): PostMessageTarget {
  return {
    postMessage: (message) => port.postMessage(message, { transfer: bitmapsOf(message) }),
    addEventListener: (type, listener) => port.addEventListener(type, listener),
    removeEventListener: (type, listener) => port.removeEventListener(type, listener),
  };
}
