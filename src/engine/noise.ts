// `period` makes a function repeat every `period` lattice units, so a texture built from it
// tiles without a seam. 0 means no repeat.

const wrap = (v: number, period: number) => (period > 0 ? ((v % period) + period) % period : v);

export function hash(x: number, y: number, seed: number): number {
  let h =
    Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const seedOf = (x: number, y: number, seed: number) =>
  Math.floor(hash(x, y, seed) * 0x7fffffff);

// `periodY` repeats along y when the two axes have different frequencies.
export function noise(x: number, y: number, seed: number, period = 0, periodY = period): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = wrap(xi, period);
  const y0 = wrap(yi, periodY);
  const x1 = wrap(xi + 1, period);
  const y1 = wrap(yi + 1, periodY);
  const a = hash(x0, y0, seed);
  const b = hash(x1, y0, seed);
  const c = hash(x0, y1, seed);
  const d = hash(x1, y1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// The lattice length closest to `length` that fits a whole number of times into `period`, and
// that number, which is the period to pass to the noise functions. A period of 0 keeps the
// length and means no repeat.
export function fitLattice(length: number, period: number): [number, number] {
  if (period <= 0) return [length, 0];
  const units = Math.max(1, Math.round(period / length));
  return [period / units, units];
}

// An octave with a repeat keeps its frequency close to the plain one and rounds its period to
// a whole number of lattice units.
function octave(frequency: number, period: number): [number, number] {
  if (period <= 0) return [frequency, 0];
  const wrapped = Math.round(period * frequency);
  return [wrapped / period, wrapped];
}

export function fbm(x: number, y: number, seed: number, period = 0): number {
  const [f2, p2] = octave(2.1, period);
  const [f4, p4] = octave(4.3, period);
  return (
    (noise(x, y, seed, period) * 4 +
      noise(x * f2, y * f2, seed + 1, p2) * 2 +
      noise(x * f4, y * f4, seed + 2, p4)) /
    7
  );
}

// The distance between the two nearest cell points, small along the cell borders.
export function voronoi(x: number, y: number, seed: number, period = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const hx = wrap(xi + i, period);
      const hy = wrap(yi + j, period);
      const cx = xi + i + hash(hx, hy, seed);
      const cy = yi + j + hash(hx, hy, seed + 7);
      const d = Math.hypot(x - cx, y - cy);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return f2 - f1;
}
