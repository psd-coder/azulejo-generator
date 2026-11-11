import { createTypedRpcChannel, requests } from "typed-channel";
import { createPostMessageTransport } from "typed-channel/transports/postMessage";
import type { Assets } from "../assets";
import type { Settings } from "../engine/settings";
import { manifestOf, rasterize } from "../images";
import {
  transferring,
  type ExportedImage,
  type ImageType,
  type NoMessages,
  type Preview,
  type PreviewSlot,
  type WorkerRequests,
  type PageRequests,
} from "./protocol";

// The page side of the render worker. Every render runs in the worker, so the page stays
// responsive while it renders. Aborting the signal of a call stops its render in the worker.

const worker = new Worker(new URL("./render-worker.ts", import.meta.url), { type: "module" });
const transport = createPostMessageTransport<NoMessages>(transferring(worker));
const channel = createTypedRpcChannel(transport, requests<PageRequests, WorkerRequests>());

channel.handle("rasterize", (request) => rasterize(request));

// A worker that fails to load or throws outside a request fails every call, so the page shows
// the error instead of waiting forever.
const failed = new Promise<never>((_, reject) => {
  worker.addEventListener("error", (event) => {
    reject(new Error(event.message || "the render worker failed to start"));
  });
});
failed.catch(() => undefined);

const untilFailed = <TValue>(value: Promise<TValue>) => Promise.race([value, failed]);

const assetIds = new WeakMap<Assets, Promise<number>>();
let nextAssetId = 0;

// Sends the assets to the worker once, and gives the id that renders refer to them by.
function assetsId(assets: Assets): Promise<number> {
  let id = assetIds.get(assets);
  if (!id) {
    const value = nextAssetId++;
    id = manifestOf(assets)
      .then((manifest) => untilFailed(channel.request("setAssets", { id: value, manifest })))
      .then(() => value);
    id.catch(() => assetIds.delete(assets));
    assetIds.set(assets, id);
  }
  return id;
}

export type PreviewParams = {
  settings: Settings;
  assets: Assets;
  scale: number;
  generation: number;
  slot: PreviewSlot;
  texture: boolean;
};

export async function renderPreview(
  { assets, ...params }: PreviewParams,
  signal: AbortSignal,
): Promise<Preview> {
  const id = await assetsId(assets);
  signal.throwIfAborted();
  return untilFailed(channel.request("renderPreview", { ...params, assets: id }, { signal }));
}

// The export image, a PNG at full size.
export async function renderImage(settings: Settings, assets: Assets): Promise<ExportedImage> {
  const id = await assetsId(assets);
  return untilFailed(channel.request("renderImage", { settings, assets: id }));
}

export const renderTexture = (
  settings: Settings,
  scale: number,
  type: ImageType,
): Promise<ExportedImage> =>
  untilFailed(channel.request("renderTexture", { settings, scale, type }));
