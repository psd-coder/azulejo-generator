export type Picture = OffscreenCanvas | ImageBitmap;

export function createCanvas(w: number, h: number): OffscreenCanvas {
  return new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

export function context2d(
  c: OffscreenCanvas,
  options?: CanvasRenderingContext2DSettings,
): OffscreenCanvasRenderingContext2D {
  const ctx = c.getContext("2d", options);
  if (!ctx) throw new Error("the browser gave no 2D canvas context");
  return ctx;
}

// The fonts of the worker that renders.
export function workerFonts(): FontFaceSet {
  if ("fonts" in self && self.fonts instanceof FontFaceSet) return self.fonts;
  throw new Error("this context has no font set");
}

type Entry = {
  value: Promise<unknown>;
  controller: AbortController;
  waiters: number;
  settled: boolean;
};

// Stops waiting for `value` when `signal` aborts, and leaves `value` running.
function untilAborted<TValue>(value: Promise<TValue>, signal: AbortSignal): Promise<TValue> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    value.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

// Keeps what one render built for the next renders. Several renders can wait for the same
// entry, so an entry stops building only when every render that waits for it has aborted.
// Renders come in slots, such as the fast and the sharp preview. An entry stays while the
// last render of some slot used it, so the slots do not push each other's entries out.
export class RenderCache {
  #entries = new Map<string, Entry>();
  #used = new Map<string, Set<string>>();

  get<TValue>(
    key: string,
    slot: string,
    signal: AbortSignal,
    make: (signal: AbortSignal) => Promise<TValue>,
  ): Promise<TValue> {
    let used = this.#used.get(`next:${slot}`);
    if (!used) {
      used = new Set();
      this.#used.set(`next:${slot}`, used);
    }
    used.add(key);
    let entry = this.#entries.get(key);
    if (!entry) {
      const controller = new AbortController();
      const created: Entry = {
        value: make(controller.signal),
        controller,
        waiters: 0,
        settled: false,
      };
      created.value.then(
        () => (created.settled = true),
        () => {
          if (this.#entries.get(key) === created) this.#entries.delete(key);
        },
      );
      this.#entries.set(key, created);
      entry = created;
    }
    if (!entry.settled) {
      const waiting = entry;
      waiting.waiters++;
      signal.addEventListener(
        "abort",
        () => {
          waiting.waiters--;
          if (waiting.waiters > 0 || waiting.settled) return;
          waiting.controller.abort(signal.reason);
          // A render that asks for the key from now on builds it again.
          if (this.#entries.get(key) === waiting) this.#entries.delete(key);
        },
        { once: true },
      );
    }
    // Each key always maps to the value its own `make` produced.
    return untilAborted(entry.value as Promise<TValue>, signal);
  }

  // Ends a render of `slot`: from now on, the slot keeps only the entries this render used.
  sweep(slot: string): void {
    this.#used.set(slot, this.#used.get(`next:${slot}`) ?? new Set());
    this.#used.delete(`next:${slot}`);
    const kept = new Set([...this.#used.values()].flatMap((keys) => [...keys]));
    for (const key of this.#entries.keys()) if (!kept.has(key)) this.#entries.delete(key);
  }
}
