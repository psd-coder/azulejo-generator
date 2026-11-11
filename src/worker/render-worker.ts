import { createTypedRpcChannel, requests } from "typed-channel";
import { createPostMessageTransport } from "typed-channel/transports/postMessage";
import { RenderCache } from "../engine/canvas";
import { layout } from "../engine/geometry";
import { render, type RenderAssets } from "../engine/render";
import type { Settings } from "../engine/settings";
import { nextTask } from "../engine/steps";
import { renderTexture } from "../engine/texture";
import { fontFaces } from "./fonts";
import {
  transferring,
  type ImageType,
  type NoMessages,
  type PageRequests,
  type PreviewSlot,
  type WorkerRequests,
} from "./protocol";

const FONT_WAIT_MS = 1500;
const JPEG_QUALITY = 0.92;

const transport = createPostMessageTransport<NoMessages>(transferring(self));
const channel = createTypedRpcChannel(transport, requests<WorkerRequests, PageRequests>());

const manifests = new Map<number, RenderAssets>();
const textures = new RenderCache();

const rasterize: RenderAssets["rasterize"] = (request) => channel.request("rasterize", request);

const fontsReady = Promise.race([
  fontFaces,
  new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS)),
]);

function assetsOf(id: number): RenderAssets {
  const assets = manifests.get(id);
  if (!assets) throw new Error(`the worker has no assets with the id ${id}`);
  return assets;
}

// A render starts after the messages that are already waiting, so a burst of changes aborts
// the renders it made out of date before they start.
async function start(signal: AbortSignal): Promise<void> {
  await nextTask();
  signal.throwIfAborted();
  await fontsReady;
}

// The texture changes only with the values listed in the key, so a drag of any other slider
// reuses the last texture.
function previewTexture(settings: Settings, scale: number, slot: PreviewSlot, signal: AbortSignal) {
  const { grid, texture, glaze, grime, surface, depth, palette } = settings;
  const { cell, column } = layout(settings, scale);
  const key = JSON.stringify([
    scale,
    cell,
    column,
    grid.seed,
    texture,
    glaze,
    grime,
    surface,
    depth,
    palette,
  ]);
  const blob = textures.get(key, slot, signal, async (signal) => {
    const canvas = await renderTexture(settings, scale, signal);
    return canvas.convertToBlob();
  });
  return blob.then((value) => {
    textures.sweep(slot);
    return { key, blob: value };
  });
}

async function encode(canvas: OffscreenCanvas, type: ImageType) {
  const blob = await canvas.convertToBlob({ type, quality: JPEG_QUALITY });
  return { blob, width: canvas.width, height: canvas.height };
}

// A render may use any assets that the page set before, so every manifest stays. A manifest
// holds a few numbers for each image.
channel.handle("setAssets", ({ id, manifest }) => {
  manifests.set(id, { ...manifest, rasterize });
});

channel.handle("renderPreview", async (request, { signal }) => {
  const { settings, scale, assets, generation, slot } = request;
  await start(signal);
  const [canvas, texture] = await Promise.all([
    render(settings, scale, assetsOf(assets), { signal, slot }),
    request.texture ? previewTexture(settings, scale, slot, signal) : null,
  ]);
  return { generation, image: canvas.transferToImageBitmap(), texture };
});

channel.handle("renderImage", async ({ settings, assets }, { signal }) => {
  await start(signal);
  const canvas = await render(settings, 1, assetsOf(assets), { signal, slot: "export" });
  return encode(canvas, "image/png");
});

channel.handle("renderTexture", async ({ settings, scale, type }, { signal }) => {
  await start(signal);
  return encode(await renderTexture(settings, scale, signal), type);
});
