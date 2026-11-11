// The glaze of the texture without tiles: the tone, wash, surface and stains of the wall,
// without grout, bevels or tile edges.

uniform sampler2D uSurface;
uniform int uSide;
uniform uint uTextureSeed;
uniform float uRelief;
// The share of the large tone patches: wash, warm glaze, gloss and stains.
uniform float uTone;
uniform float uSheen;
uniform float uRichTone;
uniform float uStain;
uniform vec2 uCreep;
uniform vec2 uSpeckLattice;
uniform float uSpecks;
uniform float uSpeckDepth;
uniform vec3 uGlazeColor;
uniform vec3 uGrimeColor;
uniform vec3 uWarm;

out vec4 outColor;

float heightAt(int x, int y) {
  return texelFetch(uSurface, ivec2(wrapLattice(x, uSide), wrapLattice(y, uSide)), 0).r;
}

void main() {
  int x = int(gl_FragCoord.x);
  int y = int(gl_FragCoord.y);
  float u = float(x) / uCell;
  float v = float(y) / uCell;
  float hx = ((heightAt(x + 1, y) - heightAt(x - 1, y)) / 2.0) * uPx;
  float hy = ((heightAt(x, y + 1) - heightAt(x, y - 1)) / 2.0) * uPx;
  float lit = uRelief * (hx + hy) * 0.22;
  float shade = clamp(1.0 + lit, 0.6, 1.35);
  float sheen = uSheen * sstep(0.01, 0.1, lit);
  float wash = 1.0 + (glazeWash(u, v) - 1.0) * uTone;
  float warm = uRichTone * warmPatch(u, v) * 0.35 * uTone;
  float gloss = glazeGloss(u, v) * uTone;
  float creep = uTone * uStain *
    sstep(0.38, 0.72, fbm(float(x) / uCreep.x, float(y) / uCreep.x, uTextureSeed + 107u, int(uCreep.y)));
  float speckNoise = noise2(float(x) / uSpeckLattice.x, float(y) / uSpeckLattice.x, uTextureSeed + 91u, int(uSpeckLattice.y));
  float speck = uSpecks > 0.0 && speckNoise > 1.0 - uSpecks * 0.012 ? 1.0 - uSpeckDepth : 1.0;
  vec3 g = mix(uGlazeColor, uWarm, warm) * wash * speck;
  g = mix(g, uGrimeColor, creep * 0.35);
  g *= shade;
  g += (255.0 - g) * (gloss * 0.35 + sheen);
  outColor = vec4(clamp(g / 255.0, 0.0, 1.0), 1.0);
}
