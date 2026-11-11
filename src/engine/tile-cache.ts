// The tiles of the last render of each slot, before the wall fades. A render copies the tiles
// whose key did not change and draws only the others.
//
// `valid` holds the keys of the tiles whose pixels are complete in `pixels`. A key includes the
// position and size of its tile, and the tiles of one layout do not overlap. A render first
// drops every key that its own layout lacks, and adds the key of a tile only after the tile is
// drawn. So after any render, finished or aborted, each valid key belongs to the layout of that
// render and its pixels are intact.
type SlotTiles = {
  width: number;
  height: number;
  pixels: Uint8ClampedArray<ArrayBuffer>;
  valid: Set<string>;
};

const slots = new Map<string, SlotTiles>();
const queues = new Map<string, Promise<void>>();

// Runs the renders of one slot one after another, so two renders never draw into the same
// pixels. An aborted render stops at its next checkpoint, so the next one waits only briefly.
export async function inSlotOrder<TResult>(
  slot: string,
  work: () => Promise<TResult>,
): Promise<TResult> {
  const before = queues.get(slot) ?? Promise.resolve();
  let release = () => {};
  const done = new Promise<void>((resolve) => (release = resolve));
  queues.set(
    slot,
    before.then(() => done),
  );
  await before;
  try {
    return await work();
  } finally {
    release();
  }
}

export function slotTiles(slot: string, width: number, height: number): SlotTiles {
  const known = slots.get(slot);
  if (known && known.width === width && known.height === height) return known;
  const fresh = {
    width,
    height,
    pixels: new Uint8ClampedArray(width * height * 4),
    valid: new Set<string>(),
  };
  slots.set(slot, fresh);
  return fresh;
}

// Keeps only the keys of `layoutKeys` valid.
export function keepKeys(tiles: SlotTiles, layoutKeys: string[]): void {
  const wanted = new Set(layoutKeys);
  for (const key of tiles.valid) if (!wanted.has(key)) tiles.valid.delete(key);
}

// A 64-bit hash of paint pixels as two 32-bit FNV-1a hashes with different offsets.
export function hashBytes(bytes: Uint8ClampedArray): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ bytes.length;
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i]!;
    a = Math.imul(a ^ byte, 0x01000193);
    b = Math.imul(b ^ byte, 0x5bd1e995);
  }
  return `${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}
