export function createCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function context2d(
  c: HTMLCanvasElement,
  options?: CanvasRenderingContext2DSettings,
): CanvasRenderingContext2D {
  const ctx = c.getContext("2d", options);
  if (!ctx) throw new Error("the browser gave no 2D canvas context");
  return ctx;
}

export async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

export const svgUrl = (svg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

// Keeps what one render built for the next render. Entries the last render did not ask for
// are dropped, so slider changes do not pile up stale canvases.
export class RenderCache {
  #entries = new Map<string, Promise<unknown>>();
  #used = new Set<string>();

  get<TValue>(key: string, make: () => Promise<TValue>): Promise<TValue> {
    this.#used.add(key);
    let entry = this.#entries.get(key);
    if (!entry) {
      entry = make();
      entry.catch(() => this.#entries.delete(key));
      this.#entries.set(key, entry);
    }
    // Each key always maps to the value its own `make` produced.
    return entry as Promise<TValue>;
  }

  sweep(): void {
    for (const key of this.#entries.keys()) if (!this.#used.has(key)) this.#entries.delete(key);
    this.#used.clear();
  }
}
