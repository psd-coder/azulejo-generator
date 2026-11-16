// The second pass of a tile: the colour of each pixel from the first pass, with the grout,
// the grime and the light on the glaze.

uniform vec2 uSize;
uniform vec2 uOrigin;
uniform sampler2D uSurface;
uniform sampler2D uPaint;
uniform uint uWorldSeed;
uniform vec3 uTint;
uniform vec2 uSlope;
uniform float uBevel;
uniform vec2 uCrossAmount[4];
uniform float uGrimeOpacity;
// Each lattice is a length and a period: dirt, fine dirt, crossing, creep and grout.
uniform vec2 uLattices[5];
uniform float uGrimeAmount;
uniform float uGrimeCrossings;
uniform float uGrimeCreep;
uniform float uMottle;
uniform float uJoint;
uniform float uRelief;
uniform float uSheen;
uniform float uRichTone;
uniform float uEdgeDark;
uniform float uWearWidth;
uniform float uSpecks;
uniform float uSpeckDepth;
uniform vec3 uGroutColor;
uniform vec3 uGrimeColor;
uniform vec3 uWarm;
uniform vec3 uBiscuit;

out vec4 outColor;

int latticePeriod(vec2 lattice) {
  return int(lattice.y);
}

// Grime in the seams lies in patches: some seams are clean, others dark. `gx` and `gy` are image
// pixels.
float dirtAt(float gx, float gy) {
  if (uGrimeAmount <= 0.0) return 0.0;
  vec2 patchLattice = uLattices[0];
  vec2 fine = uLattices[1];
  float f = fbm(gx / patchLattice.x, gy / patchLattice.x, uWorldSeed + 101u, latticePeriod(patchLattice));
  float edge = 1.0 - uGrimeAmount * 0.45;
  return sstep(edge - 0.12, edge + 0.08, f) *
    (0.75 + 0.25 * noise2(gx / fine.x, gy / fine.x, uWorldSeed + 103u, latticePeriod(fine)));
}

void main() {
  int x = int(gl_FragCoord.x);
  int y = int(gl_FragCoord.y);
  float w = uSize.x;
  float h = uSize.y;
  ivec2 k = ivec2(x + 1, y + 1);
  vec4 surface = texelFetch(uSurface, k, 0);
  float d = surface.g;
  int side = int(surface.b + 0.5);
  float wearAt = surface.a;
  vec3 through = texelFetch(uPaint, k, 0).rgb;
  float gx = uOrigin.x + float(x);
  float gy = uOrigin.y + float(y);
  float u = float(x) / uCell;
  float v = float(y) / uCell;
  float su = gx / uPx;
  float sv = gy / uPx;

  // Stains creep into the tiles from their corners towards their middle, in irregular patches
  // that reach further at some corners than at others. The grime in the joints around the
  // corners comes later, from grout.ts, over the whole image.
  float creep = 0.0;
  if (uGrimeCrossings > 0.0) {
    for (int n = 0; n < 4; n++) {
      float ci = float(n & 1);
      float cj = float(n >> 1);
      float amount = uCrossAmount[n].x;
      float reach = uCrossAmount[n].y;
      float far = length(vec2(float(x) + 0.5 - ci * w, float(y) + 0.5 - cj * h));
      float into = 1.0 - sstep(0.0, uCell * uGrimeCreep * reach, far);
      creep = max(creep, into * amount);
    }
    vec2 creepLattice = uLattices[3];
    creep *= sstep(0.38, 0.72, fbm(gx / creepLattice.x, gy / creepLattice.x, uWorldSeed + 107u, latticePeriod(creepLattice)));
  }
  float creepDirt = uGrimeOpacity * creep * 0.5;
  float dirt = clamp(dirtAt(gx, gy) * (1.0 - uGrimeCrossings * 0.7), 0.0, 1.0);

  // Grout with patches of grime. Its shadow, the shade near the tiles and the grime where joints
  // meet come later, from grout.ts, over the whole image.
  vec2 groutLattice = uLattices[4];
  float groutNoise = 1.0 + (noise2(su / groutLattice.x, sv / groutLattice.x, uWorldSeed + 9u, latticePeriod(groutLattice)) - 0.5) * uMottle;
  vec3 grout = mix(uGroutColor * groutNoise, uGrimeColor, dirt * 0.6);

  float hx = ((texelFetch(uSurface, k + ivec2(1, 0), 0).r - texelFetch(uSurface, k - ivec2(1, 0), 0).r) / 2.0) * uPx;
  float hy = ((texelFetch(uSurface, k + ivec2(0, 1), 0).r - texelFetch(uSurface, k - ivec2(0, 1), 0).r) / 2.0) * uPx;
  float lit = uRelief * (hx + hy) * 0.22;
  float tilt = 1.0 + uSlope.x * (float(x) / w - 0.5) + uSlope.y * (float(y) / h - 0.5);
  float shade = clamp((1.0 + lit) * tilt, 0.6, 1.35);
  float sheen = uSheen * sstep(0.01, 0.1, lit);
  float wash = glazeWash(u, v);
  float thin = uEdgeDark * (1.0 - sstep(0.0, uBevel * 0.6, d));
  float crevice = 1.0 - sstep(-uPx, 3.0 * uPx, d);
  float breakup = 0.35 + 0.65 * sstep(0.3, 0.65, noise2(su / 4.0, sv / 4.0, uSeed + 71u));
  float worn = wearAt * breakup * (1.0 - sstep(0.0, max(uPx, uWearWidth * uCell), d));
  float grime = max(dirt * (1.0 - sstep(0.0, 3.5 * uPx, d)), creepDirt);

  // Deeper joints: a bright rim where the top and left edges catch the light, a dark one on the
  // bottom and right edges. Warm tone: warmer patches, and glaze that pools warmer towards the
  // edges.
  float rim = uJoint * (1.0 - sstep(0.0, 2.5 * uPx, d));
  float rimLight = side == 0 || side == 2 ? rim * 0.3 : 0.0;
  float rimDark = side == 1 || side == 3 ? rim * 0.2 : 0.0;
  float warm = uRichTone * (warmPatch(u, v) * 0.35 + (1.0 - sstep(0.0, uCell * 0.1, d)) * 0.3);

  float speck = 1.0;
  float speckLimit = 1.0 - uSpecks * 0.012;
  if (uSpecks > 0.0 && noise2(su / 1.6, sv / 1.6, uSeed + 91u) > speckLimit) speck = 1.0 - uSpeckDepth;
  float gloss = glazeGloss(u, v);
  // A soft step from glaze to grout: the glaze rounds off into the joint.
  float alpha = sstep(-0.5 * uPx, 0.9 * uPx, d);

  vec3 g = mix(uTint, uWarm, warm) * wash * through * speck;
  g = mix(g, uBiscuit, max(thin, worn * 0.7));
  g = mix(g, uGrimeColor, grime * 0.35);
  g = mix(g, uBiscuit * 0.9, crevice * 0.12);
  g *= shade;
  g += (255.0 - g) * (gloss * 0.35 + sheen + rimLight);
  g *= 1.0 - rimDark;
  vec3 color = grout * (1.0 - alpha) + g * alpha;
  // The alpha carries the share of the pixel that the tile covers, so the panel shadow can
  // take the shape of the tiles. The image itself is opaque.
  outColor = vec4(clamp(color / 255.0, 0.0, 1.0), alpha);
}
