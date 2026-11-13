precision highp float;
precision highp int;
precision highp sampler2D;

// The integer hash of noise.ts. Unsigned multiplication wraps like Math.imul, so the bits are
// the same as in JavaScript.
uint hashBits(int x, int y, uint seed) {
  uint h = (uint(x) * 374761393u) ^ (uint(y) * 668265263u) ^ (seed * 2246822519u);
  h = (h ^ (h >> 13u)) * 1274126177u;
  return h ^ (h >> 16u);
}

float hash01(int x, int y, uint seed) {
  return float(hashBits(x, y, seed)) * (1.0 / 4294967296.0);
}

// The integer division of GLSL is undefined for negative numbers, so the wrap uses floats.
int wrapLattice(int v, int period) {
  if (period <= 0) return v;
  return v - period * int(floor(float(v) / float(period)));
}

float noise2(float x, float y, uint seed, int period, int periodY) {
  float xi = floor(x);
  float yi = floor(y);
  float xf = x - xi;
  float yf = y - yi;
  float u = xf * xf * (3.0 - 2.0 * xf);
  float v = yf * yf * (3.0 - 2.0 * yf);
  int ix = int(xi);
  int iy = int(yi);
  int x0 = wrapLattice(ix, period);
  int y0 = wrapLattice(iy, periodY);
  int x1 = wrapLattice(ix + 1, period);
  int y1 = wrapLattice(iy + 1, periodY);
  float a = hash01(x0, y0, seed);
  float b = hash01(x1, y0, seed);
  float c = hash01(x0, y1, seed);
  float d = hash01(x1, y1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

float noise2(float x, float y, uint seed, int period) {
  return noise2(x, y, seed, period, period);
}

float noise2(float x, float y, uint seed) {
  return noise2(x, y, seed, 0, 0);
}

int roundInt(float v) {
  return int(floor(v + 0.5));
}

float fbm(float x, float y, uint seed, int period) {
  float f2 = 2.1;
  float f4 = 4.3;
  int p2 = 0;
  int p4 = 0;
  if (period > 0) {
    p2 = roundInt(float(period) * f2);
    p4 = roundInt(float(period) * f4);
    f2 = float(p2) / float(period);
    f4 = float(p4) / float(period);
  }
  return (noise2(x, y, seed, period) * 4.0 + noise2(x * f2, y * f2, seed + 1u, p2) * 2.0 +
    noise2(x * f4, y * f4, seed + 2u, p4)) / 7.0;
}

float fbm(float x, float y, uint seed) {
  return fbm(x, y, seed, 0);
}

float voronoi(float x, float y, uint seed, int period) {
  float xi = floor(x);
  float yi = floor(y);
  float f1 = 9.0;
  float f2 = 9.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      int hx = wrapLattice(int(xi) + i, period);
      int hy = wrapLattice(int(yi) + j, period);
      float cx = xi + float(i) + hash01(hx, hy, seed);
      float cy = yi + float(j) + hash01(hx, hy, seed + 7u);
      float d = length(vec2(x - cx, y - cy));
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

// The smoothstep of math.ts, which also accepts a lower edge above the upper one.
float sstep(float a, float b, float v) {
  float t = clamp((v - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

// The glaze field of tile.ts. `uWaves` holds each noise frequency in waves per tile and its
// period, in the order of WAVE_NAMES in gpu.ts.
uniform float uCell;
uniform float uPx;
uniform uint uSeed;
uniform vec2 uWaves[16];
uniform float uCrackle;
uniform float uCrackWidth;
uniform float uUndulation;
uniform float uRipple;
uniform float uRippleLines;
uniform float uRippleWidth;
uniform float uPeel;
uniform float uDepthWaves;
uniform float uWash;
uniform float uGloss;

int wavePeriod(vec2 wave) {
  return int(wave.y);
}

// The height of the glaze surface in source pixels, added to `start`. `dome` is the height of
// a domed tile face at this point.
float glazeHeight(float u, float v, float start, float dome) {
  float h0 = start;
  // Crazing: a net of hairline cracks. The net is warped hard so its edges curve, and it
  // shows only in patches and breaks off in gaps, as real crazing does.
  if (uCrackle > 0.0) {
    vec2 warp = uWaves[1];
    vec2 cells = uWaves[0];
    float wu = u * cells.x + (fbm(u * warp.x, v * warp.x, uSeed + 3u, wavePeriod(warp)) - 0.5) * 2.4;
    float wv = v * cells.x + (fbm(u * warp.x + 5.0, v * warp.x, uSeed + 4u, wavePeriod(warp)) - 0.5) * 2.4;
    vec2 seenWave = uWaves[2];
    float seen = sstep(0.4, 0.75, noise2(u * seenWave.x, v * seenWave.x, uSeed + 8u, wavePeriod(seenWave)));
    vec2 gapWave = uWaves[0] * 2.0;
    float gaps = sstep(0.3, 0.6, noise2(u * gapWave.x, v * gapWave.x, uSeed + 9u, wavePeriod(gapWave)));
    float crack = 1.0 - sstep(0.0, uCrackWidth * 0.6, voronoi(wu, wv, uSeed, wavePeriod(cells)));
    h0 -= uCrackle * seen * gaps * crack * 1.4;
  }
  // The glaze is mostly flat. Where it flowed it left soft fronts that wander across the
  // tile: each front rises at a contour line of a warped noise field and slopes away to the
  // next one. The fronts show only in patches and fade in and out along their length.
  vec2 undulation = uWaves[3];
  h0 += (noise2(u * undulation.x, v * undulation.x, uSeed + 5u, wavePeriod(undulation)) - 0.5) * uUndulation;
  h0 += dome;
  if (uRipple > 0.0) {
    vec2 warp = uWaves[4];
    vec2 scale = uWaves[5];
    float qu = u * scale.x + (fbm(u * warp.x, v * warp.x, uSeed + 21u, wavePeriod(warp)) - 0.5) * 2.0;
    float qv = v * scale.x + (fbm(u * warp.x + 7.0, v * warp.x, uSeed + 22u, wavePeriod(warp)) - 0.5) * 2.0;
    float level = fract(fbm(qu, qv, uSeed + 23u, wavePeriod(scale)) * uRippleLines);
    // The rise takes three ripple widths, and the height is 2.5 ripples, so the default
    // settings give soft fronts about as visible as thin ridges would be.
    float front = sstep(0.0, uRippleWidth * 3.0, level) * (1.0 - level) * (1.0 - level);
    vec2 seenWave = uWaves[6];
    float seen = sstep(0.3, 0.8, noise2(u * seenWave.x, v * seenWave.x, uSeed + 24u, wavePeriod(seenWave)));
    vec2 breakWave = uWaves[14];
    float broken = sstep(0.25, 0.7, noise2(u * breakWave.x, v * breakWave.x, uSeed + 25u, wavePeriod(breakWave)));
    h0 += uRipple * 2.5 * front * seen * (0.4 + 0.6 * broken);
  }
  vec2 peel = uWaves[7];
  {
    // Two layers of grain, warped and half a lattice cell apart, so the value noise grid does
    // not show as a maze of short straight bumps.
    vec2 warp = uWaves[15];
    float wu = u * peel.x + (noise2(u * warp.x, v * warp.x, uSeed + 61u, wavePeriod(warp)) - 0.5) * 1.2;
    float wv = v * peel.x + (noise2(u * warp.x + 9.0, v * warp.x, uSeed + 62u, wavePeriod(warp)) - 0.5) * 1.2;
    float g = noise2(wu, wv, uSeed + 6u, wavePeriod(peel)) + noise2(wu + 0.5, wv + 0.5, uSeed + 63u, wavePeriod(peel));
    h0 += (g * 0.5 - 0.5) * uPeel;
  }
  // Uneven glaze: large soft waves across the face, thicker in some places.
  if (uDepthWaves > 0.0) {
    vec2 warp = uWaves[8];
    vec2 wave = uWaves[9];
    float wu = u * wave.x + (noise2(u * warp.x, v * warp.x, uSeed + 41u, wavePeriod(warp)) - 0.5) * 0.8;
    float wv = v * wave.x + (noise2(u * warp.x + 3.0, v * warp.x, uSeed + 42u, wavePeriod(warp)) - 0.5) * 0.8;
    h0 += ((uDepthWaves * uCell * 0.05) / uPx) * (fbm(wu, wv, uSeed + 43u, wavePeriod(wave)) - 0.5);
  }
  return h0;
}

float glazeWash(float u, float v) {
  vec2 wave = uWaves[10];
  return 1.0 + uWash * (fbm(u * wave.x, v * wave.x, uSeed + 17u, wavePeriod(wave)) - 0.5) * 2.0;
}

float warmPatch(float u, float v) {
  vec2 wave = uWaves[11];
  return sstep(0.35, 0.85, fbm(u * wave.x, v * wave.x, uSeed + 51u, wavePeriod(wave)));
}

float glazeGloss(float u, float v) {
  vec2 waveU = uWaves[12];
  vec2 waveV = uWaves[13];
  return uGloss * sstep(0.62, 0.95, noise2(u * waveU.x + 0.3, v * waveV.x, uSeed + 37u, wavePeriod(waveU), wavePeriod(waveV)));
}
